import { parseSalaryValue } from './normalizer.ts';

export interface ExistingItemSnapshot {
  id: number;
  title: string;
  summary: string;
  content_hash: string;
  price_numeric: number | null;
  currency: string | null;
  availability: string | null;
  raw_excerpt: string;
  normalized_data: string;
}

export interface IncomingItemSnapshot {
  title: string;
  summary: string;
  content_hash: string;
  price_numeric: number | null;
  currency: string | null;
  availability: string | null;
  raw_excerpt: string;
  fields: Record<string, string>;
}

export interface DetectedChange {
  changeType:
    | 'new_item'
    | 'price_drop'
    | 'price_increase'
    | 'availability_change'
    | 'content_changed'
    | 'field_changed';
  summary: string;
  previousValue: string | null;
  currentValue: string | null;
  diffDetails: Record<string, unknown>;
  priceDiff?: number;
  pctChange?: number;
  shouldNotify: boolean;
}

export interface ConditionConfig {
  alert_on_new?: boolean;
  alert_on_change?: boolean;
  price_below?: number | null;
  min_salary?: number | null;
  min_drop_pct?: number | null;
  min_change_words?: number | null;
  min_change_pct?: number | null;
  keyword_match?: string;
}

const JOB_MODULES = new Set(['job_monitor', 'freelance_gigs']);

function matchesKeywords(item: IncomingItemSnapshot, keywordExpr?: string): boolean {
  if (!keywordExpr || !keywordExpr.trim()) return true;
  const terms = keywordExpr
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = `${item.title} ${item.summary} ${item.raw_excerpt}`.toLowerCase();
  return terms.some((term) => haystack.includes(term));
}

function extractSalaryNumeric(item: {
  title: string;
  summary: string;
  raw_excerpt: string;
  fields?: Record<string, string>;
}): number | null {
  const explicit = item.fields?.salary_max_annual ? Number(item.fields.salary_max_annual) : NaN;
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const parsed = parseSalaryValue(
    `${item.fields?.salary || ''} ${item.title} ${item.summary} ${item.raw_excerpt}`
  );
  return parsed.maxAnnual;
}

function measureTextDiff(beforeText: string, afterText: string): { changedWords: number; pctChanged: number } {
  const beforeWords = beforeText
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const afterWords = afterText
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (beforeWords.length === 0 && afterWords.length === 0) {
    return { changedWords: 0, pctChanged: 0 };
  }

  const beforeSet = new Set(beforeWords);
  const afterSet = new Set(afterWords);
  let diffCount = 0;
  for (const w of afterSet) {
    if (!beforeSet.has(w)) diffCount += 1;
  }
  for (const w of beforeSet) {
    if (!afterSet.has(w)) diffCount += 1;
  }

  // Fallback for repeated-word reorder/edits
  const lengthDelta = Math.abs(afterWords.length - beforeWords.length);
  const changedWords = Math.max(diffCount, lengthDelta);
  const baseWords = Math.max(beforeWords.length, afterWords.length, 1);
  const pctChanged = Number(Math.min(100, (changedWords / baseWords) * 100).toFixed(2));
  return { changedWords, pctChanged };
}

