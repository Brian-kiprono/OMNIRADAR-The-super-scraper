import { config } from '../config.ts';
import { getDb } from '../db/database.ts';
import { executeCollectionRun } from './collector.ts';

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let activeWorkers = 0;
const runningTaskIds = new Set<number>();

export async function runDueTasksTick(): Promise<number> {
  const db = getDb();
  const nowIso = new Date().toISOString();

  const dueTasks = db
    .prepare(
      `SELECT t.id, t.source_id, t.interval_minutes
       FROM monitoring_tasks t
       JOIN sources s ON s.id = t.source_id
       WHERE t.is_active = 1
         AND s.status = 'active'
         AND (t.next_run_at IS NULL OR t.next_run_at <= ?)
       ORDER BY COALESCE(t.next_run_at, '1970-01-01') ASC
       LIMIT 10`
    )
    .all(nowIso) as Array<{ id: number; source_id: number; interval_minutes: number }>;

  let launched = 0;
  for (const task of dueTasks) {
    if (activeWorkers >= config.maxConcurrentFetches) break;
    if (runningTaskIds.has(task.id)) continue;

    runningTaskIds.add(task.id);
    activeWorkers += 1;
    launched += 1;

    // Immediately advance next_run_at so overlapping ticks don't re-queue
    const nextRun = new Date(
      Date.now() + Math.max(config.minIntervalMinutes, task.interval_minutes) * 60 * 1000
    ).toISOString();
    db.prepare(`UPDATE monitoring_tasks SET next_run_at = ? WHERE id = ?`).run(nextRun, task.id);

    executeCollectionRun({
      sourceId: task.source_id,
      taskId: task.id,
      triggerType: 'scheduled',
    })
      .catch((err) => {
        console.error(`[Scheduler] Task #${task.id} error:`, err);
      })
      .finally(() => {
        runningTaskIds.delete(task.id);
        activeWorkers = Math.max(0, activeWorkers - 1);
      });
  }

  return launched;
}

export function startBackgroundScheduler(): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    runDueTasksTick().catch((err) => {
      console.error('[Scheduler] Tick failed:', err);
    });
  }, 15_000);
}

export function stopBackgroundScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

export function getSchedulerStatus() {
  return {
    running: schedulerTimer !== null,
    activeWorkers,
    maxConcurrentWorkers: config.maxConcurrentFetches,
    runningTaskIds: Array.from(runningTaskIds),
  };
}
