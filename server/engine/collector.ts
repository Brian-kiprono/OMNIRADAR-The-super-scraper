import { getDb } from '../db/database.ts';
import { detectChanges, type ConditionConfig } from './changeDetector.ts';
import { runExtraction, type ExtractionConfig } from './extractor.ts';
import { safeFetch, type SafeFetchOptions } from './fetcher.ts';
import { computeContentHash, computeStableKey, normalizeUrl } from './normalizer.ts';
import { dispatchNotification } from './notifications.ts';

const activeRunKeys = new Set<string>();

export interface CollectionRunSummary {
  runId: number;
  sourceId: number;
  taskId: number | null;
  status: 'completed' | 'partially_completed' | 'failed' | 'cancelled';
  itemsDiscovered: number;
  itemsUpdated: number;
  itemsUnchanged: number;
  changesDetected: number;
  durationMs: number;
  errorCategory?: string | null;
  errorMessage?: string | null;
  warnings: string[];
}

export async function executeCollectionRun(params: {
  sourceId: number;
  taskId?: number | null;
  triggerType?: 'manual' | 'scheduled';
  fetchOptions?: SafeFetchOptions;
}): Promise<CollectionRunSummary> {
  const db = getDb();
  const lockKey = `source:${params.sourceId}`;
  if (activeRunKeys.has(lockKey)) {
    throw new Error('A collection run for this source is already in progress.');
  }

  const source = db.prepare(`SELECT * FROM sources WHERE id = ?`).get(params.sourceId) as
    | Record<string, any>
    | undefined;
  if (!source) {
    throw new Error(`Source #${params.sourceId} not found.`);
  }

  const task = params.taskId
    ? (db.prepare(`SELECT * FROM monitoring_tasks WHERE id = ?`).get(params.taskId) as
        | Record<string, any>
        | undefined)
    : undefined;

  activeRunKeys.add(lockKey);
  const startMs = Date.now();
  const startedAt = new Date().toISOString();
  const logs: Array<{ ts: string; level: string; msg: string }> = [
    { ts: startedAt, level: 'info', msg: `Starting ${params.triggerType || 'manual'} collection for "${source.name}"` },
  ];

  const runInsert = db
    .prepare(
      `INSERT INTO collection_runs (task_id, source_id, module_slug, status, trigger_type, started_at, log_entries)
       VALUES (?, ?, ?, 'running', ?, ?, ?)`
    )
    .run(params.taskId ?? null, source.id, source.module_slug, params.triggerType || 'manual', startedAt, JSON.stringify(logs));
  const runId = Number(runInsert.lastInsertRowid);

  try {
    let extractionCfg: ExtractionConfig = {};
    try {
      extractionCfg = JSON.parse(source.extraction_config || '{}');
    } catch {
      extractionCfg = {};
    }
    try {
      extractionCfg.ignored_selectors = JSON.parse(source.ignored_selectors || '[]');
    } catch {
      // ignore
    }

    let conditionCfg: ConditionConfig = {};
    let notifyChannels: string[] = ['in_app'];
    if (task) {
      try {
        conditionCfg = JSON.parse(task.condition_config || '{}');
      } catch {
        conditionCfg = {};
      }
      try {
        notifyChannels = JSON.parse(task.notification_channels || '["in_app"]');
      } catch {
        notifyChannels = ['in_app'];
      }
    }

    const fetchRes = await safeFetch(source.url, {
      respectRobots: source.respect_robots !== 0,
      ...params.fetchOptions,
    });

    if (!fetchRes.ok) {
      const completedAt = new Date().toISOString();
      const durationMs = Date.now() - startMs;
      logs.push({
        ts: completedAt,
        level: 'error',
        msg: `${fetchRes.errorCategory || 'fetch_error'}: ${fetchRes.errorMessage}`,
      });

      db.prepare(
        `UPDATE collection_runs
         SET status = 'failed', completed_at = ?, duration_ms = ?, error_category = ?, error_message = ?, log_entries = ?
         WHERE id = ?`
      ).run(
        completedAt,
        durationMs,
        fetchRes.errorCategory || 'fetch_error',
        fetchRes.errorMessage || 'Collection failed',
        JSON.stringify(logs),
        runId
      );

      db.prepare(
        `UPDATE sources SET health_status = ?, last_collected_at = ?, last_error = ?, updated_at = ? WHERE id = ?`
      ).run(
        fetchRes.errorCategory === 'robots_blocked' || fetchRes.errorCategory === 'http_403_blocked'
          ? 'blocked'
          : 'error',
        completedAt,
        fetchRes.errorMessage || 'Fetch failed',
        completedAt,
        source.id
      );

      if (task) {
        db.prepare(
          `UPDATE monitoring_tasks
           SET last_run_at = ?, last_status = 'failed', consecutive_failures = consecutive_failures + 1, updated_at = ?
           WHERE id = ?`
        ).run(completedAt, completedAt, task.id);
      }

      return {
        runId,
        sourceId: source.id,
        taskId: task?.id ?? null,
        status: 'failed',
        itemsDiscovered: 0,
        itemsUpdated: 0,
        itemsUnchanged: 0,
        changesDetected: 0,
        durationMs,
        errorCategory: fetchRes.errorCategory,
        errorMessage: fetchRes.errorMessage,
        warnings: fetchRes.suggestion ? [fetchRes.suggestion] : [],
      };
    }

    logs.push({
      ts: new Date().toISOString(),
      level: 'info',
      msg: `Fetched HTTP ${fetchRes.status} (${fetchRes.body.length} chars) in ${fetchRes.elapsedMs}ms`,
    });

    const extracted = runExtraction(
      fetchRes.body,
      fetchRes.contentType,
      fetchRes.finalUrl,
      source.source_type,
      source.module_slug,
      extractionCfg
    );

    if (extracted.warnings.length > 0) {
      for (const w of extracted.warnings) {
        logs.push({ ts: new Date().toISOString(), level: 'warn', msg: w });
      }
    }

    let itemsDiscovered = 0;
    let itemsUpdated = 0;
    let itemsUnchanged = 0;
    let changesDetected = 0;
    const notificationsToSend: Array<{
      changeEventId: number;
      severity: 'info' | 'warning' | 'alert';
      title: string;
      message: string;
      dedupBasis: string;
    }> = [];

    const nowIso = new Date().toISOString();

    db.exec('BEGIN TRANSACTION');
    try {
      const selectExisting = db.prepare(
        `SELECT * FROM collected_items WHERE source_id = ? AND stable_key = ?`
      );
      const insertItem = db.prepare(
        `INSERT INTO collected_items
         (user_id, source_id, task_id, module_slug, stable_key, canonical_url, title, summary, content_hash,
          normalized_data, raw_excerpt, price_numeric, currency, availability, author, location, published_at,
          first_seen_at, last_seen_at, observation_count)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      );
      const updateItem = db.prepare(
        `UPDATE collected_items
         SET title = ?, summary = ?, content_hash = ?, normalized_data = ?, raw_excerpt = ?,
             price_numeric = ?, currency = ?, availability = ?, author = ?, location = ?,
             published_at = COALESCE(?, published_at), last_seen_at = ?, observation_count = observation_count + 1
         WHERE id = ?`
      );
      const touchUnchanged = db.prepare(
        `UPDATE collected_items SET last_seen_at = ?, observation_count = observation_count + 1 WHERE id = ?`
      );
      const insertObs = db.prepare(
        `INSERT INTO item_observations (item_id, run_id, content_hash, observed_data, price_numeric, availability, observed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      const insertPrice = db.prepare(
        `INSERT INTO price_history (item_id, source_id, run_id, price_numeric, previous_price, price_diff, pct_change, currency, availability, source_url, observed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertChange = db.prepare(
        `INSERT INTO change_events (source_id, task_id, item_id, run_id, module_slug, change_type, summary, previous_value, current_value, diff_details, detected_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const rec of extracted.records) {
        const canonical = normalizeUrl(rec.url, fetchRes.finalUrl) || fetchRes.finalUrl;
        const stableKey = computeStableKey(source.id, canonical, rec.guid, rec.title);
        const contentHash = computeContentHash({
          title: rec.title,
          summary: rec.summary,
          price: rec.price_numeric,
          availability: rec.availability,
          fields: rec.fields,
          raw_excerpt: rec.raw_excerpt,
        });

        const existing = selectExisting.get(source.id, stableKey) as
          | (Record<string, any> & { id: number })
          | undefined;

        const detected = detectChanges(
          existing
            ? {
                id: existing.id,
                title: existing.title,
                summary: existing.summary,
                content_hash: existing.content_hash,
                price_numeric: existing.price_numeric,
                currency: existing.currency,
                availability: existing.availability,
                raw_excerpt: existing.raw_excerpt,
                normalized_data: existing.normalized_data,
              }
            : null,
          {
            title: rec.title,
            summary: rec.summary,
            content_hash: contentHash,
            price_numeric: rec.price_numeric,
            currency: rec.currency,
            availability: rec.availability,
            raw_excerpt: rec.raw_excerpt,
            fields: rec.fields,
          },
          source.module_slug,
          conditionCfg
        );

        const normalizedFields: Record<string, unknown> = {
          ...rec.fields,
          ...(rec.image_url ? { image_url: rec.image_url } : {}),
          ...(rec.media_images.length > 0 ? { media_images: rec.media_images } : {}),
          ...(rec.media_videos.length > 0 ? { media_videos: rec.media_videos } : {}),
          ...(rec.media_audio.length > 0 ? { media_audio: rec.media_audio } : {}),
          ...(rec.favicon_url ? { favicon_url: rec.favicon_url } : {}),
          ...(rec.full_content ? { full_content: rec.full_content } : {}),
        };

        let itemId: number;
        if (!existing) {
          const ins = insertItem.run(
            source.id,
            task?.id ?? null,
            source.module_slug,
            stableKey,
            canonical,
            rec.title,
            rec.summary,
            contentHash,
            JSON.stringify(normalizedFields),
            rec.raw_excerpt,
            rec.price_numeric,
            rec.currency,
            rec.availability,
            rec.author,
            rec.location,
            rec.published_at,
            nowIso,
            nowIso
          );
          itemId = Number(ins.lastInsertRowid);
          itemsDiscovered += 1;

          if (rec.price_numeric !== null) {
            insertPrice.run(
              itemId,
              source.id,
              runId,
              rec.price_numeric,
              null,
              null,
              null,
              rec.currency || 'USD',
              rec.availability,
              canonical,
              nowIso
            );
          }
        } else {
          itemId = existing.id;
          if (detected.length === 0) {
            touchUnchanged.run(nowIso, itemId);
            itemsUnchanged += 1;
          } else {
            updateItem.run(
              rec.title,
              rec.summary,
              contentHash,
              JSON.stringify(normalizedFields),
              rec.raw_excerpt,
              rec.price_numeric,
              rec.currency,
              rec.availability,
              rec.author,
              rec.location,
              rec.published_at,
              nowIso,
              itemId
            );
            itemsUpdated += 1;

            if (
              rec.price_numeric !== null &&
              existing.price_numeric !== rec.price_numeric
            ) {
              const prev = existing.price_numeric;
              const diff = prev !== null ? Number((rec.price_numeric - prev).toFixed(2)) : null;
              const pct =
                prev !== null && prev > 0
                  ? Number((((rec.price_numeric - prev) / prev) * 100).toFixed(2))
                  : null;
              insertPrice.run(
                itemId,
                source.id,
                runId,
                rec.price_numeric,
                prev,
                diff,
                pct,
                rec.currency || 'USD',
                rec.availability,
                canonical,
                nowIso
              );
            }
          }
        }

        insertObs.run(
          itemId,
          runId,
          contentHash,
          JSON.stringify(rec.fields),
          rec.price_numeric,
          rec.availability,
          nowIso
        );

        for (const ch of detected) {
          const chIns = insertChange.run(
            source.id,
            task?.id ?? null,
            itemId,
            runId,
            source.module_slug,
            ch.changeType,
            ch.summary,
            ch.previousValue,
            ch.currentValue,
            JSON.stringify(ch.diffDetails),
            nowIso
          );
          changesDetected += 1;

          if (ch.shouldNotify) {
            notificationsToSend.push({
              changeEventId: Number(chIns.lastInsertRowid),
              severity: ch.changeType === 'price_drop' ? 'alert' : 'info',
              title: `${source.name}: ${ch.changeType.replace(/_/g, ' ')}`,
              message: ch.summary,
              dedupBasis: `${ch.changeType}:${itemId}:${ch.currentValue || ''}`,
            });
          }
        }
      }

      db.exec('COMMIT');
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }

    for (const n of notificationsToSend.slice(0, 15)) {
      await dispatchNotification({
        sourceId: source.id,
        taskId: task?.id ?? null,
        changeEventId: n.changeEventId,
        moduleSlug: source.module_slug,
        severity: n.severity,
        title: n.title,
        message: n.message,
        channels: notifyChannels,
        dedupBasis: n.dedupBasis,
      });
    }

    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - startMs;
    const status =
      extracted.records.length === 0 && extracted.warnings.length > 0
        ? 'partially_completed'
        : 'completed';

    logs.push({
      ts: completedAt,
      level: 'info',
      msg: `Completed: ${itemsDiscovered} new, ${itemsUpdated} updated, ${itemsUnchanged} unchanged.`,
    });

    db.prepare(
      `UPDATE collection_runs
       SET status = ?, completed_at = ?, duration_ms = ?, items_discovered = ?, items_updated = ?, items_unchanged = ?, log_entries = ?
       WHERE id = ?`
    ).run(status, completedAt, durationMs, itemsDiscovered, itemsUpdated, itemsUnchanged, JSON.stringify(logs), runId);

    db.prepare(
      `UPDATE sources
       SET health_status = ?, last_collected_at = ?, last_success_at = ?, last_error = NULL, updated_at = ?
       WHERE id = ?`
    ).run(status === 'partially_completed' ? 'warning' : 'healthy', completedAt, completedAt, completedAt, source.id);

    if (task) {
      const nextRunAt = new Date(Date.now() + Number(task.interval_minutes || 60) * 60 * 1000).toISOString();
      db.prepare(
        `UPDATE monitoring_tasks
         SET last_run_at = ?, next_run_at = ?, last_status = ?, consecutive_failures = 0, updated_at = ?
         WHERE id = ?`
      ).run(completedAt, nextRunAt, status, completedAt, task.id);
    }

    return {
      runId,
      sourceId: source.id,
      taskId: task?.id ?? null,
      status,
      itemsDiscovered,
      itemsUpdated,
      itemsUnchanged,
      changesDetected,
      durationMs,
      warnings: extracted.warnings,
    };
  } catch (err) {
    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - startMs;
    const msg = err instanceof Error ? err.message : 'Unexpected collection failure';
    logs.push({ ts: completedAt, level: 'error', msg });

    db.prepare(
      `UPDATE collection_runs
       SET status = 'failed', completed_at = ?, duration_ms = ?, error_category = 'internal_error', error_message = ?, log_entries = ?
       WHERE id = ?`
    ).run(completedAt, durationMs, msg, JSON.stringify(logs), runId);

    db.prepare(
      `UPDATE sources SET health_status = 'error', last_collected_at = ?, last_error = ?, updated_at = ? WHERE id = ?`
    ).run(completedAt, msg, completedAt, source.id);

    return {
      runId,
      sourceId: source.id,
      taskId: task?.id ?? null,
      status: 'failed',
      itemsDiscovered: 0,
      itemsUpdated: 0,
      itemsUnchanged: 0,
      changesDetected: 0,
      durationMs,
      errorCategory: 'internal_error',
      errorMessage: msg,
      warnings: [],
    };
  } finally {
    activeRunKeys.delete(lockKey);
  }
}
