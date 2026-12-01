import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Bot, ExternalLink, Plus, Radar, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import type { AiRuntimeInfo, NavSection, StarterTemplate } from '../types/omniradar';
import { formatTimestamp, StatusLabel } from './StatusText';

interface OverviewViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenWizard: (template?: StarterTemplate) => void;
  refreshTrigger: number;
}

export function OverviewView({ onNavigate, onOpenWizard, refreshTrigger }: OverviewViewProps) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getOverview>> | null>(null);
  const [analytics, setAnalytics] = useState<Awaited<ReturnType<typeof api.getAnalytics>> | null>(null);
  const [aiStatus, setAiStatus] = useState<AiRuntimeInfo | null>(null);
  const [templates, setTemplates] = useState<StarterTemplate[]>([]);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, an, tpl, ai] = await Promise.all([
        api.getOverview(),
        api.getAnalytics(),
        api.getStarterTemplates(),
        api.getAiStatus().catch(() => null),
      ]);
      setData(ov);
      setAnalytics(an);
      setTemplates(tpl.templates);
      setAiStatus(ai);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshTrigger]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      load();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-lg bg-[#111827] border border-slate-800 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-lg bg-[#111827] border border-slate-800 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-lg border border-rose-500/40 bg-rose-950/20 text-rose-200 flex items-center justify-between">
        <span>{error}</span>
        <button
          onClick={load}
          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/50 hover:bg-rose-500/10"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { stats } = data;
  const isFreshWorkspace = stats.totalSources === 0;

  return (
    <div className="space-y-6">
      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="p-4 rounded-lg bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Active Sources</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-100 font-mono-tabular">
            {stats.activeSources}
            <span className="text-xs text-slate-500 font-normal ml-1">/ {stats.totalSources}</span>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Active Tasks</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-100 font-mono-tabular">
            {stats.activeTasks}
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Collection Success</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-400 font-mono-tabular">
            {stats.successRate !== null ? `${stats.successRate}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
            {stats.successfulRuns} ok · {stats.failedRuns} failed
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Stored Discoveries</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-100 font-mono-tabular">
            {stats.totalItems}
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Detected Changes</div>
          <div className="mt-1.5 text-2xl font-semibold text-sky-400 font-mono-tabular">
            {stats.totalChanges}
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Unread Alerts</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-100 font-mono-tabular">
            {stats.unreadNotifications}
          </div>
        </div>
      </div>

      {/* Empty State Onboarding when no sources exist */}
      {isFreshWorkspace && (
        <div className="p-6 rounded-lg bg-[#111827] border border-slate-800 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2 text-sky-400 text-xs font-medium">
                <Radar className="w-4 h-4" />
                <span>Local SQLite Database Ready</span>
              </div>
              <h2 className="text-xl font-semibold text-slate-100">
                Add your first public website, feed, or product monitor
              </h2>
              <p className="text-sm text-slate-400">
                OMNIRADAR never displays fabricated sample numbers. Connect any permitted public HTML page,
                RSS/Atom feed, or JSON endpoint to begin tracking real discoveries and changes.
              </p>
            </div>
            <button
              onClick={() => onOpenWizard()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Open Rule Builder</span>
            </button>
          </div>

          {templates.length > 0 && (
            <div className="pt-4 border-t border-slate-800">
              <div className="text-xs font-medium text-slate-400 mb-3">
                Or test and configure a permitted public starter source in one click:
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {templates.slice(0, 3).map((tpl) => (
                  <button
                    key={tpl.id}
                    onClick={() => onOpenWizard(tpl)}
                    className="text-left p-3.5 rounded-lg border border-slate-800 bg-[#0B0F17] hover:border-sky-500/60 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-200 truncate">{tpl.name}</span>
                      <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2">{tpl.description}</p>
                    <div className="text-xs text-slate-500 font-mono-tabular">
                      {tpl.source_type.toUpperCase()} · {tpl.module_slug.replace(/_/g, ' ')}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Runtime Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <Bot className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>
            AI Engine:{' '}
            <span className="text-slate-200">
              {aiStatus?.configured
                ? `${aiStatus.provider} (${aiStatus.model})`
                : 'Local Deterministic Mode (set GEMINI_API_KEY or AI_PROVIDER in .env to enable AI synthesis)'}
            </span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`px-2.5 py-1 rounded border transition-colors ${
              autoRefresh
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                : 'border-slate-800 bg-[#111827] text-slate-400 hover:text-slate-200'
            }`}
          >
            {autoRefresh ? 'Auto-refresh 30s: On' : 'Auto-refresh 30s: Off'}
          </button>
        </div>
      </div>

      {/* Analytics + Recent Changes Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-5 rounded-lg bg-[#111827] border border-slate-800 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Collection Activity & Discoveries</h3>
              <p className="text-xs text-slate-400">Daily successful runs, failures, and newly stored items</p>
            </div>
            <button
              onClick={load}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-300 rounded-lg border border-slate-800 hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {!analytics || analytics.dailyRuns.length === 0 ? (
            <div className="flex-1 min-h-[220px] flex items-center justify-center border border-dashed border-slate-800 rounded-lg text-xs text-slate-500">
              Collection timeline will populate automatically after your first run.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.dailyRuns}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="day" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B0F17',
                      borderColor: '#1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="discovered" name="New Items" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="success" name="Runs OK" fill="#10B981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed" name="Failed" fill="#EF4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 p-5 rounded-lg bg-[#111827] border border-slate-800 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Recent Detected Changes</h3>
              <p className="text-xs text-slate-400">Latest price movements, new items, and page updates</p>
            </div>
            <button
              onClick={() => onNavigate('website_changes')}
              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {data.recentChanges.length === 0 ? (
            <div className="flex-1 min-h-[220px] flex items-center justify-center border border-dashed border-slate-800 rounded-lg text-xs text-slate-500">
              No changes detected yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {data.recentChanges.slice(0, 6).map((ch) => (
                <div key={ch.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-sky-300 capitalize">
                      {ch.change_type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-slate-500 font-mono-tabular">
                      {formatTimestamp(ch.detected_at)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{ch.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Source Health & Recent Execution Runs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-lg bg-[#111827] border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-100">Source Health</h3>
            <button
              onClick={() => onNavigate('sources')}
              className="text-xs text-sky-400 hover:text-sky-300"
            >
              Manage sources
            </button>
          </div>
          {data.sourcesHealth.length === 0 ? (
            <p className="text-xs text-slate-500">No configured sources yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {data.sourcesHealth.map((src) => (
                <div key={src.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-200 truncate">{src.name}</div>
                    <div className="text-xs text-slate-500">
                      {src.module_slug.replace(/_/g, ' ')} · Last run {formatTimestamp(src.last_collected_at)}
                    </div>
                  </div>
                  <StatusLabel status={src.health_status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-lg bg-[#111827] border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-100">Recent Collection Runs</h3>
            <button
              onClick={() => onNavigate('tasks')}
              className="text-xs text-sky-400 hover:text-sky-300"
            >
              Schedules
            </button>
          </div>
          {data.recentRuns.length === 0 ? (
            <p className="text-xs text-slate-500">No collection runs recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="pb-2 font-medium">Source</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium text-right">New / Upd</th>
                    <th className="pb-2 font-medium text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {data.recentRuns.slice(0, 6).map((run) => (
                    <tr key={run.id}>
                      <td className="py-2.5 text-slate-200 max-w-[180px] truncate">
                        {run.source_name || `Source #${run.source_id}`}
                      </td>
                      <td className="py-2.5">
                        <StatusLabel status={run.status} />
                      </td>
                      <td className="py-2.5 text-right font-mono-tabular text-slate-300">
                        +{run.items_discovered} / {run.items_updated}
                      </td>
                      <td className="py-2.5 text-right font-mono-tabular text-slate-400">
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

      {/* Recent Price & Feed Highlights if present */}
      {(data.recentPriceChanges.length > 0 || data.recentJobs.length > 0 || data.recentArticles.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-5 rounded-lg bg-[#111827] border border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-100">Latest Price Movements</h3>
              <button onClick={() => onNavigate('price_tracker')} className="text-xs text-sky-400">
                Open
              </button>
            </div>
            {data.recentPriceChanges.length === 0 ? (
              <p className="text-xs text-slate-500">No price movements recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentPriceChanges.map((p) => (
                  <div key={p.id} className="text-xs flex items-center justify-between gap-2">
                    <span className="text-slate-200 truncate">{p.item_title}</span>
                    <span
                      className={`font-mono-tabular whitespace-nowrap ${
                        p.price_diff < 0 ? 'text-emerald-400' : 'text-amber-400'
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

          <div className="p-5 rounded-lg bg-[#111827] border border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-100">Latest Job Discoveries</h3>
              <button onClick={() => onNavigate('job_monitor')} className="text-xs text-sky-400">
                Open
              </button>
            </div>
            {data.recentJobs.length === 0 ? (
              <p className="text-xs text-slate-500">No jobs collected yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentJobs.map((j) => (
                  <a
                    key={j.id}
                    href={j.canonical_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 text-xs text-slate-300 hover:text-sky-300"
                  >
                    <span className="truncate">{j.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 text-slate-500" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-lg bg-[#111827] border border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-100">Latest Articles & Papers</h3>
              <button onClick={() => onNavigate('news_aggregator')} className="text-xs text-sky-400">
                Open
              </button>
            </div>
            {data.recentArticles.length === 0 ? (
              <p className="text-xs text-slate-500">No articles or papers collected yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentArticles.map((a) => (
                  <a
                    key={a.id}
                    href={a.canonical_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 text-xs text-slate-300 hover:text-sky-300"
                  >
                    <span className="truncate">{a.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 text-slate-500" />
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
