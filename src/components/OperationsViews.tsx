import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Bookmark,
  BookOpen,
  Bot,
  Check,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Search,
  Send,
  Shield,
  Upload,
  X,
} from 'lucide-react';
import { api, toFriendlyErrorMessage } from '../api/client';
import { CATEGORIES, CATEGORY_LABELS } from '../constants/categories';
import type { CollectedItem, IntegrationStatus, NotificationItem } from '../types/omniradar';
import { EasySummaryModal, extractItemMedia, ResilientImage, SafeVideoPlayer } from './MediaViewers';
import { formatTimestamp, StatusLabel } from './StatusText';

const FIELD_LABELS: Record<string, string> = {
  id: 'Item Number',
  module_slug: 'Category',
  source_name: 'Website',
  title: 'Title',
  price_numeric: 'Price',
  currency: 'Currency',
  availability: 'Availability',
  author: 'Written By',
  location: 'Location',
  canonical_url: 'Website Link',
  summary: 'Short Summary',
  full_content: 'Full Story & Details',
  media_images: 'Pictures',
  media_videos: 'Videos',
  published_at: 'Published Date',
  first_seen_at: 'First Found',
  last_seen_at: 'Last Checked',
  observation_count: 'Times Checked',
};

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
  const initialItems = api.peekItems({ page: 1, page_size: 20, sort: 'last_seen_desc' });
  const [items, setItems] = useState<CollectedItem[]>(() => initialItems?.items || []);
  const [page, setPage] = useState(() => initialItems?.pagination.page || 1);
  const [totalPages, setTotalPages] = useState(() => initialItems?.pagination.totalPages || 1);
  const [total, setTotal] = useState(() => initialItems?.pagination.total || 0);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [sort, setSort] = useState('last_seen_desc');
  const [savedOnly, setSavedOnly] = useState(false);
  const [loading, setLoading] = useState(() => !initialItems);
  const [refreshing, setRefreshing] = useState(false);
  const [easySummaryOpen, setEasySummaryOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<Awaited<
    ReturnType<typeof api.getItemHistory>
  > | null>(null);

  const load = async (targetPage = page, forceFresh = false) => {
    if (items.length > 0) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getItems(
        {
          page: targetPage,
          page_size: 20,
          search: search.trim() || undefined,
          module: moduleFilter || undefined,
          sort,
          saved: savedOnly || undefined,
        },
        forceFresh
      );
      setItems(res.items);
      setPage(res.pagination.page);
      setTotalPages(res.pagination.totalPages);
      setTotal(res.pagination.total);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load saved items right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(1, refreshTrigger > 0);
  }, [moduleFilter, sort, savedOnly, refreshTrigger]);

  const handleBulkExport = async (format: 'readable_html' | 'txt' | 'csv') => {
    setError(null);
    try {
      const res = await api.generateExport({
        format,
        name: `what-omniradar-found-${moduleFilter || 'all'}`,
        filters: { moduleSlug: moduleFilter || undefined, search: search.trim() || undefined, savedOnly },
      });
      triggerDownload(res.blob, res.filename);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not download your saved items right now.'));
    }
  };

  const inspectItem = async (id: number) => {
    setError(null);
    try {
      const details = await api.getItemHistory(id);
      setSelectedHistory(details);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load timeline right now.'));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">All Saved Items</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {total} saved {total === 1 ? 'item' : 'items'} stored privately on your computer
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void load(page, true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => setEasySummaryOpen(true)}
            disabled={items.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Easy Read Summary</span>
          </button>
          <button
            onClick={() => void handleBulkExport('readable_html')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Easy-Read Page</span>
          </button>
          <button
            onClick={() => void handleBulkExport('txt')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Plain Text</span>
          </button>
          <button
            onClick={() => void handleBulkExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Spreadsheet</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/20 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load(page, true)}
            className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/40 font-semibold whitespace-nowrap shrink-0"
          >
            Try Again
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load(1)}
            placeholder="Search saved titles, descriptions, or authors..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-200"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((cat) => (
            <option key={cat.slug} value={cat.slug}>
              {cat.label}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-2 text-xs bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-200"
        >
          <option value="last_seen_desc">Recently Checked</option>
          <option value="first_seen_desc">Newest Found</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="title_asc">Title A–Z</option>
        </select>
        <button
          onClick={() => setSavedOnly((s) => !s)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors ${
            savedOnly
              ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] text-slate-600 dark:text-slate-400'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>Bookmarked</span>
        </button>
        <button
          onClick={() => load(1)}
          className="px-3.5 py-2 text-xs font-medium rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
        >
          Search
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 shadow-xs">
        {loading && items.length === 0 ? (
          <div className="h-52 animate-pulse" />
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No saved items match your search yet.
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50">
              <tr>
                <th className="px-4 py-3 font-medium">Item & Website</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium text-right">Price</th>
                <th className="px-4 py-3 font-medium text-right">Checked</th>
                <th className="px-4 py-3 font-medium">Last Seen</th>
                <th className="px-4 py-3 font-medium text-right">Timeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                  <td className="px-4 py-3 max-w-md">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{item.title}</div>
                    <div className="text-slate-500 dark:text-slate-400 truncate">{item.source_name}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {CATEGORY_LABELS[item.module_slug] || item.module_slug.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    {item.price_numeric !== null ? `${item.currency || 'USD'} ${item.price_numeric.toFixed(2)}` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                    {item.observation_count}x
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formatTimestamp(item.last_seen_at)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => inspectItem(item.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-500"
                    >
                      Timeline
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span className="font-mono-tabular">
          Page {page} of {totalPages}
        </span>
        <div className="flex gap-2">
          <button
            disabled={page <= 1}
            onClick={() => load(page - 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Previous
          </button>
          <button
            disabled={page >= totalPages}
            onClick={() => load(page + 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Next
          </button>
        </div>
      </div>

      {/* Item History Drawer */}
      <AnimatePresence>
        {selectedHistory && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 dark:bg-black/65 backdrop-blur-[1px]"
          >
            <motion.div
              initial={{ x: 24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 24, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-xl bg-white dark:bg-[#111927] border-l border-slate-200 dark:border-slate-800 h-full overflow-y-auto p-6 space-y-5 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {selectedHistory.item.title}
                  </h3>
                  <a
                    href={selectedHistory.item.canonical_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 hover:underline mt-1"
                  >
                    <span className="truncate max-w-sm">{selectedHistory.item.canonical_url}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
                <button
                  onClick={() => setSelectedHistory(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {(() => {
                const media = extractItemMedia(selectedHistory.item);
                return (
                  <div className="space-y-4">
                    {media.fullContent && (
                      <div className="space-y-1.5">
                        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Extracted Content</h4>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {media.fullContent}
                        </p>
                      </div>
                    )}
                    {media.images.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Scraped Images ({media.images.length})
                        </h4>
                        <div className="grid grid-cols-2 gap-2.5">
                          {media.images.map((imgUrl, idx) => (
                            <a
                              key={idx}
                              href={imgUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="block aspect-video rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900"
                            >
                              <ResilientImage
                                src={imgUrl}
                                alt={`${selectedHistory.item.title} image ${idx + 1}`}
                                className="w-full h-full object-cover"
                                fallbackClassName="w-full h-full"
                              />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                    {media.videos.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Videos ({media.videos.length})
                        </h4>
                        <div className="space-y-3">
                          {media.videos.map((v, idx) => (
                            <SafeVideoPlayer
                              key={idx}
                              video={{
                                ...v,
                                itemTitle: selectedHistory.item.title,
                                itemUrl: selectedHistory.item.canonical_url,
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {media.audio.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Audio ({media.audio.length})
                        </h4>
                        {media.audio.map((aUrl, idx) => (
                          <audio key={idx} controls preload="none" src={aUrl} className="w-full h-9" />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Check Timeline ({selectedHistory.observations.length})
                </h4>
                <div className="space-y-2">
                  {selectedHistory.observations.map((obs) => (
                    <div
                      key={obs.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                    >
                      <div className="flex justify-between text-slate-500 dark:text-slate-400 font-mono-tabular">
                        <span>Check #{obs.run_id}</span>
                        <span>{formatTimestamp(obs.observed_at)}</span>
                      </div>
                      {obs.price_numeric !== null && (
                        <div className="text-emerald-700 dark:text-emerald-400 font-mono-tabular font-semibold">
                          Recorded Price: {Number(obs.price_numeric).toFixed(2)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <EasySummaryModal
        isOpen={easySummaryOpen}
        title="Saved Items — Easy Summary"
        items={items}
        onClose={() => setEasySummaryOpen(false)}
        onDownloadEasyFile={() => void handleBulkExport('readable_html')}
      />
    </div>
  );
}

export function DatasetsView({ refreshTrigger = 0 }: { refreshTrigger?: number }) {
  const [name, setName] = useState('what-omniradar-found');
  const [format, setFormat] = useState<'readable_html' | 'txt' | 'csv' | 'json' | 'excel_xml'>('readable_html');
  const [moduleSlug, setModuleSlug] = useState('');
  const [deduplicate, setDeduplicate] = useState(true);
  const [selectedFields, setSelectedFields] = useState<string[]>([
    'source_name',
    'module_slug',
    'title',
    'price_numeric',
    'availability',
    'summary',
    'canonical_url',
    'last_seen_at',
  ]);
  const [history, setHistory] = useState<any[]>(() => api.peekExportHistory()?.exports || []);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ALL_FIELDS = [
    'source_name',
    'module_slug',
    'title',
    'price_numeric',
    'currency',
    'availability',
    'author',
    'location',
    'summary',
    'full_content',
    'media_images',
    'media_videos',
    'canonical_url',
    'published_at',
    'first_seen_at',
    'last_seen_at',
    'observation_count',
  ];

  const loadHistory = async (forceFresh = false) => {
    setRefreshing(true);
    setError(null);
    try {
      const d = await api.getExportHistory(forceFresh);
      setHistory(d.exports);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load download history right now.'));
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadHistory(refreshTrigger > 0);
  }, [refreshTrigger]);

  const toggleField = (f: string) => {
    setSelectedFields((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));
  };

  const handleGenerate = async () => {
    setExportStatus(null);
    setError(null);
    setExporting(true);
    try {
      const res = await api.generateExport({
        format,
        name: name.trim() || 'what-omniradar-found',
        filters: {
          moduleSlug: moduleSlug || undefined,
          fields: selectedFields,
          deduplicateByUrl: deduplicate,
        },
      });
      triggerDownload(res.blob, res.filename);
      setExportStatus(
        `Saved ${res.filename}! ${res.totalRows} ${res.totalRows === 1 ? 'item' : 'items'} ready to open${
          res.skippedRows > 0 ? ` (${res.skippedRows} repeats removed)` : ''
        }.`
      );
      await loadHistory();
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not create your download file right now.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Save Easy-to-Read Files</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Download everything you watched as a simple storybook-style page, plain note, or spreadsheet with clear everyday labels.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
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
            onClick={() => void loadHistory(true)}
            className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/40 font-semibold whitespace-nowrap shrink-0"
          >
            Try Again
          </button>
        </div>
      )}

      <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-5 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">File Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">What to Save</label>
            <select
              value={moduleSlug}
              onChange={(e) => setModuleSlug(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
            >
              <option value="">Everything Saved</option>
              {CATEGORIES.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              How Should It Open?
            </label>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as any)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
            >
              <option value="readable_html">Easy-to-Read Page (.html — best for reading & printing)</option>
              <option value="txt">Simple Text Note (.txt — opens in Notepad)</option>
              <option value="csv">Spreadsheet Table (.csv — for Excel & Google Sheets)</option>
              <option value="excel_xml">Excel Workbook (.xls)</option>
              <option value="json">Structured File (.json)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Details to Include (for spreadsheets)
          </label>
          <div className="flex flex-wrap gap-2">
            {ALL_FIELDS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => toggleField(f)}
                className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                  selectedFields.includes(f)
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-medium'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111B] text-slate-500 dark:text-slate-400'
                }`}
              >
                {FIELD_LABELS[f] || f}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={deduplicate}
              onChange={(e) => setDeduplicate(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600"
            />
            <span>Remove repeated links automatically</span>
          </label>
          <button
            onClick={() => void handleGenerate()}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-60 whitespace-nowrap"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
            <span>{exporting ? 'Creating File...' : 'Download File'}</span>
          </button>
        </div>

        {exportStatus && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/40 text-xs text-emerald-700 dark:text-emerald-300">
            {exportStatus}
          </div>
        )}
      </div>

      <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Previous Downloads</h3>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No files downloaded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 font-medium">File Name</th>
                  <th className="py-2 font-medium">File Type</th>
                  <th className="py-2 font-medium text-right">Items</th>
                  <th className="py-2 font-medium text-right">Repeats Removed</th>
                  <th className="py-2 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 text-slate-800 dark:text-slate-200 font-medium">{h.name}</td>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400">
                      {h.format === 'readable_html'
                        ? 'Easy-Read Page'
                        : h.format === 'txt'
                          ? 'Plain Text'
                          : h.format === 'excel_xml'
                            ? 'Excel'
                            : String(h.format || '').toUpperCase()}
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular text-slate-800 dark:text-slate-200">
                      {h.total_rows}
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular text-slate-500 dark:text-slate-400">
                      {h.skipped_rows}
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular text-slate-500 dark:text-slate-400">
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

export function ReportsView({ refreshTrigger = 0 }: { refreshTrigger?: number }) {
  const [days, setDays] = useState(7);
  const [moduleSlug, setModuleSlug] = useState('');
  const [report, setReport] = useState<Awaited<ReturnType<typeof api.getReportSummary>> | null>(() =>
    api.peekReportSummary(7, '')
  );
  const [loading, setLoading] = useState(() => !api.peekReportSummary(7, ''));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiBrief, setAiBrief] = useState<{ text: string; provider: string; model: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const load = async (forceFresh = false) => {
    const cached = !forceFresh ? api.peekReportSummary(days, moduleSlug) : null;
    if (cached) setReport(cached);
    if (cached || report) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getReportSummary(days, moduleSlug, forceFresh);
      setReport(res);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load activity summary right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setAiBrief(null);
    setAiError(null);
    void load(refreshTrigger > 0);
  }, [days, moduleSlug, refreshTrigger]);

  const escapeSimpleHtml = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const downloadReadableSummary = (kind: 'html' | 'txt') => {
    if (!report) return;
    const periodLabel = days === 1 ? 'Last 24 Hours' : `Last ${days} Days`;
    const categoryLabel = moduleSlug
      ? CATEGORY_LABELS[moduleSlug] || moduleSlug.replace(/_/g, ' ')
      : 'All Categories';
    const when = formatTimestamp(report.generatedAt);

    if (kind === 'txt') {
      const lines: string[] = [
        '============================================================',
        `OMNIRADAR ACTIVITY STORY (${periodLabel})`,
        `Category: ${categoryLabel}`,
        `Written on: ${when}`,
        '============================================================',
        '',
        report.deterministicSummary,
        '',
      ];
      if (aiBrief) {
        lines.push('AI SUMMARY:', aiBrief.text, '');
      }
      lines.push('WHAT CHANGED:');
      if (report.changesByType.length === 0) {
        lines.push('  Nothing changed during this time.');
      } else {
        for (const c of report.changesByType) {
          lines.push(`  - ${String(c.change_type).replace(/_/g, ' ')}: ${c.count} times`);
        }
      }
      lines.push('');
      lines.push('WEBSITES WITH PROBLEMS:');
      if (report.failedRuns.length === 0) {
        lines.push('  None! Every watched website worked smoothly.');
      } else {
        for (const f of report.failedRuns) {
          lines.push(`  - ${f.source_name}: ${f.error_message || 'Could not reach site'}`);
        }
      }
      const blob = new Blob([lines.join('\r\n')], { type: 'text/plain; charset=utf-8' });
      triggerDownload(blob, `omniradar-story-${days}d.txt`);
      return;
    }

    const changesListHtml =
      report.changesByType.length === 0
        ? `<p style="color:#475569">Nothing changed during this time.</p>`
        : `<ul>${report.changesByType
            .map(
              (c) =>
                `<li><strong>${escapeSimpleHtml(String(c.change_type).replace(/_/g, ' '))}</strong>: happened ${c.count} ${c.count === 1 ? 'time' : 'times'}</li>`
            )
            .join('')}</ul>`;

    const issuesHtml =
      report.failedRuns.length === 0
        ? `<p style="color:#047857;font-weight:600">Everything ran smoothly — no problems at all!</p>`
        : `<ul>${report.failedRuns
            .map(
              (f) =>
                `<li><strong>${escapeSimpleHtml(f.source_name || 'Website')}</strong>: ${escapeSimpleHtml(f.error_message || 'Could not reach site')}</li>`
            )
            .join('')}</ul>`;

    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>OMNIRADAR Summary (${escapeSimpleHtml(periodLabel)})</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #f6f8fb; color: #0f172a; padding: 28px 18px; line-height: 1.65; }
  .wrap { max-width: 780px; margin: 0 auto; }
  .box { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 22px 26px; margin-bottom: 16px; }
  h1 { margin: 0 0 6px; font-size: 25px; }
  h2 { margin: 0 0 10px; font-size: 18px; color: #0369a1; }
  p, li { font-size: 15px; color: #334155; }
  .btn { background: #0284c7; color: #fff; border: 0; border-radius: 10px; padding: 9px 16px; font-size: 14px; font-weight: 600; cursor: pointer; }
  @media print { body { background: #fff; padding: 0; } .btn { display: none; } }
</style></head>
<body><div class="wrap">
  <div class="box" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
    <div><h1>Your OMNIRADAR Story</h1><p style="margin:0;color:#64748b">${escapeSimpleHtml(periodLabel)} · ${escapeSimpleHtml(categoryLabel)} · Saved ${escapeSimpleHtml(when)}</p></div>
    <button class="btn" onclick="window.print()">Print or Save PDF</button>
  </div>
  <div class="box"><h2>The Big Picture</h2><p>${escapeSimpleHtml(report.deterministicSummary)}</p></div>
  ${aiBrief ? `<div class="box"><h2>AI Helper Explanation</h2><p style="white-space:pre-wrap">${escapeSimpleHtml(aiBrief.text)}</p></div>` : ''}
  <div class="box"><h2>What Changed</h2>${changesListHtml}</div>
  <div class="box"><h2>Websites With Problems</h2>${issuesHtml}</div>
</div></body></html>`;
    const blob = new Blob([html], { type: 'text/html; charset=utf-8' });
    triggerDownload(blob, `omniradar-story-${days}d.html`);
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
      setAiError(toFriendlyErrorMessage(err, 'AI summary is unavailable right now.'));
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Activity Summaries</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Clear overview of everything discovered and updated, plus an optional one-click AI briefing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="px-3 py-1.5 text-xs bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-200"
          >
            <option value={1}>Last 24 hours</option>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
          </select>
          <select
            value={moduleSlug}
            onChange={(e) => setModuleSlug(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-200"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            onClick={() => void handleGenerateAiDigest()}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
            <span>{aiLoading ? 'Writing...' : 'Create AI Summary'}</span>
          </button>
          <button
            onClick={() => downloadReadableSummary('html')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save Easy-Read</span>
          </button>
          <button
            onClick={() => downloadReadableSummary('txt')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save Text</span>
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

      {loading && !report ? (
        <div className="h-44 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : report && (
        <div className="space-y-5">
          <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-2 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Automatic Summary</span>
              <span>
                AI Assistant:{' '}
                {report.aiRuntime?.configured
                  ? `Connected (${report.aiRuntime.model})`
                  : 'Optional (works fine without AI)'}
              </span>
            </div>
            <p className="text-sm text-slate-900 dark:text-slate-100">{report.deterministicSummary}</p>
          </div>

          {aiError && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111927] text-xs text-slate-600 dark:text-slate-300">
              {aiError}
            </div>
          )}

          {aiBrief && (
            <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-sky-200 dark:border-sky-500/40 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-sky-700 dark:text-sky-300">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Bot className="w-4 h-4" />
                  <span>AI Written Summary</span>
                </span>
                <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                  {aiBrief.provider} · {aiBrief.model}
                </span>
              </div>
              <div className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {aiBrief.text}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">What Changed</h3>
              {report.changesByType.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No changes found in this time range.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {report.changesByType.map((c) => (
                    <div
                      key={c.change_type}
                      className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/70"
                    >
                      <span className="capitalize text-slate-700 dark:text-slate-300">
                        {c.change_type.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                        {c.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sites With Issues</h3>
              {report.failedRuns.length === 0 ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  All checks ran cleanly in this period.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {report.failedRuns.map((f) => (
                    <div
                      key={f.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800"
                    >
                      <div className="font-semibold text-rose-700 dark:text-rose-300">{f.source_name}</div>
                      <div className="text-slate-600 dark:text-slate-400 mt-0.5">{f.error_message}</div>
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

export function NotificationsView({
  refreshTrigger = 0,
  onDataChanged,
}: {
  refreshTrigger?: number;
  onDataChanged: () => void;
}) {
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    () => api.peekNotifications()?.notifications || []
  );
  const [loading, setLoading] = useState(() => !api.peekNotifications());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (forceFresh = false) => {
    if (notifications.length > 0) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getNotifications(forceFresh);
      setNotifications(res.notifications);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load your alerts right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(refreshTrigger > 0);
  }, [refreshTrigger]);

  const markRead = async (id: number) => {
    setError(null);
    try {
      await api.markNotificationRead(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not mark alert as read right now.'));
    }
  };

  const markAll = async () => {
    setError(null);
    try {
      await api.markAllNotificationsRead();
      await load();
      onDataChanged();
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not update alerts right now.'));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Alert Inbox</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Important price drops, new openings, and updates sent right to your inbox and connected apps.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            onClick={() => void markAll()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Mark All Read</span>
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

      {loading && notifications.length === 0 ? (
        <div className="h-44 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : notifications.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 text-center space-y-2">
          <Bell className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">No alerts yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Alerts appear here automatically whenever a website matches your alert conditions.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 rounded-xl border transition-colors ${
                n.is_read
                  ? 'bg-white/80 dark:bg-[#111927]/70 border-slate-200/80 dark:border-slate-800/80'
                  : 'bg-white dark:bg-[#111927] border-sky-300 dark:border-sky-500/40 shadow-xs'
              } space-y-2`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{n.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono-tabular text-slate-400 dark:text-slate-500">
                    {formatTimestamp(n.created_at)}
                  </span>
                  {!n.is_read && (
                    <button
                      onClick={() => void markRead(n.id)}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
              {n.deliveries.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-1 text-xs text-slate-500 dark:text-slate-400">
                  {n.deliveries.map((d) => (
                    <span key={d.id}>
                      {d.provider}:{' '}
                      <span className="text-slate-700 dark:text-slate-300">{d.status.replace(/_/g, ' ')}</span>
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

export function IntegrationsView({ refreshTrigger = 0 }: { refreshTrigger?: number }) {
  const initialIntg = api.peekIntegrations();
  const [integrations, setIntegrations] = useState<IntegrationStatus[]>(() => initialIntg?.integrations || []);
  const [ntfyUrl, setNtfyUrl] = useState(() => initialIntg?.preferences.ntfy_topic_url || '');
  const [testResult, setTestResult] = useState<Record<string, { status: string; detail: string }>>({});
  const [loading, setLoading] = useState(() => !initialIntg);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const load = async (forceFresh = false) => {
    if (integrations.length > 0) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getIntegrations(forceFresh);
      setIntegrations(res.integrations);
      setNtfyUrl(res.preferences.ntfy_topic_url || '');
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load connection settings right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(refreshTrigger > 0);
  }, [refreshTrigger]);

  const handleSaveNtfy = async () => {
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      await api.saveNotificationSettings({ ntfy_topic_url: ntfyUrl.trim() });
      await load();
      setSavedNotice('Alert link saved.');
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not save your alert link right now.'));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (id: string) => {
    setError(null);
    try {
      const res = await api.testIntegration(id);
      setTestResult((prev) => ({ ...prev, [id]: { status: res.status, detail: res.detail } }));
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not send test alert right now.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Connect Messaging & Apps</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Everything works locally without external accounts. Optionally connect phone push alerts, chat apps, or AI assistants below.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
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

      {/* Zero-cost ntfy.sh quick config */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3 shadow-xs">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Free Phone & Desktop Alerts (ntfy.sh)
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Pick any secret topic name (for example{' '}
          <span className="font-mono-tabular text-slate-800 dark:text-slate-200">
            https://ntfy.sh/omniradar-my-alerts
          </span>
          ) to receive instant notifications on your phone without signing up or paying anything.
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={ntfyUrl}
            onChange={(e) => setNtfyUrl(e.target.value)}
            placeholder="https://ntfy.sh/your-private-topic-name"
            className="flex-1 px-3.5 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
          />
          <button
            onClick={() => void handleSaveNtfy()}
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 whitespace-nowrap"
          >
            {saving ? 'Saving...' : 'Save Alert Link'}
          </button>
        </div>
        {savedNotice && <div className="text-xs text-emerald-700 dark:text-emerald-400">{savedNotice}</div>}
      </div>

      {loading && integrations.length === 0 ? (
        <div className="h-48 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {integrations.map((intg) => (
            <div
              key={intg.id}
              className="p-4 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{intg.name}</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{intg.description}</p>
                </div>
                <StatusLabel status={intg.status} />
              </div>

              <div className="text-xs text-slate-700 dark:text-slate-300">{intg.details}</div>

              {intg.requiredEnvVars.length > 0 && (
                <div className="text-xs text-slate-400 dark:text-slate-500 font-mono-tabular">
                  Setup key (.env): {intg.requiredEnvVars.join(', ')}
                </div>
              )}

              {intg.category === 'notification' && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => void handleTest(intg.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Test Alert</span>
                  </button>
                  {testResult[intg.id] && (
                    <span
                      className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[240px]"
                      title={testResult[intg.id].detail}
                    >
                      {testResult[intg.id].status}: {testResult[intg.id].detail}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SettingsView({
  refreshTrigger = 0,
  onDataChanged,
}: {
  refreshTrigger?: number;
  onDataChanged: () => void;
}) {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof api.getSettings>> | null>(() =>
    api.peekSettings()
  );
  const [loading, setLoading] = useState(() => !api.peekSettings());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoreMsg, setRestoreMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async (forceFresh = false) => {
    if (settings) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getSettings(forceFresh);
      setSettings(res);
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not load backup and safety settings right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(refreshTrigger > 0);
  }, [refreshTrigger]);

  const handleBackupDownload = async () => {
    setError(null);
    try {
      const { blob, filename } = await api.downloadBackup();
      triggerDownload(blob, filename);
    } catch (err) {
      setRestoreMsg({ ok: false, text: toFriendlyErrorMessage(err, 'Could not download backup right now.') });
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await api.restoreBackup(file);
      setRestoreMsg({ ok: true, text: res.message });
      await load();
      onDataChanged();
    } catch (err) {
      setRestoreMsg({ ok: false, text: toFriendlyErrorMessage(err, 'Restore failed.') });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Backups & Safety</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Your saved websites, prices, and alerts stay privately on your computer. Back up or restore them anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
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

      {loading && !settings ? (
        <div className="h-44 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : settings && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Database className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Local Storage & Backups</span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
              <div>
                Saved on this device at:{' '}
                <span className="font-mono-tabular text-slate-800 dark:text-slate-200">{settings.dbPath}</span>
              </div>
              <div>
                Mode: <span className="font-medium text-emerald-700 dark:text-emerald-400">Private local desktop mode</span>
              </div>
              <div>
                Fastest check allowed:{' '}
                <span className="font-mono-tabular">Every {settings.minIntervalMinutes} minutes</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={handleBackupDownload}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Backup File</span>
              </button>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Restore From Backup</span>
                <input type="file" accept=".db,.sqlite" onChange={handleRestoreFile} className="hidden" />
              </label>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Save your backup file in a safe folder like Documents or OneDrive. Only valid OMNIRADAR backup files are accepted on restore.
            </p>
            {restoreMsg && (
              <div
                className={`p-3 rounded-xl text-xs border ${
                  restoreMsg.ok
                    ? 'border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                }`}
              >
                {restoreMsg.text}
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 space-y-3 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Shield className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Safety Guardrails</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              OMNIRADAR automatically blocks unsafe or private local network links and respects website rules before fetching pages.
            </p>
            {settings.securityLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No blocked links recorded.</p>
            ) : (
              <div className="max-h-52 overflow-y-auto space-y-2">
                {settings.securityLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="flex justify-between text-rose-700 dark:text-rose-300 font-mono-tabular">
                      <span>{log.event_type}</span>
                      <span className="text-slate-400 dark:text-slate-500">{formatTimestamp(log.created_at)}</span>
                    </div>
                    <div className="text-slate-700 dark:text-slate-300 truncate mt-0.5">{log.target_url}</div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5">{log.detail}</div>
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
