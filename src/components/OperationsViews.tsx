import { useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  Bot,
  Check,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Search,
  Send,
  Shield,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { CollectedItem, IntegrationStatus, NotificationItem } from '../types/omniradar';
import { formatTimestamp, StatusLabel } from './StatusText';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function DataExplorerView({ refreshTrigger }: { refreshTrigger: number }) {
  const [items, setItems] = useState<CollectedItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [sort, setSort] = useState('last_seen_desc');
  const [savedOnly, setSavedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedHistory, setSelectedHistory] = useState<Awaited<
    ReturnType<typeof api.getItemHistory>
  > | null>(null);

  const load = async (targetPage = page) => {
    setLoading(true);
    try {
      const res = await api.getItems({
        page: targetPage,
        page_size: 20,
        search: search.trim() || undefined,
        module: moduleFilter || undefined,
        sort,
        saved: savedOnly || undefined,
      });
      setItems(res.items);
      setPage(res.pagination.page);
      setTotalPages(res.pagination.totalPages);
      setTotal(res.pagination.total);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(1);
  }, [moduleFilter, sort, savedOnly, refreshTrigger]);

  const handleBulkExport = async (format: 'csv' | 'json') => {
    const res = await api.generateExport({
      format,
      name: `omniradar-explorer-${moduleFilter || 'all'}`,
      filters: { moduleSlug: moduleFilter || undefined, search: search.trim() || undefined, savedOnly },
    });
    triggerDownload(res.blob, res.filename);
  };

  const inspectItem = async (id: number) => {
    const details = await api.getItemHistory(id);
    setSelectedHistory(details);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Data Explorer</h2>
          <p className="text-xs text-slate-400 font-mono-tabular">
            {total} deduplicated record(s) persisted in SQLite
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleBulkExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={() => handleBulkExport('json')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load(1)}
            placeholder="Search titles, summaries, authors..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-sky-500"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-200"
        >
          <option value="">All Modules</option>
          <option value="price_tracker">Price Tracker</option>
          <option value="job_monitor">Job Monitor</option>
          <option value="news_aggregator">News & Articles</option>
          <option value="website_changes">Website Changes</option>
          <option value="competitor_monitor">Competitors</option>
          <option value="research_monitor">Research</option>
          <option value="social_monitor">Social & Community</option>
          <option value="custom_monitor">Custom Monitor</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-2 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-200"
        >
          <option value="last_seen_desc">Recently Observed</option>
          <option value="first_seen_desc">Newest Discovered</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="title_asc">Title A–Z</option>
        </select>
        <button
          onClick={() => setSavedOnly((s) => !s)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border ${
            savedOnly ? 'border-sky-500 bg-sky-500/15 text-sky-300' : 'border-slate-800 bg-[#111827] text-slate-400'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>Saved</span>
        </button>
        <button
          onClick={() => load(1)}
          className="px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
        >
          Apply
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg bg-[#111827] border border-slate-800">
        {loading ? (
          <div className="h-52 animate-pulse" />
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            No collected items match the current filters.
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400 bg-slate-900/50">
              <tr>
                <th className="px-4 py-3 font-medium">Title & Source</th>
                <th className="px-4 py-3 font-medium">Module</th>
                <th className="px-4 py-3 font-medium text-right">Price</th>
                <th className="px-4 py-3 font-medium text-right">Seen</th>
                <th className="px-4 py-3 font-medium">Last Observed</th>
                <th className="px-4 py-3 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-900/40">
                  <td className="px-4 py-3 max-w-md">
                    <div className="font-medium text-slate-100 truncate">{item.title}</div>
                    <div className="text-slate-500 truncate">{item.source_name}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-300 capitalize whitespace-nowrap">
                    {item.module_slug.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-emerald-400 whitespace-nowrap">
                    {item.price_numeric !== null ? `${item.currency || 'USD'} ${item.price_numeric.toFixed(2)}` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-slate-300">
                    {item.observation_count}x
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-slate-400 whitespace-nowrap">
                    {formatTimestamp(item.last_seen_at)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => inspectItem(item.id)}
                      className="px-2.5 py-1 rounded border border-slate-700 text-slate-200 hover:border-sky-500"
                    >
                      History
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-mono-tabular">
          Page {page} of {totalPages}
        </span>
        <div className="flex gap-2">
          <button
            disabled={page <= 1}
            onClick={() => load(page - 1)}
            className="px-3 py-1.5 rounded border border-slate-800 disabled:opacity-40 hover:bg-slate-800"
          >
            Previous
          </button>
          <button
            disabled={page >= totalPages}
            onClick={() => load(page + 1)}
            className="px-3 py-1.5 rounded border border-slate-800 disabled:opacity-40 hover:bg-slate-800"
          >
            Next
          </button>
        </div>
      </div>

      {/* Item Observation History Drawer */}
      {selectedHistory && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/65">
          <div className="w-full max-w-xl bg-[#111827] border-l border-slate-800 h-full overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-100">{selectedHistory.item.title}</h3>
                <a
                  href={selectedHistory.item.canonical_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline mt-1"
                >
                  <span className="truncate max-w-sm">{selectedHistory.item.canonical_url}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
              <button onClick={() => setSelectedHistory(null)} className="p-1.5 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-300 mb-2">
                Observations ({selectedHistory.observations.length})
              </h4>
              <div className="space-y-2">
                {selectedHistory.observations.map((obs) => (
                  <div key={obs.id} className="p-3 rounded bg-[#0B0F17] border border-slate-800 text-xs space-y-1">
                    <div className="flex justify-between text-slate-400 font-mono-tabular">
                      <span>Run #{obs.run_id}</span>
                      <span>{formatTimestamp(obs.observed_at)}</span>
                    </div>
                    {obs.price_numeric !== null && (
                      <div className="text-emerald-400 font-mono-tabular">
                        Observed Price: {Number(obs.price_numeric).toFixed(2)}
                      </div>
                    )}
                    <div className="text-slate-500 font-mono-tabular truncate">Hash: {obs.content_hash}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function DatasetsView() {
  const [name, setName] = useState('omniradar-intelligence-dataset');
  const [format, setFormat] = useState<'csv' | 'json' | 'excel_xml'>('csv');
  const [moduleSlug, setModuleSlug] = useState('');
  const [deduplicate, setDeduplicate] = useState(true);
  const [selectedFields, setSelectedFields] = useState<string[]>([
    'module_slug',
    'source_name',
    'title',
    'price_numeric',
    'currency',
    'availability',
    'canonical_url',
    'last_seen_at',
  ]);
  const [history, setHistory] = useState<any[]>([]);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const ALL_FIELDS = [
    'id',
    'module_slug',
    'source_name',
    'title',
    'price_numeric',
    'currency',
    'availability',
    'author',
    'location',
    'canonical_url',
    'summary',
    'published_at',
    'first_seen_at',
    'last_seen_at',
    'observation_count',
  ];

  const loadHistory = () => {
    api.getExportHistory().then((d) => setHistory(d.exports)).catch(() => {});
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const toggleField = (f: string) => {
    setSelectedFields((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));
  };

  const handleGenerate = async () => {
    setExportStatus(null);
    const res = await api.generateExport({
      format,
      name: name.trim() || 'omniradar-dataset',
      filters: {
        moduleSlug: moduleSlug || undefined,
        fields: selectedFields,
        deduplicateByUrl: deduplicate,
      },
    });
    triggerDownload(res.blob, res.filename);
    setExportStatus(
      `Generated ${res.filename}: ${res.totalRows} exported row(s), ${res.skippedRows} skipped/deduplicated.`
    );
    loadHistory();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-100">Dataset Builder & Exports</h2>
        <p className="text-xs text-slate-400">
          Select modules, normalize fields, deduplicate URLs, and export CSV, JSON, or Excel datasets.
        </p>
      </div>

      <div className="p-5 rounded-lg bg-[#111827] border border-slate-800 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Dataset Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Module Filter</label>
            <select
              value={moduleSlug}
              onChange={(e) => setModuleSlug(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-100"
            >
              <option value="">All Collected Modules</option>
              <option value="price_tracker">Price Tracker</option>
              <option value="job_monitor">Job Monitor</option>
              <option value="news_aggregator">News & Articles</option>
              <option value="research_monitor">Research Monitor</option>
              <option value="competitor_monitor">Competitor Monitor</option>
              <option value="custom_monitor">Custom Monitor</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Export Format</label>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as any)}
              className="w-full px-3 py-2 text-xs bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-100"
            >
              <option value="csv">CSV (.csv)</option>
              <option value="json">Structured JSON (.json)</option>
              <option value="excel_xml">Excel Spreadsheet (.xls)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-2">Included Fields</label>
          <div className="flex flex-wrap gap-2">
            {ALL_FIELDS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => toggleField(f)}
                className={`px-2.5 py-1 text-xs font-mono-tabular rounded border transition-colors ${
                  selectedFields.includes(f)
                    ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-[#0B0F17] text-slate-500'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={deduplicate}
              onChange={(e) => setDeduplicate(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900"
            />
            <span>Deduplicate rows by canonical URL (reports skipped count)</span>
          </label>
          <button
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Build & Download Dataset</span>
          </button>
        </div>

        {exportStatus && (
          <div className="p-3 rounded bg-emerald-950/30 border border-emerald-500/40 text-xs text-emerald-300">
            {exportStatus}
          </div>
        )}
      </div>

      <div className="p-5 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
        <h3 className="text-sm font-semibold text-slate-100">Dataset Generation History</h3>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">No datasets exported yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 font-medium">Dataset</th>
                  <th className="py-2 font-medium">Format</th>
                  <th className="py-2 font-medium text-right">Rows</th>
                  <th className="py-2 font-medium text-right">Skipped</th>
                  <th className="py-2 font-medium text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 text-slate-200">{h.name}</td>
                    <td className="py-2 font-mono-tabular text-slate-400 uppercase">{h.format}</td>
                    <td className="py-2 text-right font-mono-tabular text-slate-200">{h.total_rows}</td>
                    <td className="py-2 text-right font-mono-tabular text-slate-400">{h.skipped_rows}</td>
                    <td className="py-2 text-right font-mono-tabular text-slate-400">
                      {formatTimestamp(h.created_at)}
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

export function ReportsView() {
  const [days, setDays] = useState(7);
  const [moduleSlug, setModuleSlug] = useState('');
  const [report, setReport] = useState<Awaited<ReturnType<typeof api.getReportSummary>> | null>(null);
  const [aiBrief, setAiBrief] = useState<{ text: string; provider: string; model: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    setAiBrief(null);
    setAiError(null);
    api.getReportSummary(days, moduleSlug).then(setReport).catch(() => {});
  }, [days, moduleSlug]);

  const downloadReportJson = () => {
    if (!report) return;
    const payload = aiBrief ? { ...report, aiExecutiveBrief: aiBrief } : report;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `omniradar-report-${days}d.json`);
  };

  const handleGenerateAiDigest = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await api.generateAiDigest({
        days,
        moduleSlug: moduleSlug || undefined,
      });
      setAiBrief({ text: res.text, provider: res.provider, model: res.model });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI Executive Brief unavailable.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Intelligence Reports & Digests</h2>
          <p className="text-xs text-slate-400">
            Deterministic collection summaries from SQLite, with optional multi-provider AI executive synthesis.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="px-3 py-1.5 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-200"
          >
            <option value={1}>Daily (24 hours)</option>
            <option value={7}>Weekly (7 days)</option>
            <option value={30}>Monthly (30 days)</option>
          </select>
          <select
            value={moduleSlug}
            onChange={(e) => setModuleSlug(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-200"
          >
            <option value="">All Modules</option>
            <option value="price_tracker">Price Tracker</option>
            <option value="job_monitor">Job Monitor</option>
            <option value="news_aggregator">News & Articles</option>
            <option value="research_monitor">Research Monitor</option>
            <option value="competitor_monitor">Competitor Monitor</option>
          </select>
          <button
            onClick={handleGenerateAiDigest}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
            <span>{aiLoading ? 'Synthesizing...' : 'Generate AI Brief'}</span>
          </button>
          <button
            onClick={downloadReportJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Report</span>
          </button>
        </div>
      </div>

      {report && (
        <div className="space-y-5">
          <div className="p-5 rounded-lg bg-[#111827] border border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>Digest Summary (Local Deterministic Engine)</span>
              <span>
                AI Engine:{' '}
                {report.aiRuntime?.configured
                  ? `${report.aiRuntime.description} (${report.aiRuntime.model})`
                  : 'Not configured (optional — configure GEMINI_API_KEY or AI_PROVIDER in .env)'}
              </span>
            </div>
            <p className="text-sm text-slate-100">{report.deterministicSummary}</p>
          </div>

          {aiError && (
            <div className="p-4 rounded-lg border border-slate-700 bg-[#111827] text-xs text-slate-300">
              {aiError}
            </div>
          )}

          {aiBrief && (
            <div className="p-5 rounded-lg bg-[#111827] border border-sky-500/40 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-sky-300">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Bot className="w-4 h-4" />
                  <span>AI Executive Intelligence Brief</span>
                </span>
                <span className="font-mono-tabular text-slate-400">
                  {aiBrief.provider} · {aiBrief.model}
                </span>
              </div>
              <div className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">{aiBrief.text}</div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-5 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
              <h3 className="text-sm font-semibold text-slate-100">Change Events Breakdown</h3>
              {report.changesByType.length === 0 ? (
                <p className="text-xs text-slate-500">No changes detected in this window.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {report.changesByType.map((c) => (
                    <div key={c.change_type} className="flex justify-between py-1 border-b border-slate-800/70">
                      <span className="capitalize text-slate-300">{c.change_type.replace(/_/g, ' ')}</span>
                      <span className="font-mono-tabular text-slate-100">{c.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
              <h3 className="text-sm font-semibold text-slate-100">Failed Runs Diagnostics</h3>
              {report.failedRuns.length === 0 ? (
                <p className="text-xs text-emerald-400">Zero failed collection runs in this period.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {report.failedRuns.map((f) => (
                    <div key={f.id} className="p-2.5 rounded bg-[#0B0F17] border border-slate-800">
                      <div className="font-medium text-rose-300">{f.source_name}</div>
                      <div className="text-slate-400 mt-0.5">{f.error_message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function NotificationsView({ onDataChanged }: { onDataChanged: () => void }) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: number) => {
    await api.markNotificationRead(id);
    await load();
    onDataChanged();
  };

  const markAll = async () => {
    await api.markAllNotificationsRead();
    await load();
    onDataChanged();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Notification Center</h2>
          <p className="text-xs text-slate-400">
            In-app alerts and delivery attempt logs across Telegram, Discord, ntfy.sh, Slack, and Email.
          </p>
        </div>
        <button
          onClick={markAll}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800"
        >
          <Check className="w-3.5 h-3.5" />
          <span>Mark All Read</span>
        </button>
      </div>

      {loading ? (
        <div className="h-44 rounded-lg bg-[#111827] border border-slate-800 animate-pulse" />
      ) : notifications.length === 0 ? (
        <div className="p-10 rounded-lg bg-[#111827] border border-slate-800 text-center space-y-2">
          <Bell className="w-6 h-6 text-slate-500 mx-auto" />
          <p className="text-sm font-medium text-slate-200">No notifications yet</p>
          <p className="text-xs text-slate-400">
            Alerts appear here automatically when monitored tasks discover new items or price/content changes.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 rounded-lg border ${
                n.is_read ? 'bg-[#111827]/70 border-slate-800/80' : 'bg-[#111827] border-sky-500/40'
              } space-y-2`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-100">{n.title}</div>
                  <p className="text-xs text-slate-300 mt-0.5">{n.message}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono-tabular text-slate-500">
                    {formatTimestamp(n.created_at)}
                  </span>
                  {!n.is_read && (
                    <button
                      onClick={() => markRead(n.id)}
                      className="px-2.5 py-1 text-xs rounded border border-slate-700 text-slate-200 hover:bg-slate-800"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
              {n.deliveries.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-1 text-xs text-slate-500">
                  {n.deliveries.map((d) => (
                    <span key={d.id}>
                      {d.provider}: <span className="text-slate-300">{d.status.replace(/_/g, ' ')}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function IntegrationsView() {
  const [integrations, setIntegrations] = useState<IntegrationStatus[]>([]);
  const [ntfyUrl, setNtfyUrl] = useState('');
  const [testResult, setTestResult] = useState<Record<string, { status: string; detail: string }>>({});
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const res = await api.getIntegrations();
    setIntegrations(res.integrations);
    setNtfyUrl(res.preferences.ntfy_topic_url || '');
  };

  useEffect(() => {
    load();
  }, []);

  const handleSaveNtfy = async () => {
    setSaving(true);
    try {
      await api.saveNotificationSettings({ ntfy_topic_url: ntfyUrl.trim() });
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (id: string) => {
    const res = await api.testIntegration(id);
    setTestResult((prev) => ({ ...prev, [id]: { status: res.status, detail: res.detail } }));
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-100">Integrations & Alert Channels</h2>
        <p className="text-xs text-slate-400">
          Every external integration is optional. Unconfigured providers honestly report their setup requirements and never fake delivery.
        </p>
      </div>

      {/* Zero-cost ntfy.sh quick config */}
      <div className="p-5 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
        <h3 className="text-sm font-semibold text-slate-100">Free Push Alerts via ntfy.sh</h3>
        <p className="text-xs text-slate-400">
          Enter any public ntfy topic URL (for example <span className="font-mono-tabular">https://ntfy.sh/omniradar-your-topic</span>) to receive phone and desktop notifications without creating an account.
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={ntfyUrl}
            onChange={(e) => setNtfyUrl(e.target.value)}
            placeholder="https://ntfy.sh/your-private-topic-name"
            className="flex-1 px-3 py-2 text-xs font-mono-tabular bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-100"
          />
          <button
            onClick={handleSaveNtfy}
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 whitespace-nowrap"
          >
            {saving ? 'Saving...' : 'Save ntfy Topic'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {integrations.map((intg) => (
          <div key={intg.id} className="p-4 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-100">{intg.name}</h4>
                <p className="text-xs text-slate-400 mt-0.5">{intg.description}</p>
              </div>
              <StatusLabel status={intg.status} />
            </div>

            <div className="text-xs text-slate-300">{intg.details}</div>

            {intg.requiredEnvVars.length > 0 && (
              <div className="text-xs text-slate-500 font-mono-tabular">
                Env: {intg.requiredEnvVars.join(', ')}
              </div>
            )}

            {intg.category === 'notification' && (
              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <button
                  onClick={() => handleTest(intg.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-slate-700 text-slate-200 hover:bg-slate-800"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Test Delivery</span>
                </button>
                {testResult[intg.id] && (
                  <span className="text-xs text-slate-300 truncate max-w-[240px]" title={testResult[intg.id].detail}>
                    {testResult[intg.id].status}: {testResult[intg.id].detail}
                  </span>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsView({ onDataChanged }: { onDataChanged: () => void }) {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof api.getSettings>> | null>(null);
  const [restoreMsg, setRestoreMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => {
    api.getSettings().then(setSettings).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const handleBackupDownload = async () => {
    const { blob, filename } = await api.downloadBackup();
    triggerDownload(blob, filename);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await api.restoreBackup(file);
      setRestoreMsg({ ok: true, text: res.message });
      load();
      onDataChanged();
    } catch (err) {
      setRestoreMsg({ ok: false, text: err instanceof Error ? err.message : 'Restore failed.' });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-100">Settings, Backups & Security</h2>
        <p className="text-xs text-slate-400">
          Local-first database management, runtime policies, and security audit log.
        </p>
      </div>

      {settings && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Database className="w-4 h-4 text-sky-400" />
              <span>SQLite Persistence & Backup</span>
            </div>
            <div className="text-xs text-slate-400 space-y-1">
              <div>
                Database Path: <span className="font-mono-tabular text-slate-200">{settings.dbPath}</span>
              </div>
              <div>
                Auth Mode:{' '}
                <span className="font-mono-tabular text-amber-300">
                  {settings.authMode} (local single-user; not multi-tenant production auth)
                </span>
              </div>
              <div>
                Minimum Interval: <span className="font-mono-tabular">{settings.minIntervalMinutes}m</span> · Max
                Concurrent Fetches: <span className="font-mono-tabular">{settings.maxConcurrentFetches}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={handleBackupDownload}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download SQLite Backup (.db)</span>
              </button>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Restore Backup (.db)</span>
                <input type="file" accept=".db,.sqlite" onChange={handleRestoreFile} className="hidden" />
              </label>
            </div>
            <p className="text-xs text-slate-500">
              Store downloaded backups outside the project folder. Restoration validates the SQLite header and schema before replacing data.
            </p>
            {restoreMsg && (
              <div
                className={`p-3 rounded text-xs border ${
                  restoreMsg.ok
                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                    : 'border-rose-500/40 bg-rose-950/30 text-rose-300'
                }`}
              >
                {restoreMsg.text}
              </div>
            )}
          </div>

          <div className="p-5 rounded-lg bg-[#111827] border border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Shield className="w-4 h-4 text-sky-400" />
              <span>Security & SSRF Protection Log</span>
            </div>
            <p className="text-xs text-slate-400">
              Requests to localhost, private IPv4/IPv6 ranges, cloud metadata endpoints, and disallowed robots.txt paths are blocked automatically.
            </p>
            {settings.securityLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No blocked requests recorded.</p>
            ) : (
              <div className="max-h-52 overflow-y-auto space-y-2">
                {settings.securityLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded bg-[#0B0F17] border border-slate-800 text-xs">
                    <div className="flex justify-between text-rose-300 font-mono-tabular">
                      <span>{log.event_type}</span>
                      <span className="text-slate-500">{formatTimestamp(log.created_at)}</span>
                    </div>
                    <div className="text-slate-400 truncate mt-0.5">{log.target_url}</div>
                    <div className="text-slate-500 mt-0.5">{log.detail}</div>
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
