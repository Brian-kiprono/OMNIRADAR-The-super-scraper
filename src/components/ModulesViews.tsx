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
import { Bookmark, Bot, ExternalLink, Loader2, Plus, Search, TrendingDown, TrendingUp, X } from 'lucide-react';
import { api } from '../api/client';
import type { ChangeEvent, CollectedItem } from '../types/omniradar';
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
      setNotice(err instanceof Error ? err.message : 'AI insights unavailable.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && runAnalysis()}
          placeholder={`Optional focus for ${label} (e.g. highlight top drops, anomalies, key skills)...`}
          className="flex-1 px-3 py-1.5 text-xs bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-sky-500"
        />
        <button
          type="button"
          onClick={runAnalysis}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
          <span>{loading ? 'Synthesizing...' : 'AI Synthesize Insights'}</span>
        </button>
      </div>

      {notice && <div className="text-xs text-slate-400">{notice}</div>}

      {result && (
        <div className="p-3.5 rounded bg-[#0B0F17] border border-sky-500/30 space-y-2">
          <div className="flex items-center justify-between text-xs text-sky-300">
            <span className="font-semibold">AI Analysis ({label})</span>
            <div className="flex items-center gap-3">
              <span className="font-mono-tabular text-slate-500">
                {result.provider} · {result.model}
              </span>
              <button
                type="button"
                onClick={() => setResult(null)}
                aria-label="Dismiss AI analysis"
                className="text-slate-500 hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">{result.text}</div>
        </div>
      )}
    </div>
  );
}

