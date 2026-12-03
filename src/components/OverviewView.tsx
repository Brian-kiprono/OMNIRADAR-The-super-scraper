import { useEffect, useMemo, useRef, useState } from 'react';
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
  ArrowDown,
  ArrowRight,
  Bookmark,
  BookOpen,
  Bot,
  Check,
  Download,
  ExternalLink,
  Eye,
  Film,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Music,
  Newspaper,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { api, toFriendlyErrorMessage } from '../api/client';
import { CATEGORY_LABELS, SOURCE_TYPE_OPTIONS } from '../constants/categories';
import type {
  AiRuntimeInfo,
  CollectedItem,
  NavSection,
  SourceRecord,
  SourceSpotlightResponse,
  StarterTemplate,
} from '../types/omniradar';
import {
  EasySummaryModal,
  extractItemMedia,
  ImageLightbox,
  isSafeHttpUrl,
  ItemDetailModal,
  ResilientImage,
  SafeVideoPlayer,
} from './MediaViewers';
import { formatTimestamp, StatusLabel } from './StatusText';
import { WebsiteDirectory } from './WebsiteDirectory';

interface OverviewViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenWizard: (template?: StarterTemplate, prefillUrl?: string) => void;
  onEditSource?: (source: SourceRecord) => void;
  onDataChanged?: () => void;
  refreshTrigger: number;
  isDark?: boolean;
}

type SpotlightTab = 'items' | 'images' | 'videos' | 'changes' | 'runs';

const PRIORITY_STORAGE_KEY = 'omniradar-priority-source';

function readerLabel(sourceType: string): string {
  const match = SOURCE_TYPE_OPTIONS.find((o) => o.value === sourceType);
  return match ? match.label : sourceType.toUpperCase();
}

function domainFromUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function OverviewView({
  onNavigate,
  onOpenWizard,
  onEditSource,
  onDataChanged,
  refreshTrigger,
  isDark = false,
}: OverviewViewProps) {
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

  // First-priority website spotlight state
  const [prioritySourceId, setPrioritySourceId] = useState<number | null>(() => {
    try {
      const saved = Number(localStorage.getItem(PRIORITY_STORAGE_KEY));
      return Number.isInteger(saved) && saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });
  const [siteFilter, setSiteFilter] = useState('');
  const [spotlightTab, setSpotlightTab] = useState<SpotlightTab>('items');
  const [spotlight, setSpotlight] = useState<SourceSpotlightResponse | null>(null);
  const [spotlightLoading, setSpotlightLoading] = useState(false);
  const [spotlightError, setSpotlightError] = useState<string | null>(null);
  const [collectingPriority, setCollectingPriority] = useState(false);
  const [downloadingPriority, setDownloadingPriority] = useState(false);
  const [easySummaryOpen, setEasySummaryOpen] = useState(false);
  const [detailMode, setDetailMode] = useState<'easy' | 'full'>('easy');
  const [watchingTemplateId, setWatchingTemplateId] = useState<string | null>(null);
  const [showDirectory, setShowDirectory] = useState(false);
  const [detailItem, setDetailItem] = useState<CollectedItem | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; itemTitle?: string; itemUrl?: string } | null>(
    null
  );

  const spotlightRef = useRef<HTMLDivElement | null>(null);

  const loadSpotlight = async (sourceId: number, forceFresh = false) => {
    const cached = !forceFresh ? api.peekSourceSpotlight(sourceId) : null;
    if (cached && cached.source) {
      setSpotlight(cached);
    } else {
      setSpotlightLoading(true);
    }
    setSpotlightError(null);
    try {
      const res = await api.getSourceSpotlight(sourceId, forceFresh);
      if (res && res.source) {
        setSpotlight(res);
      } else {
        setSpotlight(null);
      }
    } catch (err) {
      setSpotlightError(
        toFriendlyErrorMessage(err, 'Could not load this website’s details right now. Please click Try Again.')
      );
    } finally {
      setSpotlightLoading(false);
    }
  };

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

  const sourcesList = data?.sourcesHealth || [];

  // Keep prioritySourceId valid & promoted as first priority
  useEffect(() => {
    if (sourcesList.length === 0) {
      setPrioritySourceId(null);
      setSpotlight(null);
      return;
    }
    const stillExists = prioritySourceId !== null && sourcesList.some((s) => s.id === prioritySourceId);
    const activeId = stillExists ? prioritySourceId! : sourcesList[0].id;
    if (activeId !== prioritySourceId) {
      setPrioritySourceId(activeId);
    }
    void loadSpotlight(activeId, refreshTrigger > 0);
  }, [sourcesList.map((s) => s.id).join(','), prioritySourceId, refreshTrigger]);

  const promoteWebsite = (sourceId: number, scrollToStage = false) => {
    setPrioritySourceId(sourceId);
    setSpotlightTab('items');
    try {
      localStorage.setItem(PRIORITY_STORAGE_KEY, String(sourceId));
    } catch {
      // ignore storage restrictions
    }
    if (scrollToStage && spotlightRef.current?.scrollIntoView) {
      spotlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Promote clicked/priority website to slot #1 in the homepage list
  const orderedSources = useMemo(() => {
    if (sourcesList.length === 0) return [];
    const filterTerm = siteFilter.trim().toLowerCase();
    const filtered = filterTerm
      ? sourcesList.filter(
          (s) =>
            s.name.toLowerCase().includes(filterTerm) ||
            s.url.toLowerCase().includes(filterTerm) ||
            (CATEGORY_LABELS[s.module_slug] || s.module_slug).toLowerCase().includes(filterTerm)
        )
      : sourcesList;

    if (!prioritySourceId) return filtered;
    const priorityIdx = filtered.findIndex((s) => s.id === prioritySourceId);
    if (priorityIdx <= 0) return filtered;
    return [filtered[priorityIdx], ...filtered.slice(0, priorityIdx), ...filtered.slice(priorityIdx + 1)];
  }, [sourcesList, prioritySourceId, siteFilter]);

  const activeSource = useMemo(() => {
    if (sourcesList.length === 0) return null;
    return sourcesList.find((s) => s.id === prioritySourceId) || sourcesList[0];
  }, [sourcesList, prioritySourceId]);

  const handleCheckPriorityNow = async () => {
    if (!activeSource) return;
    setCollectingPriority(true);
    setNotice(null);
    try {
      await api.collectSource(activeSource.id);
      await Promise.all([load(true), loadSpotlight(activeSource.id, true)]);
      onDataChanged?.();
    } catch (err) {
      setNotice(toFriendlyErrorMessage(err, `Could not check ${activeSource.name} right now.`));
    } finally {
      setCollectingPriority(false);
    }
  };

  const handleDownloadPriority = async () => {
    if (!activeSource) return;
    setDownloadingPriority(true);
    setNotice(null);
    try {
      const { blob, filename } = await api.generateExport({
        format: 'readable_html',
        name: `${activeSource.name}-summary`,
        filters: { sourceId: activeSource.id, deduplicateByUrl: true },
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setNotice(toFriendlyErrorMessage(err, `Could not save the easy-to-read file for ${activeSource.name} right now.`));
    } finally {
      setDownloadingPriority(false);
    }
  };

  const handleWatchTemplateFromDirectory = async (tpl: StarterTemplate) => {
    setWatchingTemplateId(tpl.id);
    setNotice(null);
    try {
      const created = await api.createSource({
        name: tpl.name,
        description: tpl.description,
        url: tpl.url,
        source_type: tpl.source_type,
        module_slug: tpl.module_slug,
        respect_robots: true,
        extraction_config: tpl.extraction_config || {},
        ignored_selectors: [],
        create_task: true,
        interval_minutes: 60,
        condition_config: { alert_on_new: true, alert_on_change: true },
        notification_channels: ['in_app'],
        run_immediately: true,
      });
      if (created?.source?.id) {
        promoteWebsite(created.source.id, true);
      }
      await Promise.all([
        load(true),
        created?.source?.id ? loadSpotlight(created.source.id, true) : Promise.resolve(),
      ]);
      onDataChanged?.();
      setShowDirectory(false);
    } catch (err) {
      setNotice(toFriendlyErrorMessage(err, `Could not start watching ${tpl.name} right now.`));
    } finally {
      setWatchingTemplateId(null);
    }
  };

  const handleToggleItemSaved = async (item: CollectedItem) => {
    try {
      await api.updateItem(item.id, { is_saved: !item.is_saved });
      const nextSaved = item.is_saved ? 0 : 1;
      setSpotlight((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((it) => (it.id === item.id ? { ...it, is_saved: nextSaved } : it)),
            }
          : prev
      );
      setDetailItem((prev) => (prev && prev.id === item.id ? { ...prev, is_saved: nextSaved } : prev));
    } catch (err) {
      setNotice(toFriendlyErrorMessage(err, 'Could not update bookmark right now.'));
    }
  };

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

  const spotlightSource = spotlight?.source || activeSource;
  const spotlightItems = Array.isArray(spotlight?.items) ? spotlight.items : [];
  const spotlightImages = Array.isArray(spotlight?.media?.images) ? spotlight.media.images : [];
  const spotlightVideos = Array.isArray(spotlight?.media?.videos) ? spotlight.media.videos : [];
  const spotlightAudio = Array.isArray(spotlight?.media?.audio) ? spotlight.media.audio : [];
  const spotlightChanges = Array.isArray(spotlight?.recentChanges) ? spotlight.recentChanges : [];
  const spotlightRuns = Array.isArray(spotlight?.recentRuns) ? spotlight.recentRuns : [];
  const mediaTotalCount = spotlightVideos.length + spotlightAudio.length;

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
              No coding or technical setup needed. Paste any website link and OMNIRADAR reads articles, prices, jobs, images, videos, and live updates for you.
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
              placeholder="Paste any website link here (e.g. store product, job board, YouTube/video page, or news)..."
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

        {/* Searchable Directory toggle when user already watches sites, or open directly when fresh */}
        {templates.length > 0 && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isFreshWorkspace
                    ? `Browse, Search & Pick from ${templates.length} Ready Websites & Job Boards`
                    : `Discover & Add More Websites (${templates.length} Ready Job Boards, News & Deals)`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Search any topic or job board, click a website to select it, and click Watch This Website.
                </p>
              </div>
              {!isFreshWorkspace && (
                <button
                  type="button"
                  onClick={() => setShowDirectory((v) => !v)}
                  data-testid="toggle-directory-btn"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 whitespace-nowrap shrink-0"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{showDirectory ? 'Hide Website Directory' : `Browse ${templates.length} Websites & Jobs`}</span>
                </button>
              )}
            </div>

            {(isFreshWorkspace || showDirectory) && (
              <WebsiteDirectory
                templates={templates}
                watchedUrls={new Set(sourcesList.map((s) => s.url))}
                onWatchTemplate={handleWatchTemplateFromDirectory}
                onCustomizeTemplate={(tpl) => onOpenWizard(tpl)}
                watchingId={watchingTemplateId}
              />
            )}
          </div>
        )}
      </div>

      {/* Watched Websites Selector + First-Priority Spotlight */}
      {sourcesList.length > 0 && spotlightSource && (
        <section ref={spotlightRef} aria-label="Watched Websites Spotlight" className="space-y-4">
          {/* Selector Header & Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Your Watched Websites
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any website below to put it in first priority and explore everything scraped — articles, prices, images, videos, and updates.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {sourcesList.length > 3 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={siteFilter}
                    onChange={(e) => setSiteFilter(e.target.value)}
                    placeholder="Filter watched sites..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
                  />
                </div>
              )}
              <button
                type="button"
                onClick={() => onNavigate('sources')}
                className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 whitespace-nowrap shrink-0"
              >
                Manage all ({sourcesList.length})
              </button>
            </div>
          </div>

          {/* Interactive Watched Websites Strip — Selected site always first */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {orderedSources.map((src, index) => {
              const isSelected = src.id === activeSource?.id;
              const categoryName = CATEGORY_LABELS[src.module_slug] || src.module_slug.replace(/_/g, ' ');
              const thumbSrc = src.preview_image || src.favicon_url || null;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => promoteWebsite(src.id)}
                  aria-pressed={isSelected}
                  data-testid={`watched-site-card-${src.id}`}
                  className={`text-left p-3.5 rounded-xl border transition-all duration-150 flex flex-col justify-between gap-2.5 ${
                    isSelected
                      ? 'bg-white dark:bg-[#121D2E] border-sky-500 ring-2 ring-sky-500/15 shadow-sm'
                      : 'bg-white dark:bg-[#111927] border-slate-200/90 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-600/60 hover:bg-slate-50/60 dark:hover:bg-slate-900/50'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <ResilientImage
                      src={thumbSrc}
                      alt={src.name}
                      kind="site"
                      className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                      fallbackClassName="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {src.name}
                        </span>
                        {isSelected && index === 0 && (
                          <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {isSelected ? (
                          <span className="font-semibold text-sky-600 dark:text-sky-400">First Priority</span>
                        ) : (
                          <span>{domainFromUrl(src.url)}</span>
                        )}
                        <span aria-hidden="true"> · </span>
                        <span>{categoryName}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <StatusLabel status={src.health_status} />
                    <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {src.item_count ?? 0} {(src.item_count ?? 0) === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* First-Priority Website Spotlight Showcase Card */}
          <motion.div
            key={spotlightSource.id}
            initial={{ opacity: 0.85, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
            data-testid="priority-spotlight-panel"
            className="rounded-2xl bg-white dark:bg-[#111927] border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden"
          >
            {/* Spotlight Header */}
            <div className="p-5 sm:p-6 border-b border-slate-200/80 dark:border-slate-800/80 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <ResilientImage
                    src={spotlightSource.preview_image || spotlightSource.favicon_url}
                    alt={spotlightSource.name}
                    kind="site"
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                    fallbackClassName="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-800 shrink-0"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-sky-600 dark:text-sky-400">
                        First Priority Spotlight
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <StatusLabel status={spotlightSource.health_status} />
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">
                        Last checked {formatTimestamp(spotlightSource.last_collected_at)}
                      </span>
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                      {spotlightSource.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{CATEGORY_LABELS[spotlightSource.module_slug] || spotlightSource.module_slug}</span>
                      <span aria-hidden="true">·</span>
                      <span>{readerLabel(spotlightSource.source_type)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{spotlightItems.length} items</span>
                      {spotlightImages.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{spotlightImages.length} images</span>
                        </>
                      )}
                      {mediaTotalCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{mediaTotalCount} media</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick Spotlight Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCheckPriorityNow()}
                    disabled={collectingPriority}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    {collectingPriority ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>{collectingPriority ? 'Checking...' : 'Check Now'}</span>
                  </button>

                  {onEditSource && (
                    <button
                      type="button"
                      onClick={() => onEditSource(spotlightSource)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Settings</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setEasySummaryOpen(true)}
                    disabled={spotlightItems.length === 0}
                    data-testid="spotlight-easy-summary-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Easy Read Summary</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDownloadPriority()}
                    disabled={downloadingPriority}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {downloadingPriority ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{downloadingPriority ? 'Saving...' : 'Save Easy-Read'}</span>
                  </button>

                  {isSafeHttpUrl(spotlightSource.url) && (
                    <a
                      href={spotlightSource.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <span>Visit Site</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {spotlightSource.last_error && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200">
                  Last check note: {spotlightSource.last_error}
                </div>
              )}

              {/* Interactive Spotlight Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1" role="tablist" aria-label="Website content views">
                <button
                  type="button"
                  role="tab"
                  aria-selected={spotlightTab === 'items'}
                  onClick={() => setSpotlightTab('items')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors ${
                    spotlightTab === 'items'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111B] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Content & Items ({spotlightItems.length})</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={spotlightTab === 'images'}
                  onClick={() => setSpotlightTab('images')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors ${
                    spotlightTab === 'images'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111B] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Images ({spotlightImages.length})</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={spotlightTab === 'videos'}
                  onClick={() => setSpotlightTab('videos')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors ${
                    spotlightTab === 'videos'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111B] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Videos & Audio ({mediaTotalCount})</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={spotlightTab === 'changes'}
                  onClick={() => setSpotlightTab('changes')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors ${
                    spotlightTab === 'changes'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111B] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span>Updates ({spotlightChanges.length})</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={spotlightTab === 'runs'}
                  onClick={() => setSpotlightTab('runs')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors ${
                    spotlightTab === 'runs'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111B] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span>Check Runs ({spotlightRuns.length})</span>
                </button>
              </div>
            </div>

            {/* Spotlight Body */}
            <div className="p-5 sm:p-6">
              {spotlightError ? (
                <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/20 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
                  <span>{spotlightError}</span>
                  <button
                    type="button"
                    onClick={() => void loadSpotlight(spotlightSource.id, true)}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/40 font-semibold whitespace-nowrap"
                  >
                    Try Again
                  </button>
                </div>
              ) : spotlightLoading && !spotlight ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-28 rounded-xl bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : spotlightTab === 'items' ? (
                spotlightItems.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      Nothing collected from {spotlightSource.name} yet
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      Click “Check Now” to read this website immediately and display its text, prices, images, and videos right here.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCheckPriorityNow()}
                      disabled={collectingPriority}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 text-white dark:text-slate-950"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Check Now</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {spotlightItems.map((item) => {
                      const media = extractItemMedia(item);
                      const primaryImage = media.images[0] || null;
                      return (
                        <div
                          key={item.id}
                          className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B111B] flex flex-col justify-between gap-3 hover:border-sky-300 dark:hover:border-sky-600/60 transition-colors"
                        >
                          <div className="flex items-start gap-3.5 min-w-0">
                            {primaryImage ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: primaryImage,
                                    itemTitle: item.title,
                                    itemUrl: item.canonical_url,
                                  })
                                }
                                className="shrink-0 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 hover:opacity-90 transition-opacity"
                                aria-label={`Preview image for ${item.title}`}
                              >
                                <ResilientImage
                                  src={primaryImage}
                                  alt={item.title}
                                  className="w-20 h-20 object-cover bg-slate-100 dark:bg-slate-800"
                                  fallbackClassName="w-20 h-20"
                                />
                              </button>
                            ) : (
                              <ResilientImage
                                src={null}
                                alt=""
                                kind="site"
                                fallbackClassName="w-12 h-12 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0"
                              />
                            )}

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                                  {item.title}
                                </h4>
                                {item.price_numeric !== null ? (
                                  <span className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                                    {item.currency || 'USD'} {item.price_numeric.toFixed(2)}
                                  </span>
                                ) : item.normalized_data?.salary ? (
                                  <span className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                                    {item.normalized_data.salary}
                                  </span>
                                ) : null}
                              </div>

                              {(item.summary || media.fullContent) && (
                                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                                  {item.summary || media.fullContent}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                                <span className="font-mono-tabular">
                                  {formatTimestamp(item.published_at || item.last_seen_at)}
                                </span>
                                {item.availability && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{item.availability}</span>
                                  </>
                                )}
                                {media.images.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{media.images.length} img</span>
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
                                {media.audio.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-sky-600 dark:text-sky-400 font-medium">
                                      {media.audio.length} audio
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/80">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setDetailMode('easy');
                                  setDetailItem(item);
                                }}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300"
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
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Full View</span>
                              </button>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleToggleItemSaved(item)}
                                aria-label="Bookmark item"
                                className={`p-1.5 rounded-lg border transition-colors ${
                                  item.is_saved
                                    ? 'border-sky-500/60 text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/10'
                                    : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                <Bookmark className="w-3.5 h-3.5" />
                              </button>
                              {isSafeHttpUrl(item.canonical_url) && (
                                <a
                                  href={item.canonical_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                                >
                                  <span>Open</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : spotlightTab === 'images' ? (
                spotlightImages.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      No images captured from this website yet
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click “Check Now” to scan images on this website, or switch “How should we read it?” in Edit Settings.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                    {spotlightImages.map((img, idx) => (
                      <button
                        key={`${img.url}-${idx}`}
                        type="button"
                        onClick={() => setLightboxImage(img)}
                        className="group text-left rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111B] hover:border-sky-500 transition-colors"
                      >
                        <div className="aspect-4/3 overflow-hidden bg-slate-100 dark:bg-slate-900">
                          <ResilientImage
                            src={img.url}
                            alt={img.itemTitle}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            fallbackClassName="w-full h-full"
                          />
                        </div>
                        <div className="p-2 text-xs text-slate-700 dark:text-slate-300 truncate font-medium">
                          {img.itemTitle}
                        </div>
                      </button>
                    ))}
                  </div>
                )
              ) : spotlightTab === 'videos' ? (
                mediaTotalCount === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      No videos or audio clips found on this website yet
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      OMNIRADAR automatically picks up MP4/WebM videos, YouTube/Vimeo embeds, and podcast audio feeds when present.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {spotlightVideos.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {spotlightVideos.map((v, idx) => (
                          <SafeVideoPlayer key={`${v.url}-${idx}`} video={v} />
                        ))}
                      </div>
                    )}

                    {spotlightAudio.length > 0 && (
                      <div className="space-y-2.5">
                        <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Audio & Podcast Clips ({spotlightAudio.length})
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {spotlightAudio.map((a, idx) => (
                            <div
                              key={`${a.url}-${idx}`}
                              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111B] space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200 truncate">
                                  <Music className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                  <span className="truncate">{a.itemTitle}</span>
                                </span>
                                {isSafeHttpUrl(a.itemUrl) && (
                                  <a
                                    href={a.itemUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-sky-600 dark:text-sky-400 hover:underline shrink-0"
                                  >
                                    Open
                                  </a>
                                )}
                              </div>
                              <audio controls preload="none" src={a.url} className="w-full h-9" />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )
              ) : spotlightTab === 'changes' ? (
                spotlightChanges.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      No changes detected for {spotlightSource.name} yet
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      When prices move or content changes on subsequent checks, before-and-after diffs appear here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {spotlightChanges.map((ch) => (
                      <div
                        key={ch.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111B] space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-sky-700 dark:text-sky-300 capitalize">
                            {ch.change_type.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                            {formatTimestamp(ch.detected_at)}
                          </span>
                        </div>
                        <p className="text-sm text-slate-800 dark:text-slate-200">{ch.summary}</p>
                        {(ch.previous_value || ch.current_value) && (
                          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch gap-2.5 text-xs">
                            <div className="p-2.5 rounded-lg bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800">
                              <span className="text-slate-500 dark:text-slate-400 font-medium block mb-0.5">Before</span>
                              {ch.previous_value ? (
                                <span className="text-rose-700 dark:text-rose-300 break-words">
                                  {ch.previous_value}
                                </span>
                              ) : (
                                <span className="text-slate-600 dark:text-slate-400 italic break-words">
                                  First time spotted (nothing recorded before)
                                </span>
                              )}
                            </div>
                            <div
                              className="flex items-center justify-center text-sky-600 dark:text-sky-400"
                              aria-hidden="true"
                            >
                              <ArrowRight className="w-4 h-4 hidden md:block" />
                              <ArrowDown className="w-4 h-4 md:hidden" />
                            </div>
                            <div className="p-2.5 rounded-lg bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800">
                              <span className="text-slate-500 dark:text-slate-400 font-medium block mb-0.5">After</span>
                              <span className="text-emerald-700 dark:text-emerald-300 break-words">
                                {ch.current_value || '—'}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )
              ) : spotlightRuns.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                  No check runs recorded for this website yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <tr>
                        <th className="pb-2 font-medium">Started</th>
                        <th className="pb-2 font-medium">Result</th>
                        <th className="pb-2 font-medium text-right">New / Updated</th>
                        <th className="pb-2 font-medium text-right">Speed</th>
                        <th className="pb-2 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {spotlightRuns.map((run) => (
                        <tr key={run.id}>
                          <td className="py-2.5 font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {formatTimestamp(run.started_at)}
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
                          <td className="py-2.5 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                            {run.error_message || 'Completed cleanly'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </motion.div>
        </section>
      )}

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
                <button
                  key={src.id}
                  type="button"
                  onClick={() => promoteWebsite(src.id, true)}
                  className="w-full text-left py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                      {src.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Last checked {formatTimestamp(src.last_collected_at)}
                    </div>
                  </div>
                  <StatusLabel status={src.health_status} />
                </button>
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

      {/* Modals for Easy Read summary, full extracted content, media, and zooming images */}
      <ItemDetailModal
        item={detailItem}
        initialMode={detailMode}
        onClose={() => setDetailItem(null)}
        onToggleSaved={handleToggleItemSaved}
      />
      <EasySummaryModal
        isOpen={easySummaryOpen}
        title={spotlightSource ? `${spotlightSource.name} — Easy Summary` : 'Easy-Read Summary'}
        items={spotlightItems}
        onClose={() => setEasySummaryOpen(false)}
        onDownloadEasyFile={() => void handleDownloadPriority()}
      />
      <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />
    </div>
  );
}
