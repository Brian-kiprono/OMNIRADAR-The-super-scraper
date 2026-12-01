import { useEffect, useState } from 'react';
import {
  Edit2,
  History,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { CollectionRun, MonitoringTask, SourceRecord } from '../types/omniradar';
import { formatTimestamp, StatusLabel } from './StatusText';

interface SourcesViewProps {
  onOpenWizard: (editing?: SourceRecord) => void;
  refreshTrigger: number;
  onDataChanged: () => void;
}

export function SourcesView({ onOpenWizard, refreshTrigger, onDataChanged }: SourcesViewProps) {
  const [sources, setSources] = useState<SourceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SourceRecord | null>(null);
  const [historySource, setHistorySource] = useState<{
    source: SourceRecord;
    runs: CollectionRun[];
  } | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSources();
      setSources(res.sources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sources.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshTrigger]);

  const handleCollect = async (id: number) => {
    setBusyId(id);
    setError(null);
    try {
      await api.collectSource(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Collection run failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePause = async (src: SourceRecord) => {
    setBusyId(src.id);
    try {
      if (src.status === 'active') {
        await api.pauseSource(src.id);
      } else {
        await api.resumeSource(src.id);
      }
      await load();
      onDataChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (src: SourceRecord) => {
    setBusyId(src.id);
    try {
      await api.deleteSource(src.id);
      setConfirmDelete(null);
      await load();
      onDataChanged();
    } finally {
      setBusyId(null);
    }
  };

  const openHistory = async (src: SourceRecord) => {
    try {
      const details = await api.getSourceDetails(src.id);
      setHistorySource({ source: details.source, runs: details.runs });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load source history.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Configured Sources</h2>
          <p className="text-xs text-slate-400">
            Manage public web pages, RSS/Atom feeds, and JSON endpoints monitored by OMNIRADAR.
          </p>
        </div>
        <button
          onClick={() => onOpenWizard()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Source</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg border border-rose-500/40 bg-rose-950/20 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-lg bg-[#111827] border border-slate-800 animate-pulse" />
      ) : sources.length === 0 ? (
        <div className="p-10 rounded-lg bg-[#111827] border border-slate-800 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">No sources added yet</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Add a public website, RSS feed, Atom feed, or JSON endpoint and test extraction rules before saving.
          </p>
          <button
            onClick={() => onOpenWizard()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400"
          >
            <Plus className="w-4 h-4" />
            <span>Create First Source</span>
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg bg-[#111827] border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400 bg-slate-900/50">
              <tr>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-4 py-3 font-medium">Module / Type</th>
                <th className="px-4 py-3 font-medium">Health</th>
                <th className="px-4 py-3 font-medium text-right">Items</th>
                <th className="px-4 py-3 font-medium">Last Collected</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {sources.map((src) => (
                <tr key={src.id} className="hover:bg-slate-900/40">
                  <td className="px-4 py-3 max-w-xs">
                    <div className="font-medium text-slate-100 truncate">{src.name}</div>
                    <div className="text-slate-500 font-mono-tabular truncate">{src.url}</div>
                    {src.last_error && (
                      <div className="text-rose-400 mt-0.5 truncate" title={src.last_error}>
                        {src.last_error}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                    <span className="capitalize">{src.module_slug.replace(/_/g, ' ')}</span>
                    <span className="text-slate-500"> · {src.source_type.toUpperCase()}</span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel status={src.status === 'paused' ? 'paused' : src.health_status} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-slate-200">
                    {src.item_count ?? 0}
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-slate-400 whitespace-nowrap">
                    {formatTimestamp(src.last_collected_at)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleCollect(src.id)}
                        disabled={busyId === src.id}
                        title="Run collection now"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-700 text-slate-200 hover:border-sky-500 hover:text-sky-300 disabled:opacity-50 whitespace-nowrap"
                      >
                        {busyId === src.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>Collect</span>
                      </button>
                      <button
                        onClick={() => handleTogglePause(src)}
                        disabled={busyId === src.id}
                        title={src.status === 'active' ? 'Pause source' : 'Resume source'}
                        className="p-1.5 rounded border border-slate-800 text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      >
                        {src.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={() => openHistory(src)}
                        title="View run history"
                        className="p-1.5 rounded border border-slate-800 text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onOpenWizard(src)}
                        title="Edit source"
                        className="p-1.5 rounded border border-slate-800 text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setConfirmDelete(src)}
                        title="Delete source"
                        className="p-1.5 rounded border border-slate-800 text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl bg-[#111827] border border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-100">Delete Source?</h3>
            <p className="text-xs text-slate-400">
              Deleting <strong className="text-slate-200">{confirmDelete.name}</strong> will also remove its
              associated monitoring tasks, collected items, and price history from SQLite.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(confirmDelete)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-500"
              >
                Delete Source
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Run History Drawer */}
      {historySource && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <div className="w-full max-w-xl bg-[#111827] border-l border-slate-800 h-full overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-100">{historySource.source.name}</h3>
                <p className="text-xs text-slate-400 font-mono-tabular truncate max-w-md">
                  {historySource.source.url}
                </p>
              </div>
              <button
                onClick={() => setHistorySource(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <h4 className="text-xs font-semibold text-slate-300">Execution History</h4>
            {historySource.runs.length === 0 ? (
              <p className="text-xs text-slate-500">No runs recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {historySource.runs.map((run) => (
                  <div
                    key={run.id}
                    className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <StatusLabel status={run.status} />
                      <span className="font-mono-tabular text-slate-400">
                        {formatTimestamp(run.started_at)} · {run.duration_ms}ms
                      </span>
                    </div>
                    <div className="text-slate-300 font-mono-tabular">
                      Discovered: {run.items_discovered} · Updated: {run.items_updated} · Unchanged:{' '}
                      {run.items_unchanged}
                    </div>
                    {run.error_message && <div className="text-rose-400">{run.error_message}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function TasksView({
  refreshTrigger,
  onDataChanged,
}: {
  refreshTrigger: number;
  onDataChanged: () => void;
}) {
  const [tasks, setTasks] = useState<MonitoringTask[]>([]);
  const [runs, setRuns] = useState<CollectionRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [tRes, rRes] = await Promise.all([api.getTasks(), api.getRuns()]);
      setTasks(tRes.tasks);
      setRuns(rRes.runs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load monitoring tasks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshTrigger]);

  const handleRunTask = async (taskId: number) => {
    setBusyId(taskId);
    setError(null);
    try {
      await api.runTask(taskId);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Task run failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (t: MonitoringTask) => {
    setBusyId(t.id);
    try {
      if (t.is_active) await api.pauseTask(t.id);
      else await api.resumeTask(t.id);
      await load();
      onDataChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setBusyId(id);
    try {
      await api.deleteTask(id);
      await load();
      onDataChanged();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-lg bg-[#111827] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Background Monitoring Scheduler</h2>
          <p className="text-xs text-slate-400">
            Tasks run automatically on the backend process without requiring an open browser tab. Monitoring pauses if the local server process is stopped.
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-950/20 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-44 rounded-lg bg-[#111827] border border-slate-800 animate-pulse" />
      ) : tasks.length === 0 ? (
        <div className="p-8 rounded-lg bg-[#111827] border border-slate-800 text-center text-xs text-slate-400">
          No scheduled monitoring tasks yet. Add a source to automatically create its monitoring schedule.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg bg-[#111827] border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400 bg-slate-900/50">
              <tr>
                <th className="px-4 py-3 font-medium">Task</th>
                <th className="px-4 py-3 font-medium">Interval</th>
                <th className="px-4 py-3 font-medium">Conditions</th>
                <th className="px-4 py-3 font-medium">State</th>
                <th className="px-4 py-3 font-medium">Next Run</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {tasks.map((t) => (
                <tr key={t.id} className="hover:bg-slate-900/40">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-100">{t.name}</div>
                    <div className="text-slate-500">{t.source_name}</div>
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-slate-300 whitespace-nowrap">
                    Every {t.interval_minutes}m
                  </td>
                  <td className="px-4 py-3 text-slate-400">
                    {t.condition_config?.price_below ? `Price <= $${t.condition_config.price_below}` : ''}
                    {t.condition_config?.min_drop_pct ? ` Drop >= ${t.condition_config.min_drop_pct}%` : ''}
                    {t.condition_config?.keyword_match ? ` Keywords: ${t.condition_config.keyword_match}` : ''}
                    {!t.condition_config?.price_below &&
                      !t.condition_config?.min_drop_pct &&
                      !t.condition_config?.keyword_match &&
                      'New items & changes'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel status={t.is_active ? t.last_status || 'active' : 'paused'} />
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-slate-400 whitespace-nowrap">
                    {t.is_active ? formatTimestamp(t.next_run_at) : 'Paused'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleRunTask(t.id)}
                        disabled={busyId === t.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-700 text-slate-200 hover:border-sky-500 whitespace-nowrap"
                      >
                        {busyId === t.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>Run Now</span>
                      </button>
                      <button
                        onClick={() => handleToggle(t)}
                        className="p-1.5 rounded border border-slate-800 text-slate-400 hover:text-slate-100"
                        title={t.is_active ? 'Pause task' : 'Resume task'}
                      >
                        {t.is_active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={() => handleDelete(t.id)}
                        className="p-1.5 rounded border border-slate-800 text-slate-400 hover:text-rose-400"
                        title="Delete task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Execution Run Log */}
      <div className="p-5 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
        <h3 className="text-sm font-semibold text-slate-100">Recent Execution Log</h3>
        {runs.length === 0 ? (
          <p className="text-xs text-slate-500">No execution runs logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 font-medium">Run ID</th>
                  <th className="py-2 font-medium">Source</th>
                  <th className="py-2 font-medium">Trigger</th>
                  <th className="py-2 font-medium">Status</th>
                  <th className="py-2 font-medium text-right">New / Upd / Same</th>
                  <th className="py-2 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {runs.slice(0, 15).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 font-mono-tabular text-slate-500">#{r.id}</td>
                    <td className="py-2 text-slate-200">{r.source_name || `Source #${r.source_id}`}</td>
                    <td className="py-2 text-slate-400 capitalize">{r.trigger_type}</td>
                    <td className="py-2">
                      <StatusLabel status={r.status} />
                    </td>
                    <td className="py-2 text-right font-mono-tabular text-slate-300">
                      +{r.items_discovered} / {r.items_updated} / {r.items_unchanged}
                    </td>
                    <td className="py-2 text-right font-mono-tabular text-slate-400">
                      {formatTimestamp(r.started_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
