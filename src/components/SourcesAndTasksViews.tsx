import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
import { api, toFriendlyErrorMessage } from '../api/client';
import type { CollectionRun, MonitoringTask, SourceRecord } from '../types/omniradar';
import { formatTimestamp, StatusLabel } from './StatusText';

const CATEGORY_LABELS: Record<string, string> = {
  price_tracker: 'Price Drops',
  job_monitor: 'Job Openings',
  news_aggregator: 'News & Blogs',
  website_changes: 'Page Changes',
  competitor_monitor: 'Competitors',
  research_monitor: 'Research Papers',
  social_monitor: 'Discussions',
  custom_monitor: 'Custom Watcher',
  dataset_builder: 'Saved Data',
};

function friendlyType(sourceType: string): string {
  switch (sourceType) {
    case 'auto':
      return 'Auto';
    case 'html':
      return 'Web Page';
    case 'rss':
      return 'RSS Feed';
    case 'atom':
      return 'Atom Feed';
    case 'json':
      return 'JSON Data';
    case 'api':
      return 'Open API';
    default:
      return sourceType.toUpperCase();
  }
}

interface SourcesViewProps {
  onOpenWizard: (editing?: SourceRecord) => void;
  refreshTrigger: number;
  onDataChanged: () => void;
}

export function SourcesView({ onOpenWizard, refreshTrigger, onDataChanged }: SourcesViewProps) {
  const [sources, setSources] = useState<SourceRecord[]>(() => api.peekSources()?.sources || []);
  const [loading, setLoading] = useState(() => !api.peekSources());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SourceRecord | null>(null);
  const [historySource, setHistorySource] = useState<{
    source: SourceRecord;
    runs: CollectionRun[];
  } | null>(null);

  const load = async (forceFresh = false) => {
    if (sources.length > 0) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getSources(undefined, forceFresh);
      setSources(res.sources);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Unable to load your watched websites right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(refreshTrigger > 0);
  }, [refreshTrigger]);

  const handleCollect = async (id: number) => {
    setBusyId(id);
    setError(null);
    try {
      await api.collectSource(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not check this website right now.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePause = async (src: SourceRecord) => {
    setBusyId(src.id);
    setError(null);
    try {
      if (src.status === 'active') {
        await api.pauseSource(src.id);
      } else {
        await api.resumeSource(src.id);
      }
      await load();
      onDataChanged();
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not update this website status right now.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (src: SourceRecord) => {
    setBusyId(src.id);
    setError(null);
    try {
      await api.deleteSource(src.id);
      setConfirmDelete(null);
      await load();
      onDataChanged();
    } catch (err) {
      setConfirmDelete(null);
      setError(toFriendlyErrorMessage(err, 'Could not remove this website right now.'));
    } finally {
      setBusyId(null);
    }
  };

  const openHistory = async (src: SourceRecord) => {
    setError(null);
    try {
      const details = await api.getSourceDetails(src.id);
      setHistorySource({ source: details.source, runs: details.runs });
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load check history right now.'));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">My Websites</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All the product pages, job boards, blogs, and news feeds you are currently watching.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            onClick={() => onOpenWizard()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Watch a Website</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/20 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load(true)}
            className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/40 font-semibold whitespace-nowrap shrink-0"
          >
            Try Again
          </button>
        </div>
      )}

      {loading && sources.length === 0 ? (
        <div className="h-48 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : sources.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">No websites watched yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Add any public product page, job board, or news feed and preview what OMNIRADAR finds in seconds.
          </p>
          <button
            onClick={() => onOpenWizard()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Website</span>
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50">
              <tr>
                <th className="px-4 py-3 font-medium">Website</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Items Found</th>
                <th className="px-4 py-3 font-medium">Last Checked</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {sources.map((src) => (
                <tr key={src.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                  <td className="px-4 py-3 max-w-xs">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{src.name}</div>
                    <div className="text-slate-500 dark:text-slate-400 truncate">{src.url}</div>
                    {src.last_error && (
                      <div className="text-rose-600 dark:text-rose-400 mt-0.5 truncate" title={src.last_error}>
                        {src.last_error}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    <span>{CATEGORY_LABELS[src.module_slug] || src.module_slug.replace(/_/g, ' ')}</span>
                    <span className="text-slate-400 dark:text-slate-500"> · {friendlyType(src.source_type)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel status={src.status === 'paused' ? 'paused' : src.health_status} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                    {src.item_count ?? 0}
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formatTimestamp(src.last_collected_at)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleCollect(src.id)}
                        disabled={busyId === src.id}
                        title="Check this website now"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-500 hover:text-sky-700 dark:hover:text-sky-300 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        {busyId === src.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>Check Now</span>
                      </button>
                      <button
                        onClick={() => handleTogglePause(src)}
                        disabled={busyId === src.id}
                        title={src.status === 'active' ? 'Pause watching' : 'Resume watching'}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {src.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={() => openHistory(src)}
                        title="See check history"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onOpenWizard(src)}
                        title="Edit settings"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setConfirmDelete(src)}
                        title="Remove website"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-slate-800 transition-colors"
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
      <AnimatePresence>
        {confirmDelete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 backdrop-blur-[2px] p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16 }}
              className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
            >
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Stop watching this website?</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Removing <strong className="text-slate-900 dark:text-slate-200">{confirmDelete.name}</strong> will also
                remove its schedule, saved items, and price history from your local storage.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setConfirmDelete(null)}
                  className="px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Keep Watching
                </button>
                <button
                  onClick={() => handleDelete(confirmDelete)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-rose-600 text-white hover:bg-rose-500"
                >
                  Yes, Remove
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Run History Drawer */}
      <AnimatePresence>
        {historySource && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 dark:bg-black/60 backdrop-blur-[1px]"
          >
            <motion.div
              initial={{ x: 24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 24, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-xl bg-white dark:bg-[#111927] border-l border-slate-200 dark:border-slate-800 h-full overflow-y-auto p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {historySource.source.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-md">
                    {historySource.source.url}
                  </p>
                </div>
                <button
                  onClick={() => setHistorySource(null)}
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Past Checks</h4>
              {historySource.runs.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No checks have run yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {historySource.runs.map((run) => (
                    <div
                      key={run.id}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <StatusLabel status={run.status} />
                        <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                          {formatTimestamp(run.started_at)} · {run.duration_ms}ms
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-300 font-mono-tabular">
                        New: {run.items_discovered} · Updated: {run.items_updated} · No change: {run.items_unchanged}
                      </div>
                      {run.error_message && (
                        <div className="text-rose-600 dark:text-rose-400">{run.error_message}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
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
  const [tasks, setTasks] = useState<MonitoringTask[]>(() => api.peekTasks()?.tasks || []);
  const [runs, setRuns] = useState<CollectionRun[]>(() => api.peekRuns()?.runs || []);
  const [loading, setLoading] = useState(() => !api.peekTasks());
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async (forceFresh = false) => {
    if (tasks.length > 0 || runs.length > 0) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [tRes, rRes] = await Promise.all([api.getTasks(forceFresh), api.getRuns(undefined, forceFresh)]);
      setTasks(tRes.tasks);
      setRuns(rRes.runs);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Unable to load schedules right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(refreshTrigger > 0);
  }, [refreshTrigger]);

  const handleRunTask = async (taskId: number) => {
    setBusyId(taskId);
    setError(null);
    try {
      await api.runTask(taskId);
      await load();
      onDataChanged();
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Check did not complete right now.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (t: MonitoringTask) => {
    setBusyId(t.id);
    setError(null);
    try {
      if (t.is_active) await api.pauseTask(t.id);
      else await api.resumeTask(t.id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not update this schedule right now.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setBusyId(id);
    setError(null);
    try {
      await api.deleteTask(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not remove this schedule right now.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Automated Schedules</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            These checks run automatically in the background while OMNIRADAR is open on your computer.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/20 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load(true)}
            className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/40 font-semibold whitespace-nowrap shrink-0"
          >
            Try Again
          </button>
        </div>
      )}

      {loading && tasks.length === 0 ? (
        <div className="h-44 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : tasks.length === 0 ? (
        <div className="p-8 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
          No schedules yet. Adding any website automatically creates a check schedule here.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50">
              <tr>
                <th className="px-4 py-3 font-medium">Schedule</th>
                <th className="px-4 py-3 font-medium">How Often</th>
                <th className="px-4 py-3 font-medium">Notify When</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Next Check</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {tasks.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{t.name}</div>
                    <div className="text-slate-500 dark:text-slate-400">{t.source_name}</div>
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    Every {t.interval_minutes} min
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                    {t.condition_config?.price_below ? `Price below $${t.condition_config.price_below}` : ''}
                    {t.condition_config?.min_drop_pct ? ` Drop at least ${t.condition_config.min_drop_pct}%` : ''}
                    {t.condition_config?.keyword_match ? ` Mentions: ${t.condition_config.keyword_match}` : ''}
                    {!t.condition_config?.price_below &&
                      !t.condition_config?.min_drop_pct &&
                      !t.condition_config?.keyword_match &&
                      'Any new items or changes'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel status={t.is_active ? t.last_status || 'active' : 'paused'} />
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {t.is_active ? formatTimestamp(t.next_run_at) : 'Paused'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleRunTask(t.id)}
                        disabled={busyId === t.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-500 hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap"
                      >
                        {busyId === t.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>Check Now</span>
                      </button>
                      <button
                        onClick={() => handleToggle(t)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        title={t.is_active ? 'Pause schedule' : 'Resume schedule'}
                      >
                        {t.is_active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={() => handleDelete(t.id)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        title="Delete schedule"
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

      {/* Recent Checks Log */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent Check Log</h3>
        {runs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No checks recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 font-medium">Website</th>
                  <th className="py-2 font-medium">Type</th>
                  <th className="py-2 font-medium">Result</th>
                  <th className="py-2 font-medium text-right">New / Updated / Same</th>
                  <th className="py-2 font-medium text-right">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {runs.slice(0, 15).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 text-slate-800 dark:text-slate-200 font-medium">
                      {r.source_name || `Website #${r.source_id}`}
                    </td>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400 capitalize">{r.trigger_type}</td>
                    <td className="py-2.5">
                      <StatusLabel status={r.status} />
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                      +{r.items_discovered} / {r.items_updated} / {r.items_unchanged}
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular text-slate-500 dark:text-slate-400">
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
