import { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDown,
  ArrowRight,
  Bookmark,
  BookOpen,
  Bot,
  ExternalLink,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { api, toFriendlyErrorMessage } from '../api/client';
import type { ChangeEvent, CollectedItem } from '../types/omniradar';
import { EasySummaryModal, extractItemMedia, ItemDetailModal, ResilientImage } from './MediaViewers';
import { formatTimestamp } from './StatusText';

function ModuleAiInsightsPanel({ moduleSlug, label }: { moduleSlug: string; label: string }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ text: string; provider: string; model: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const runAnalysis = async () => {
    setLoading(true);
    setNotice(null);
    try {
      const res = await api.analyzeItemsWithAi({
        module_slug: moduleSlug,
        question: question.trim() || undefined,
      });
      setResult({ text: res.text, provider: res.provider, model: res.model });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'AI summary unavailable right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && runAnalysis()}
          placeholder={`Ask AI anything about these ${label.toLowerCase()} (optional)...`}
          className="flex-1 px-3.5 py-2 text-xs bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
        />
        <button
          type="button"
          onClick={runAnalysis}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
          <span>{loading ? 'Summarizing...' : 'AI Summarize'}</span>
        </button>
      </div>

      {notice && <div className="text-xs text-slate-500 dark:text-slate-400">{notice}</div>}

      {result && (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B111B] border border-sky-200 dark:border-sky-500/30 space-y-2">
          <div className="flex items-center justify-between text-xs text-sky-700 dark:text-sky-300">
            <span className="font-semibold">AI Summary ({label})</span>
            <div className="flex items-center gap-3">
              <span className="font-mono-tabular text-slate-500">
                {result.provider} · {result.model}
              </span>
              <button
                type="button"
                onClick={() => setResult(null)}
                aria-label="Dismiss AI analysis"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
            {result.text}
          </div>
        </div>
      )}
    </div>
  );
}

export function PriceTrackerView({
  moduleSlug = 'price_tracker',
  title = 'Price Drops',
  description = 'Keep an eye on store product prices, stock status, and price history over time.',
  onOpenWizard,
  refreshTrigger,
  isDark = false,
}: {
  moduleSlug?: string;
  title?: string;
  description?: string;
  onOpenWizard: (moduleSlug: string) => void;
  refreshTrigger: number;
  isDark?: boolean;
}) {
  const [products, setProducts] = useState<CollectedItem[]>(() => api.peekPriceTracker()?.products || []);
  const [history, setHistory] = useState<any[]>(() => api.peekPriceTracker()?.priceHistory || []);
  const [selectedItemId, setSelectedItemId] = useState<number | null>(
    () => api.peekPriceTracker()?.products?.[0]?.id ?? null
  );
  const [loading, setLoading] = useState(() => !api.peekPriceTracker());
  const [refreshing, setRefreshing] = useState(false);
  const [easySummaryOpen, setEasySummaryOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (forceFresh = false) => {
    if (products.length > 0) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getPriceTracker(forceFresh);
      setProducts(res.products);
      setHistory(res.priceHistory);
      if (res.products.length > 0 && !selectedItemId) {
        setSelectedItemId(res.products[0].id);
      }
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load tracked prices right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(refreshTrigger > 0);
  }, [refreshTrigger]);

  const activeSeries = history
    .filter((h) => (selectedItemId ? h.item_id === selectedItemId : true))
    .map((h) => ({
      time: formatTimestamp(h.observed_at),
      price: Number(h.price_numeric),
      title: h.item_title,
    }));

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          {products.length > 0 && (
            <button
              type="button"
              onClick={() => setEasySummaryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Easy Read Summary</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            onClick={() => onOpenWizard(moduleSlug)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Watch {title}</span>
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

      {products.length > 0 && <ModuleAiInsightsPanel moduleSlug={moduleSlug} label={title} />}

      {loading && products.length === 0 ? (
        <div className="h-56 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : products.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">No items watched yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Paste any public store product, listing, or price link and OMNIRADAR will automatically watch its price and availability for you.
          </p>
          <button
            onClick={() => onOpenWizard(moduleSlug)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 text-white dark:text-slate-950"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Website</span>
          </button>
        </div>
      ) : (
        <>
          <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Price History Chart</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pick any product below to see how its price changed
                </p>
              </div>
              <select
                value={selectedItemId ?? ''}
                onChange={(e) => setSelectedItemId(Number(e.target.value))}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 max-w-xs"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={activeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis dataKey="time" stroke={chartAxisColor} fontSize={11} />
                  <YAxis stroke={chartAxisColor} fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line
                    type="monotone"
                    dataKey="price"
                    name="Price"
                    stroke="#0284C7"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#0284C7' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium text-right">Current Price</th>
                  <th className="px-4 py-3 font-medium text-right">Previous Price</th>
                  <th className="px-4 py-3 font-medium text-right">Difference</th>
                  <th className="px-4 py-3 font-medium">Stock Status</th>
                  <th className="px-4 py-3 font-medium">Last Checked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {products.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setSelectedItemId(p.id)}
                    className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-colors ${
                      selectedItemId === p.id ? 'bg-sky-50/70 dark:bg-slate-900/70' : ''
                    }`}
                  >
                    <td className="px-4 py-3 max-w-sm">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{p.title}</div>
                      <a
                        href={p.canonical_url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400"
                      >
                        <span className="truncate max-w-xs">{p.source_name}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                      {p.price_numeric !== null ? `${p.currency || 'USD'} ${p.price_numeric.toFixed(2)}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-slate-500 dark:text-slate-400">
                      {p.previous_price !== null && p.previous_price !== undefined
                        ? `${p.currency || 'USD'} ${Number(p.previous_price).toFixed(2)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">
                      {p.pct_change !== null && p.pct_change !== undefined ? (
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            p.pct_change < 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {p.pct_change < 0 ? (
                            <TrendingDown className="w-3.5 h-3.5" />
                          ) : (
                            <TrendingUp className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {p.pct_change > 0 ? '+' : ''}
                            {p.pct_change}%
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">Starting price</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{p.availability || 'Not listed'}</td>
                    <td className="px-4 py-3 font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatTimestamp(p.last_seen_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <EasySummaryModal
        isOpen={easySummaryOpen}
        title={`${title} — Easy Summary`}
        items={products}
        onClose={() => setEasySummaryOpen(false)}
      />
    </div>
  );
}

export function WebsiteChangesView({
  moduleSlug,
  title,
  description,
  onOpenWizard,
  refreshTrigger,
}: {
  moduleSlug?: string;
  title: string;
  description: string;
  onOpenWizard: (moduleSlug: string) => void;
  refreshTrigger: number;
}) {
  const [changes, setChanges] = useState<ChangeEvent[]>(() => api.peekChanges(moduleSlug)?.changes || []);
  const [loading, setLoading] = useState(() => !api.peekChanges(moduleSlug));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (forceFresh = false) => {
    const cached = !forceFresh ? api.peekChanges(moduleSlug) : null;
    if (cached) {
      setChanges(cached.changes);
    }
    if (cached || changes.length > 0) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getChanges(moduleSlug, forceFresh);
      setChanges(res.changes);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load recent page updates right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(refreshTrigger > 0);
  }, [moduleSlug, refreshTrigger]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            onClick={() => onOpenWizard(moduleSlug || 'website_changes')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Watch a Page</span>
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

      {loading && changes.length === 0 ? (
        <div className="h-48 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : changes.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">No changes detected yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Whenever a watched page updates its text, price, or stock, the clear before-and-after difference appears here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {changes.map((ch) => (
            <div
              key={ch.id}
              className="p-4 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs space-x-2">
                  <span className="font-semibold text-sky-700 dark:text-sky-300 capitalize">
                    {ch.change_type.replace(/_/g, ' ')}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 font-medium">{ch.source_name}</span>
                </div>
                <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                  {formatTimestamp(ch.detected_at)}
                </span>
              </div>

              <p className="text-sm text-slate-800 dark:text-slate-200">{ch.summary}</p>

              {(ch.previous_value || ch.current_value) && (
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400 font-medium mb-1">Before</div>
                    {ch.previous_value ? (
                      <div className="text-rose-700 dark:text-rose-300/90 break-words">{ch.previous_value}</div>
                    ) : (
                      <div className="text-slate-600 dark:text-slate-400 italic break-words">
                        First time spotted (nothing recorded before)
                      </div>
                    )}
                  </div>
                  <div
                    className="flex items-center justify-center text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  >
                    <ArrowRight className="w-4 h-4 hidden md:block" />
                    <ArrowDown className="w-4 h-4 md:hidden" />
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400 font-medium mb-1">After</div>
                    <div className="text-emerald-700 dark:text-emerald-300 break-words">
                      {ch.current_value || '—'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ModuleWorkbenchView({
  moduleSlug,
  title,
  description,
  onOpenWizard,
  refreshTrigger,
}: {
  moduleSlug: string;
  title: string;
  description: string;
  onOpenWizard: (moduleSlug: string) => void;
  refreshTrigger: number;
}) {
  const [items, setItems] = useState<CollectedItem[]>(
    () => api.peekItems({ module: moduleSlug, page_size: 40 })?.items || []
  );
  const [search, setSearch] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);
  const [loading, setLoading] = useState(() => !api.peekItems({ module: moduleSlug, page_size: 40 }));
  const [refreshing, setRefreshing] = useState(false);
  const [easySummaryOpen, setEasySummaryOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<CollectedItem | null>(null);
  const [detailMode, setDetailMode] = useState<'easy' | 'full'>('easy');

  const load = async (forceFresh = false) => {
    const queryParams = {
      module: moduleSlug,
      search: search.trim() || undefined,
      saved: savedOnly || undefined,
      page_size: 40,
    };
    const cached = !forceFresh ? api.peekItems(queryParams) : null;
    if (cached) {
      setItems(cached.items);
    }
    if (cached || items.length > 0) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getItems(queryParams, forceFresh);
      setItems(res.items);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, `Could not load ${title.toLowerCase()} right now.`));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(refreshTrigger > 0);
  }, [moduleSlug, savedOnly, refreshTrigger]);

  const toggleSaved = async (item: CollectedItem) => {
    setError(null);
    try {
      await api.updateItem(item.id, { is_saved: !item.is_saved });
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, is_saved: i.is_saved ? 0 : 1 } : i))
      );
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not save bookmark right now.'));
    }
  };

  const markRead = async (item: CollectedItem) => {
    setError(null);
    try {
      await api.updateItem(item.id, { is_read: !item.is_read });
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, is_read: i.is_read ? 0 : 1 } : i))
      );
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not update this item right now.'));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setEasySummaryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Easy Read Summary</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            onClick={() => onOpenWizard(moduleSlug)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add to {title}</span>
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

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void load(true)}
            placeholder="Search by keyword, company, author, or place..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
          />
        </div>
        <button
          onClick={() => void load(true)}
          className="px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Search
        </button>
        <button
          onClick={() => setSavedOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors ${
            savedOnly
              ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>Bookmarks Only</span>
        </button>
      </div>

      {items.length > 0 && <ModuleAiInsightsPanel moduleSlug={moduleSlug} label={title} />}

      {loading && items.length === 0 ? (
        <div className="h-48 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : items.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Nothing collected here yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add any public website or feed to collect clean updates in {title}.
          </p>
          <button
            onClick={() => onOpenWizard(moduleSlug)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 text-white dark:text-slate-950"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Website</span>
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 shadow-xs">
          {items.map((item) => {
            const media = extractItemMedia(item);
            const thumb = media.images[0] || null;
            return (
              <div
                key={item.id}
                className="p-4 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <ResilientImage
                    src={thumb}
                    alt={item.title}
                    kind="site"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800 mt-0.5"
                    fallbackClassName="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0 mt-0.5"
                  />

                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-600 dark:text-slate-300">{item.source_name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {formatTimestamp(item.published_at || item.first_seen_at)}
                      </span>
                      {item.author && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.author}</span>
                        </>
                      )}
                      {item.location && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.location}</span>
                        </>
                      )}
                      {media.videos.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-600 dark:text-sky-400 font-medium">
                            {media.videos.length} video
                          </span>
                        </>
                      )}
                      {media.images.length > 1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{media.images.length} images</span>
                        </>
                      )}
                    </div>

                    <a
                      href={item.canonical_url}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex items-center gap-1.5 text-sm font-semibold hover:text-sky-600 dark:hover:text-sky-300 ${
                        item.is_read ? 'text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      <span>{item.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    </a>

                    {item.summary && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{item.summary}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 sm:pt-1">
                  {item.price_numeric !== null ? (
                    <span className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400 mr-1">
                      {item.currency || 'USD'} {item.price_numeric.toFixed(2)}
                    </span>
                  ) : item.normalized_data?.salary ? (
                    <span className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400 mr-1">
                      {item.normalized_data.salary}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setDetailMode('easy');
                      setDetailItem(item);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Easy Read</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailMode('full');
                      setDetailItem(item);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Details</span>
                  </button>
                  <button
                    onClick={() => markRead(item)}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {item.is_read ? 'Mark Unread' : 'Mark Done'}
                  </button>
                  <button
                    onClick={() => toggleSaved(item)}
                    aria-label="Bookmark item"
                    className={`p-1.5 rounded-lg border transition-colors ${
                      item.is_saved
                        ? 'border-sky-500/60 text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/10'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ItemDetailModal
        item={detailItem}
        initialMode={detailMode}
        onClose={() => setDetailItem(null)}
        onToggleSaved={toggleSaved}
      />
      <EasySummaryModal
        isOpen={easySummaryOpen}
        title={`${title} — Easy Summary`}
        items={items}
        onClose={() => setEasySummaryOpen(false)}
      />
    </div>
  );
}
