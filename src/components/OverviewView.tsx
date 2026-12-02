import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Bot,
  Briefcase,
  ExternalLink,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { api, toFriendlyErrorMessage } from '../api/client';
import type { AiRuntimeInfo, NavSection, StarterTemplate } from '../types/omniradar';
import { formatTimestamp, StatusLabel } from './StatusText';

interface OverviewViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenWizard: (template?: StarterTemplate, prefillUrl?: string) => void;
  refreshTrigger: number;
  isDark?: boolean;
}

export function OverviewView({ onNavigate, onOpenWizard, refreshTrigger, isDark = false }: OverviewViewProps) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getOverview>> | null>(() => api.peekOverview());
  const [analytics, setAnalytics] = useState<Awaited<ReturnType<typeof api.getAnalytics>> | null>(() =>
    api.peekAnalytics()
  );
  const [aiStatus, setAiStatus] = useState<AiRuntimeInfo | null>(() => api.peekAiStatus());
  const [templates, setTemplates] = useState<StarterTemplate[]>(() => api.peekStarterTemplates()?.templates || []);
  const [quickPasteUrl, setQuickPasteUrl] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [loading, setLoading] = useState(() => !api.peekOverview());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async (forceFresh = false) => {
    if (data) setRefreshing(true);
    else setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const [ovRes, anRes, tplRes, aiRes] = await Promise.allSettled([
        api.getOverview(forceFresh),
        api.getAnalytics(forceFresh),
        api.getStarterTemplates(forceFresh),
        api.getAiStatus(forceFresh),
      ]);

      if (ovRes.status === 'fulfilled') {
        setData(ovRes.value);
      } else {
        const friendly = toFriendlyErrorMessage(
          ovRes.reason,
          'Could not refresh your dashboard right now. Please click Try Again.'
        );
        if (data) {
          setNotice(friendly);
        } else {
          setError(friendly);
        }
      }

      if (anRes.status === 'fulfilled') {
        setAnalytics(anRes.value);
      }
      if (tplRes.status === 'fulfilled') {
        setTemplates(tplRes.value.templates);
      }
      if (aiRes.status === 'fulfilled') {
        setAiStatus(aiRes.value);
      }
    } catch (err) {
      const friendly = toFriendlyErrorMessage(err, 'Unable to load your dashboard right now.');
      if (data) setNotice(friendly);
      else setError(friendly);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(refreshTrigger > 0);
  }, [refreshTrigger]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void load(true);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh]);

  const handleQuickStart = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickPasteUrl.trim();
    if (!cleaned) {
      onOpenWizard();
      return;
    }
    const normalized = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    setQuickPasteUrl('');
    onOpenWizard(undefined, normalized);
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-36 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-24 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-6 rounded-2xl border border-rose-200 dark:border-rose-500/40 bg-white dark:bg-[#111927] text-slate-800 dark:text-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-300">
              Temporarily reconnecting to your workspace
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void load(true)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Try Again</span>
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { stats } = data;
  const isFreshWorkspace = stats.totalSources === 0;
  const chartGridColor = isDark ? '#1E293B' : '#E2E8F0';
  const chartAxisColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
    borderColor: isDark ? '#1E293B' : '#E2E8F0',
    color: isDark ? '#F1F5F9' : '#0F172A',
    borderRadius: '10px',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
          <span>{notice}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void load(true)}
              className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/40 font-semibold whitespace-nowrap"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="p-1 text-amber-700 dark:text-amber-300 hover:opacity-75"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Friendly Quick-Start Hero Card */}
      <div className="p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {isFreshWorkspace
                ? 'Welcome! Paste any website to start watching it automatically'
                : 'Track any new website, product, or news feed in seconds'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No coding or technical setup needed. Paste a link below and OMNIRADAR will automatically read prices, headlines, jobs, and updates for you.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <Bot className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>
              {aiStatus?.configured
                ? `Smart AI Ready (${aiStatus.model})`
                : 'Runs 100% locally on your computer'}
            </span>
          </div>
        </div>

        <form onSubmit={handleQuickStart} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={quickPasteUrl}
              onChange={(e) => setQuickPasteUrl(e.target.value)}
              placeholder="Paste any website link here (e.g. a store product, job board, or news page)..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500 transition-colors"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Check & Watch Site</span>
          </button>
        </form>

        {/* Friendly 1-click starter examples when empty or collapsed hint */}
        {isFreshWorkspace && templates.length > 0 && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Or try one of these safe examples with 1 click:
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {templates.slice(0, 3).map((tpl) => {
                const Icon =
                  tpl.module_slug === 'price_tracker'
                    ? Tag
                    : tpl.module_slug === 'job_monitor'
                      ? Briefcase
                      : Newspaper;
                return (
                  <motion.button
                    key={tpl.id}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.15 }}
                    onClick={() => onOpenWizard(tpl)}
                    className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111B] hover:border-sky-400 dark:hover:border-sky-500/60 hover:bg-white dark:hover:bg-slate-900/60 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                        <Icon className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                        <span className="truncate">{tpl.name}</span>
                      </span>
                      <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{tpl.description}</p>
                  </motion.button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Clear, Approachable Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Websites Watched</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono-tabular">
            {stats.activeSources}
            <span className="text-xs text-slate-400 dark:text-slate-500 font-normal ml-1">/ {stats.totalSources}</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Auto-Checks On</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono-tabular">
            {stats.activeTasks}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Check Reliability</div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono-tabular">
            {stats.successRate !== null ? `${stats.successRate}%` : 'Ready'}
          </div>
          <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
            {stats.successfulRuns} ok · {stats.failedRuns} missed
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Saved Items</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono-tabular">
            {stats.totalItems}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Updates Found</div>
          <div className="mt-1.5 text-2xl font-bold text-sky-600 dark:text-sky-400 font-mono-tabular">
            {stats.totalChanges}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Unread Alerts</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono-tabular">
            {stats.unreadNotifications}
          </div>
        </div>
      </div>

      {/* Activity + Recent Updates Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Daily Activity</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                New items found and completed website checks per day
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAutoRefresh((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  autoRefresh
                    ? 'border-sky-500/60 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {autoRefresh ? 'Auto-refresh: On' : 'Auto-refresh: Off'}
              </button>
              <button
                type="button"
                onClick={() => void load(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {!analytics || analytics.dailyRuns.length === 0 ? (
            <div className="flex-1 min-h-[220px] flex items-center justify-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500 dark:text-slate-400">
              Your daily chart will appear automatically right after your first check runs.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.dailyRuns}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis dataKey="day" stroke={chartAxisColor} fontSize={11} />
                  <YAxis stroke={chartAxisColor} fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="discovered" name="New Items" fill="#0284C7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="success" name="Completed Checks" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed" name="Could Not Reach" fill="#E11D48" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Latest Updates Found</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Recent price moves and page changes</p>
            </div>
            <button
              onClick={() => onNavigate('website_changes')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 whitespace-nowrap shrink-0"
            >
              <span>See all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {data.recentChanges.length === 0 ? (
            <div className="flex-1 min-h-[220px] flex items-center justify-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500 dark:text-slate-400 px-4 text-center">
              When a watched page changes or drops in price, you will see what changed right here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.recentChanges.slice(0, 6).map((ch) => (
                <div key={ch.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-sky-700 dark:text-sky-300 capitalize">
                      {ch.change_type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500 font-mono-tabular">
                      {formatTimestamp(ch.detected_at)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 line-clamp-2">{ch.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Watched Sites Health & Recent Checks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Website Status</h3>
            <button
              onClick={() => onNavigate('sources')}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700"
            >
              Manage websites
            </button>
          </div>
          {data.sourcesHealth.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No websites watched yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.sourcesHealth.map((src) => (
                <div key={src.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">{src.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Last checked {formatTimestamp(src.last_collected_at)}
                    </div>
                  </div>
                  <StatusLabel status={src.health_status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent Checks</h3>
            <button
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700"
            >
              View schedules
            </button>
          </div>
          {data.recentRuns.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No checks recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="pb-2 font-medium">Website</th>
                    <th className="pb-2 font-medium">Result</th>
                    <th className="pb-2 font-medium text-right">New / Updated</th>
                    <th className="pb-2 font-medium text-right">Speed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {data.recentRuns.slice(0, 6).map((run) => (
                    <tr key={run.id}>
                      <td className="py-2.5 text-slate-800 dark:text-slate-200 max-w-[180px] truncate">
                        {run.source_name || `Website #${run.source_id}`}
                      </td>
                      <td className="py-2.5">
                        <StatusLabel status={run.status} />
                      </td>
                      <td className="py-2.5 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        +{run.items_discovered} / {run.items_updated}
                      </td>
                      <td className="py-2.5 text-right font-mono-tabular text-slate-500 dark:text-slate-400">
                        {run.duration_ms}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Highlights row if items exist */}
      {(data.recentPriceChanges.length > 0 || data.recentJobs.length > 0 || data.recentArticles.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent Price Moves</h3>
              <button onClick={() => onNavigate('price_tracker')} className="text-xs font-medium text-sky-600 dark:text-sky-400">
                Open
              </button>
            </div>
            {data.recentPriceChanges.length === 0 ? (
              <p className="text-xs text-slate-500">No price changes yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentPriceChanges.map((p) => (
                  <div key={p.id} className="text-xs flex items-center justify-between gap-2">
                    <span className="text-slate-800 dark:text-slate-200 truncate">{p.item_title}</span>
                    <span
                      className={`font-mono-tabular whitespace-nowrap font-medium ${
                        p.price_diff < 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {p.currency} {Number(p.price_numeric).toFixed(2)} ({p.pct_change > 0 ? '+' : ''}
                      {p.pct_change}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Latest Job Openings</h3>
              <button onClick={() => onNavigate('job_monitor')} className="text-xs font-medium text-sky-600 dark:text-sky-400">
                Open
              </button>
            </div>
            {data.recentJobs.length === 0 ? (
              <p className="text-xs text-slate-500">No jobs saved yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentJobs.map((j) => (
                  <a
                    key={j.id}
                    href={j.canonical_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300"
                  >
                    <span className="truncate">{j.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Latest News & Studies</h3>
              <button onClick={() => onNavigate('news_aggregator')} className="text-xs font-medium text-sky-600 dark:text-sky-400">
                Open
              </button>
            </div>
            {data.recentArticles.length === 0 ? (
              <p className="text-xs text-slate-500">No articles saved yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentArticles.map((a) => (
                  <a
                    key={a.id}
                    href={a.canonical_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300"
                  >
                    <span className="truncate">{a.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