export function detectChanges(
  existing: ExistingItemSnapshot | null,
  incoming: IncomingItemSnapshot,
  moduleSlug: string,
  conditions: ConditionConfig = {}
): DetectedChange[] {
  const keywordOk = matchesKeywords(incoming, conditions.keyword_match);
  const isJobModule = JOB_MODULES.has(moduleSlug);

  if (!existing) {
    const alertOnNew = conditions.alert_on_new !== false;
    const priceTrigger =
      conditions.price_below !== null &&
      conditions.price_below !== undefined &&
      incoming.price_numeric !== null &&
      incoming.price_numeric <= conditions.price_below;

    const detectedSalary = isJobModule ? extractSalaryNumeric(incoming) : null;
    const hasMinSalary =
      conditions.min_salary !== null &&
      conditions.min_salary !== undefined &&
      Number.isFinite(conditions.min_salary);

    let salaryTrigger = true;
    if (isJobModule && hasMinSalary) {
      salaryTrigger = detectedSalary !== null && detectedSalary >= Number(conditions.min_salary);
    }

    const shouldNotify =
      keywordOk &&
      salaryTrigger &&
      (priceTrigger || (alertOnNew && moduleSlug !== 'website_changes'));

    return [
      {
        changeType: 'new_item',
        summary:
          incoming.price_numeric !== null
            ? `New item tracked: ${incoming.title} (${incoming.currency || 'USD'} ${incoming.price_numeric.toFixed(2)})`
            : detectedSalary !== null
              ? `New opening tracked: ${incoming.title} (Est. up to $${detectedSalary.toLocaleString()}/yr)`
              : `New discovery: ${incoming.title}`,
        previousValue: null,
        currentValue:
          incoming.price_numeric !== null
            ? String(incoming.price_numeric)
            : detectedSalary !== null
              ? String(detectedSalary)
              : incoming.title,
        diffDetails: {
          title: incoming.title,
          price: incoming.price_numeric,
          salary_annual: detectedSalary,
          availability: incoming.availability,
        },
        shouldNotify,
      },
    ];
  }

  const changes: DetectedChange[] = [];

  // 1. Price comparison
  if (
    existing.price_numeric !== null &&
    incoming.price_numeric !== null &&
    existing.price_numeric !== incoming.price_numeric
  ) {
    const prev = existing.price_numeric;
    const curr = incoming.price_numeric;
    const diff = Number((curr - prev).toFixed(2));
    const pct = prev > 0 ? Number((((curr - prev) / prev) * 100).toFixed(2)) : 0;
    const isDrop = curr < prev;

    let meetsThreshold = conditions.alert_on_change !== false;
    if (isDrop && conditions.min_drop_pct !== null && conditions.min_drop_pct !== undefined) {
      meetsThreshold = Math.abs(pct) >= conditions.min_drop_pct;
    }
    if (isDrop && conditions.price_below !== null && conditions.price_below !== undefined) {
      meetsThreshold = curr <= conditions.price_below;
    }

    changes.push({
      changeType: isDrop ? 'price_drop' : 'price_increase',
      summary: `${incoming.title}: price ${isDrop ? 'dropped' : 'increased'} from ${prev.toFixed(2)} to ${curr.toFixed(2)} (${pct > 0 ? '+' : ''}${pct}%)`,
      previousValue: prev.toFixed(2),
      currentValue: curr.toFixed(2),
      priceDiff: diff,
      pctChange: pct,
      diffDetails: {
        previous_price: prev,
        current_price: curr,
        difference: diff,
        percentage_change: pct,
        currency: incoming.currency || existing.currency || 'USD',
      },
      shouldNotify: keywordOk && meetsThreshold,
    });
  }

  // 2. Availability comparison
  const prevAvail = (existing.availability || '').trim();
  const currAvail = (incoming.availability || '').trim();
  if (prevAvail && currAvail && prevAvail.toLowerCase() !== currAvail.toLowerCase()) {
    changes.push({
      changeType: 'availability_change',
      summary: `${incoming.title}: availability changed from "${prevAvail}" to "${currAvail}"`,
      previousValue: prevAvail,
      currentValue: currAvail,
      diffDetails: { previous_availability: prevAvail, current_availability: currAvail },
      shouldNotify: keywordOk && conditions.alert_on_change !== false,
    });
  }

  // 3. Content / field hash comparison (includes salary shifts & text diff thresholds)
  if (existing.content_hash !== incoming.content_hash) {
    let prevFields: Record<string, string> = {};
    try {
      prevFields = JSON.parse(existing.normalized_data || '{}');
    } catch {
      prevFields = {};
    }

    const skipDiffKeys = new Set([
      'price',
      'availability',
      'image_url',
      'media_images',
      'media_videos',
      'media_audio',
      'favicon_url',
      'full_content',
    ]);
    const changedFields: Array<{ field: string; before: string; after: string }> = [];
    const allKeys = new Set([...Object.keys(prevFields), ...Object.keys(incoming.fields)]);
    for (const k of allKeys) {
      if (skipDiffKeys.has(k)) continue;
      const beforeRaw = prevFields[k];
      const afterRaw = incoming.fields[k];
      const before = beforeRaw !== undefined && beforeRaw !== null ? String(beforeRaw) : '';
      const after = afterRaw !== undefined && afterRaw !== null ? String(afterRaw) : '';
      if (before !== after) {
        changedFields.push({
          field: k,
          before: before.slice(0, 400),
          after: after.slice(0, 400),
        });
      }
    }

    if (changedFields.length > 0 || (changes.length === 0 && existing.raw_excerpt !== incoming.raw_excerpt)) {
      const beforeText = `${existing.title} ${existing.summary} ${existing.raw_excerpt}`;
      const afterText = `${incoming.title} ${incoming.summary} ${incoming.raw_excerpt}`;
      const { changedWords, pctChanged } = measureTextDiff(beforeText, afterText);

      const baseOnChange = conditions.alert_on_change !== false;
      let meetsContentThreshold = baseOnChange;
      if (isJobModule) {
        const prevSal = extractSalaryNumeric({
          title: existing.title,
          summary: existing.summary,
          raw_excerpt: existing.raw_excerpt,
          fields: prevFields,
        });
        const currSal = extractSalaryNumeric(incoming);
        const hasMinSal = conditions.min_salary !== null && conditions.min_salary !== undefined;
        const hasRisePct = conditions.min_drop_pct !== null && conditions.min_drop_pct !== undefined;
        const riseOk =
          prevSal !== null && currSal !== null && prevSal > 0
            ? ((currSal - prevSal) / prevSal) * 100 >= Number(conditions.min_drop_pct)
            : false;
        const salOk = currSal !== null && currSal >= Number(conditions.min_salary);

        if (hasMinSal && hasRisePct) {
          meetsContentThreshold = baseOnChange && (salOk || riseOk);
        } else if (hasMinSal) {
          meetsContentThreshold = baseOnChange && salOk;
        } else if (hasRisePct) {
          meetsContentThreshold = baseOnChange && riseOk;
        }
      } else {
        const hasMinWords =
          conditions.min_change_words !== null && conditions.min_change_words !== undefined;
        const pctThreshold =
          conditions.min_change_pct !== null && conditions.min_change_pct !== undefined
            ? conditions.min_change_pct
            : conditions.min_drop_pct;
        const hasMinPct = pctThreshold !== null && pctThreshold !== undefined;

        if (hasMinWords && hasMinPct) {
          meetsContentThreshold =
            baseOnChange &&
            (changedWords >= Number(conditions.min_change_words) || pctChanged >= Number(pctThreshold));
        } else if (hasMinWords) {
          meetsContentThreshold = baseOnChange && changedWords >= Number(conditions.min_change_words);
        } else if (hasMinPct) {
          meetsContentThreshold = baseOnChange && pctChanged >= Number(pctThreshold);
        }
      }

      changes.push({
        changeType: changedFields.length > 0 ? 'field_changed' : 'content_changed',
        summary: `${incoming.title}: content updated (${changedFields.map((c) => c.field).join(', ') || `${changedWords} words, ${pctChanged}%`})`,
        previousValue: existing.raw_excerpt.slice(0, 400),
        currentValue: incoming.raw_excerpt.slice(0, 400),
        diffDetails: {
          previous_hash: existing.content_hash,
          current_hash: incoming.content_hash,
          changed_fields: changedFields,
          changed_words: changedWords,
          pct_changed: pctChanged,
        },
        shouldNotify: keywordOk && meetsContentThreshold,
      });
    }
  }

  return changes;
}