export function PriceTrackerView({
  onOpenWizard,
  refreshTrigger,
}: {
  onOpenWizard: (moduleSlug: string) => void;
  refreshTrigger: number;
}) {
  const [products, setProducts] = useState<CollectedItem[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getPriceTracker();
      setProducts(res.products);
      setHistory(res.priceHistory);
      if (res.products.length > 0 && !selectedItemId) {
        setSelectedItemId(res.products[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshTrigger]);

  const activeSeries = history
    .filter((h) => (selectedItemId ? h.item_id === selectedItemId : true))
    .map((h) => ({
      time: formatTimestamp(h.observed_at),
      price: Number(h.price_numeric),
      title: h.item_title,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Price Tracker</h2>
          <p className="text-xs text-slate-400">
            Track publicly listed product prices, historical price observations, and drop thresholds.
          </p>
        </div>
        <button
          onClick={() => onOpenWizard('price_tracker')}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Track Product URL</span>
        </button>
      </div>

      {products.length > 0 && <ModuleAiInsightsPanel moduleSlug="price_tracker" label="Price Tracker" />}

      {loading ? (
        <div className="h-56 rounded-lg bg-[#111827] border border-slate-800 animate-pulse" />
      ) : products.length === 0 ? (
        <div className="p-10 rounded-lg bg-[#111827] border border-slate-800 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">No tracked products yet</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Add any public product page URL and map the price element using the Visual Rule Builder.
          </p>
          <button
            onClick={() => onOpenWizard('price_tracker')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Product Monitor</span>
          </button>
        </div>
      ) : (
        <>
          <div className="p-5 rounded-lg bg-[#111827] border border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Price History Timeline</h3>
                <p className="text-xs text-slate-400">Select a product row below to inspect its observed price curve</p>
              </div>
              <select
                value={selectedItemId ?? ''}
                onChange={(e) => setSelectedItemId(Number(e.target.value))}
                className="px-3 py-1.5 text-xs bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200 max-w-xs"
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="time" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B0F17',
                      borderColor: '#1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="price"
                    name="Price"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    dot={{ r: 4, fill: '#38BDF8' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg bg-[#111827] border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400 bg-slate-900/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium text-right">Current Price</th>
                  <th className="px-4 py-3 font-medium text-right">Previous</th>
                  <th className="px-4 py-3 font-medium text-right">Change</th>
                  <th className="px-4 py-3 font-medium">Availability</th>
                  <th className="px-4 py-3 font-medium">Last Seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {products.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setSelectedItemId(p.id)}
                    className={`cursor-pointer hover:bg-slate-900/60 ${
                      selectedItemId === p.id ? 'bg-slate-900/70' : ''
                    }`}
                  >
                    <td className="px-4 py-3 max-w-sm">
                      <div className="font-medium text-slate-100 truncate">{p.title}</div>
                      <a
                        href={p.canonical_url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-slate-500 hover:text-sky-400"
                      >
                        <span className="truncate max-w-xs">{p.source_name}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-slate-100">
                      {p.price_numeric !== null ? `${p.currency || 'USD'} ${p.price_numeric.toFixed(2)}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-slate-400">
                      {p.previous_price !== null && p.previous_price !== undefined
                        ? `${p.currency || 'USD'} ${Number(p.previous_price).toFixed(2)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">
                      {p.pct_change !== null && p.pct_change !== undefined ? (
                        <span
                          className={`inline-flex items-center gap-1 ${
                            p.pct_change < 0 ? 'text-emerald-400' : 'text-amber-400'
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
                        <span className="text-slate-500">Baseline</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{p.availability || 'Not listed'}</td>
                    <td className="px-4 py-3 font-mono-tabular text-slate-400 whitespace-nowrap">
                      {formatTimestamp(p.last_seen_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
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
  const [changes, setChanges] = useState<ChangeEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getChanges(moduleSlug)
      .then((res) => setChanges(res.changes))
      .finally(() => setLoading(false));
  }, [moduleSlug, refreshTrigger]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">{title}</h2>
          <p className="text-xs text-slate-400">{description}</p>
        </div>
        <button
          onClick={() => onOpenWizard(moduleSlug || 'website_changes')}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Page Monitor</span>
        </button>
      </div>

      {loading ? (
        <div className="h-48 rounded-lg bg-[#111827] border border-slate-800 animate-pulse" />
      ) : changes.length === 0 ? (
        <div className="p-10 rounded-lg bg-[#111827] border border-slate-800 text-center space-y-2">
          <p className="text-sm font-medium text-slate-200">No changes recorded yet</p>
          <p className="text-xs text-slate-400">
            Changes appear here in before-and-after format whenever a monitored page or field updates.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {changes.map((ch) => (
            <div key={ch.id} className="p-4 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs space-x-2">
                  <span className="font-semibold text-sky-300 capitalize">
                    {ch.change_type.replace(/_/g, ' ')}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-300">{ch.source_name}</span>
                </div>
                <span className="text-xs font-mono-tabular text-slate-500">
                  {formatTimestamp(ch.detected_at)}
                </span>
              </div>

              <p className="text-sm text-slate-200">{ch.summary}</p>

              {(ch.previous_value || ch.current_value) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded bg-[#0B0F17] border border-slate-800">
                    <div className="text-slate-500 mb-1">Before</div>
                    <div className="text-rose-300/90 font-mono-tabular break-words">
                      {ch.previous_value || '— (new item)'}
                    </div>
                  </div>
                  <div className="p-3 rounded bg-[#0B0F17] border border-slate-800">
                    <div className="text-slate-500 mb-1">After</div>
                    <div className="text-emerald-300 font-mono-tabular break-words">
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
  const [items, setItems] = useState<CollectedItem[]>([]);
  const [search, setSearch] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getItems({
        module: moduleSlug,
        search: search.trim() || undefined,
        saved: savedOnly || undefined,
        page_size: 40,
      });
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [moduleSlug, savedOnly, refreshTrigger]);

  const toggleSaved = async (item: CollectedItem) => {
    await api.updateItem(item.id, { is_saved: !item.is_saved });
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, is_saved: i.is_saved ? 0 : 1 } : i))
    );
  };

  const markRead = async (item: CollectedItem) => {
    await api.updateItem(item.id, { is_read: !item.is_read });
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, is_read: i.is_read ? 0 : 1 } : i))
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">{title}</h2>
          <p className="text-xs text-slate-400">{description}</p>
        </div>
        <button
          onClick={() => onOpenWizard(moduleSlug)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add {title} Source</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Filter discoveries by title, summary, author, or location..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-sky-500"
          />
        </div>
        <button
          onClick={load}
          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800"
        >
          Search
        </button>
        <button
          onClick={() => setSavedOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
            savedOnly
              ? 'border-sky-500 bg-sky-500/15 text-sky-300'
              : 'border-slate-800 bg-[#111827] text-slate-400 hover:text-slate-200'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>Saved Only</span>
        </button>
      </div>

      {items.length > 0 && <ModuleAiInsightsPanel moduleSlug={moduleSlug} label={title} />}

      {loading ? (
        <div className="h-48 rounded-lg bg-[#111827] border border-slate-800 animate-pulse" />
      ) : items.length === 0 ? (
        <div className="p-10 rounded-lg bg-[#111827] border border-slate-800 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">No items collected in {title} yet</p>
          <p className="text-xs text-slate-400">
            Add a public feed, endpoint, or page source to start collecting structured discoveries here.
          </p>
          <button
            onClick={() => onOpenWizard(moduleSlug)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950"
          >
            <Plus className="w-4 h-4" />
            <span>Configure Source</span>
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-800/80 rounded-lg bg-[#111827] border border-slate-800">
          {items.map((item) => (
            <div key={item.id} className="p-4 hover:bg-slate-900/40 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{item.source_name}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    Seen {item.observation_count}x · {formatTimestamp(item.published_at || item.first_seen_at)}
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
                </div>

                <a
                  href={item.canonical_url}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1.5 text-sm font-semibold hover:text-sky-300 ${
                    item.is_read ? 'text-slate-400' : 'text-slate-100'
                  }`}
                >
                  <span>{item.title}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                </a>

                {item.summary && <p className="text-xs text-slate-400 line-clamp-2">{item.summary}</p>}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {item.price_numeric !== null && (
                  <span className="font-mono-tabular text-xs font-semibold text-emerald-400 mr-2">
                    {item.currency || 'USD'} {item.price_numeric.toFixed(2)}
                  </span>
                )}
                <button
                  onClick={() => markRead(item)}
                  className="px-2.5 py-1.5 text-xs rounded border border-slate-800 text-slate-400 hover:text-slate-100"
                >
                  {item.is_read ? 'Unread' : 'Mark Read'}
                </button>
                <button
                  onClick={() => toggleSaved(item)}
                  aria-label="Save item"
                  className={`p-1.5 rounded border ${
                    item.is_saved
                      ? 'border-sky-500/60 text-sky-400 bg-sky-500/10'
                      : 'border-slate-800 text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
