import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  Globe,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { api, toFriendlyErrorMessage } from '../api/client';
import type {
  FieldRule,
  SourceInspectionResponse,
  SourceRecord,
  SourceType,
  StarterTemplate,
} from '../types/omniradar';

interface SourceWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  defaultModule?: string;
  editingSource?: SourceRecord | null;
  initialTemplate?: StarterTemplate | null;
  initialUrl?: string;
}

const MODULE_OPTIONS = [
  { slug: 'price_tracker', label: 'Price Drops' },
  { slug: 'job_monitor', label: 'Job Openings' },
  { slug: 'news_aggregator', label: 'News & Blogs' },
  { slug: 'website_changes', label: 'Page Changes' },
  { slug: 'competitor_monitor', label: 'Competitors' },
  { slug: 'research_monitor', label: 'Research Papers' },
  { slug: 'social_monitor', label: 'Discussions' },
  { slug: 'custom_monitor', label: 'Custom Watcher' },
];

const INTERVAL_OPTIONS = [
  { value: 5, label: 'Every 5 minutes (fastest)' },
  { value: 15, label: 'Every 15 minutes' },
  { value: 30, label: 'Every 30 minutes' },
  { value: 60, label: 'Once an hour' },
  { value: 360, label: 'Every 6 hours' },
  { value: 1440, label: 'Once a day' },
  { value: 10080, label: 'Once a week' },
];

function friendlySiteName(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function SourceWizardModal({
  isOpen,
  onClose,
  onSaved,
  defaultModule = 'custom_monitor',
  editingSource = null,
  initialTemplate = null,
  initialUrl = '',
}: SourceWizardModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [sourceType, setSourceType] = useState<SourceType>('auto');
  const [moduleSlug, setModuleSlug] = useState(defaultModule);
  const [respectRobots, setRespectRobots] = useState(true);
  const [itemSelector, setItemSelector] = useState('');
  const [itemsPath, setItemsPath] = useState('');
  const [keywordFilter, setKeywordFilter] = useState('');
  const [ignoredSelectors, setIgnoredSelectors] = useState('');
  const [fields, setFields] = useState<FieldRule[]>([]);
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [priceBelow, setPriceBelow] = useState('');
  const [minDropPct, setMinDropPct] = useState('');
  const [keywordMatch, setKeywordMatch] = useState('');
  const [alertOnNew, setAlertOnNew] = useState(true);
  const [alertOnChange, setAlertOnChange] = useState(true);
  const [templates, setTemplates] = useState<StarterTemplate[]>([]);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [testing, setTesting] = useState(false);
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [aiRationale, setAiRationale] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspection, setInspection] = useState<SourceInspectionResponse | null>(null);

  const autoTestedUrlRef = useRef<string>('');

  const runInspection = async (targetUrl: string, sType: SourceType, mSlug: string, robots: boolean) => {
    if (!targetUrl.trim()) {
      setError('Please enter a public website link first (starting with https:// or http://).');
      return;
    }
    setTesting(true);
    setError(null);
    try {
      const result = await api.testSource({
        url: targetUrl.trim(),
        source_type: sType,
        module_slug: mSlug,
        respect_robots: robots,
        extraction_config: {
          item_selector: itemSelector.trim() || undefined,
          items_path: itemsPath.trim() || undefined,
          keyword_filter: keywordFilter.trim() || undefined,
          fields: fields.filter((f) => f.field.trim() && f.selector.trim()),
        },
      });
      setInspection(result);
      if (!name.trim() && result.inspection.pageTitle) {
        const cleanTitle = result.inspection.pageTitle.replace(/^https?:\/\//, '').slice(0, 70);
        setName(cleanTitle || friendlySiteName(targetUrl));
      }
    } catch (err) {
      setInspection(null);
      setError(toFriendlyErrorMessage(err, 'Could not reach that website link right now.'));
    } finally {
      setTesting(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      autoTestedUrlRef.current = '';
      return;
    }
    setError(null);
    setAiNotice(null);
    setAiRationale(null);
    setInspection(null);
    setShowAdvanced(false);
    api.getStarterTemplates().then((d) => setTemplates(d.templates)).catch(() => {});

    if (editingSource) {
      setName(editingSource.name);
      setDescription(editingSource.description || '');
      setUrl(editingSource.url);
      setSourceType(editingSource.source_type);
      setModuleSlug(editingSource.module_slug);
      setRespectRobots(editingSource.respect_robots !== 0);
      setItemSelector(editingSource.extraction_config?.item_selector || '');
      setItemsPath(editingSource.extraction_config?.items_path || '');
      setKeywordFilter(editingSource.extraction_config?.keyword_filter || '');
      setIgnoredSelectors((editingSource.ignored_selectors || []).join(', '));
      setFields(editingSource.extraction_config?.fields || []);
      if (
        editingSource.extraction_config?.item_selector ||
        (editingSource.extraction_config?.fields && editingSource.extraction_config.fields.length > 0)
      ) {
        setShowAdvanced(true);
      }
    } else if (initialTemplate) {
      setName(initialTemplate.name);
      setDescription(initialTemplate.description);
      setUrl(initialTemplate.url);
      setSourceType(initialTemplate.source_type);
      setModuleSlug(initialTemplate.module_slug);
      setItemSelector(initialTemplate.extraction_config?.item_selector || '');
      setFields(initialTemplate.extraction_config?.fields || []);
    } else {
      const startUrl = initialUrl.trim();
      setName(startUrl ? friendlySiteName(startUrl) : '');
      setDescription('');
      setUrl(startUrl);
      setModuleSlug(defaultModule);
      setSourceType('auto');
      setRespectRobots(true);
      setItemSelector('');
      setItemsPath('');
      setKeywordFilter('');
      setIgnoredSelectors('');
      setFields([]);
      setIntervalMinutes(60);
      setPriceBelow('');
      setMinDropPct('');
      setKeywordMatch('');
      setAlertOnNew(true);
      setAlertOnChange(true);

      if (startUrl && autoTestedUrlRef.current !== startUrl) {
        autoTestedUrlRef.current = startUrl;
        void runInspection(startUrl, 'auto', defaultModule, true);
      }
    }
  }, [isOpen, editingSource, initialTemplate, defaultModule, initialUrl]);

  const applyTemplate = (tpl: StarterTemplate) => {
    setName(tpl.name);
    setDescription(tpl.description);
    setUrl(tpl.url);
    setSourceType(tpl.source_type);
    setModuleSlug(tpl.module_slug);
    setItemSelector(tpl.extraction_config?.item_selector || '');
    setFields(tpl.extraction_config?.fields || []);
    setInspection(null);
    setError(null);
  };

  const handleTest = () => {
    void runInspection(url, sourceType, moduleSlug, respectRobots);
  };

  const handleAiSuggestRules = async () => {
    if (!inspection) return;
    setAiSuggesting(true);
    setAiNotice(null);
    setAiRationale(null);
    try {
      const res = await api.suggestRulesWithAi({
        url: url.trim(),
        module_slug: moduleSlug,
        pageTitle: inspection.inspection.pageTitle,
        headings: inspection.inspection.headings,
        suggestedItemSelectors: inspection.inspection.suggestedItemSelectors,
        detectedPriceCandidates: inspection.inspection.detectedPriceCandidates,
      });
      if (res.suggestion) {
        if (res.suggestion.item_selector) {
          setItemSelector(res.suggestion.item_selector);
        }
        if (Array.isArray(res.suggestion.fields) && res.suggestion.fields.length > 0) {
          setFields(
            res.suggestion.fields.map((f) => ({
              field: f.field,
              selector: f.selector,
              attribute: f.attribute || 'text',
            }))
          );
        }
        setAiRationale(
          `${res.suggestion.rationale || 'Best details picked automatically.'} (${res.provider})`
        );
      }
    } catch (err) {
      setAiNotice(
        toFriendlyErrorMessage(
          err,
          'AI auto-pick is optional and not set up yet. Automatic extraction works without it.'
        )
      );
    } finally {
      setAiSuggesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setError('Please enter a website link.');
      return;
    }
    const finalName = name.trim() || friendlySiteName(url.trim()) || 'Watched Website';

    setSaving(true);
    setError(null);
    const extractionConfig = {
      item_selector: itemSelector.trim() || undefined,
      items_path: itemsPath.trim() || undefined,
      keyword_filter: keywordFilter.trim() || undefined,
      fields: fields.filter((f) => f.field.trim() && f.selector.trim()),
    };
    const ignoredList = ignoredSelectors
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (editingSource) {
        await api.updateSource(editingSource.id, {
          name: finalName,
          description: description.trim(),
          url: url.trim(),
          source_type: sourceType,
          module_slug: moduleSlug,
          respect_robots: respectRobots,
          extraction_config: extractionConfig,
          ignored_selectors: ignoredList,
        });
      } else {
        await api.createSource({
          name: finalName,
          description: description.trim(),
          url: url.trim(),
          source_type: sourceType,
          module_slug: moduleSlug,
          respect_robots: respectRobots,
          extraction_config: extractionConfig,
          ignored_selectors: ignoredList,
          create_task: true,
          interval_minutes: intervalMinutes,
          condition_config: {
            alert_on_new: alertOnNew,
            alert_on_change: alertOnChange,
            price_below: priceBelow ? Number(priceBelow) : null,
            min_drop_pct: minDropPct ? Number(minDropPct) : null,
            keyword_match: keywordMatch.trim() || undefined,
          },
          notification_channels: ['in_app'],
          run_immediately: true,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(toFriendlyErrorMessage(err, 'Could not save this website right now.'));
    } finally {
      setSaving(false);
    }
  };

  const addFieldRule = () => {
    setFields((prev) => [...prev, { field: 'custom_field', selector: '', attribute: 'text' }]);
  };

  const updateFieldRule = (index: number, patch: Partial<FieldRule>) => {
    setFields((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const removeFieldRule = (index: number) => {
    setFields((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/75 backdrop-blur-[2px] p-4 overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-3xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl my-auto max-h-[92vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {editingSource ? 'Edit Website Settings' : 'Watch a Website'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Paste any public link to preview what OMNIRADAR reads, then pick how often to check for changes.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="overflow-y-auto px-6 py-5 space-y-5">
              {!editingSource && templates.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Quick Examples (Optional)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {templates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplate(tpl)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 hover:border-sky-400 dark:hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        <span>{tpl.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-700 dark:text-rose-200">
                  {error}
                </div>
              )}

              {/* Step 1: Link */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Website Link
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com/product-or-news-page"
                    className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500 transition-colors"
                    required
                  />
                  <button
                    type="button"
                    onClick={handleTest}
                    disabled={testing}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                    <span>{testing ? 'Checking...' : 'Check Link'}</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={respectRobots}
                      onChange={(e) => setRespectRobots(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 text-sky-600"
                    />
                    <span>Follow site’s public access rules</span>
                  </label>
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    Works automatically on stores, blogs, news & feeds
                  </span>
                </div>
              </div>

              {/* Step 2: Name & Category */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    What do you want to call this?
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sony Headphones Price Watch"
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Category
                    </label>
                    <select
                      value={moduleSlug}
                      onChange={(e) => setModuleSlug(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                    >
                      {MODULE_OPTIONS.map((m) => (
                        <option key={m.slug} value={m.slug}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      How should we read it?
                    </label>
                    <select
                      value={sourceType}
                      onChange={(e) => setSourceType(e.target.value as SourceType)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                    >
                      <option value="auto">Automatic (Recommended)</option>
                      <option value="html">Standard Web Page</option>
                      <option value="rss">RSS News Feed</option>
                      <option value="atom">Atom Feed</option>
                      <option value="json">Structured Data (JSON)</option>
                      <option value="api">Open Data API</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Live Preview Card */}
              {inspection && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16 }}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B111B] space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">Link works</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[260px] font-medium">{inspection.inspection.pageTitle}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleAiSuggestRules}
                      disabled={aiSuggesting}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-sky-200 dark:border-sky-500/40 bg-white dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {aiSuggesting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Bot className="w-3.5 h-3.5" />
                      )}
                      <span>{aiSuggesting ? 'Picking best details...' : 'AI Auto-Pick Details'}</span>
                    </button>
                  </div>

                  {aiRationale && (
                    <div className="p-2.5 rounded-lg border border-sky-200 dark:border-sky-500/40 bg-sky-50 dark:bg-sky-950/20 text-xs text-sky-800 dark:text-sky-200">
                      {aiRationale}
                    </div>
                  )}

                  {aiNotice && (
                    <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 text-xs text-slate-600 dark:text-slate-300">
                      {aiNotice}
                    </div>
                  )}

                  {inspection.inspection.detectedFeeds.length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-sky-700 dark:text-sky-300 mb-1.5">
                        Cleaner news/update feed found on this page (Recommended):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {inspection.inspection.detectedFeeds.map((f, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setUrl(f.url);
                              setSourceType(f.type === 'atom' ? 'atom' : 'rss');
                            }}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-sky-200 dark:border-sky-500/40 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/10"
                          >
                            Switch to {f.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {inspection.inspection.warnings.length > 0 && (
                    <div className="text-xs text-amber-700 dark:text-amber-300 space-y-1">
                      {inspection.inspection.warnings.map((w, i) => (
                        <div key={i}>Note: {w}</div>
                      ))}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      <Eye className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span>
                        What we found ({inspection.inspection.previewRecords.length}{' '}
                        {inspection.inspection.previewRecords.length === 1 ? 'item' : 'items'})
                      </span>
                    </div>

                    {inspection.inspection.previewRecords.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Nothing matched yet. Try switching to “Standard Web Page” or opening Advanced options below.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5">
                        {inspection.inspection.previewRecords.slice(0, 5).map((rec, i) => (
                          <div
                            key={i}
                            className="p-3 rounded-xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 flex items-start gap-3"
                          >
                            {rec.image_url ? (
                              <img
                                src={rec.image_url}
                                alt=""
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                                }}
                                className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                                <Globe className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {rec.title}
                                </div>
                                {rec.price_numeric !== null && (
                                  <span className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                                    {rec.currency || 'USD'} {rec.price_numeric.toFixed(2)}
                                  </span>
                                )}
                              </div>
                              {rec.availability && (
                                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                  {rec.availability}
                                </div>
                              )}
                              {rec.summary && (
                                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                                  {rec.summary}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* Step 3: Schedule & Friendly Alerts */}
              {!editingSource && (
                <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    When to check & notify you
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Check how often?
                      </label>
                      <select
                        value={intervalMinutes}
                        onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                      >
                        {INTERVAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Alert if price drops below ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={priceBelow}
                        onChange={(e) => setPriceBelow(e.target.value)}
                        placeholder="Optional e.g. 50"
                        className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Or drops by at least (%)
                      </label>
                      <input
                        type="number"
                        step="1"
                        value={minDropPct}
                        onChange={(e) => setMinDropPct(e.target.value)}
                        placeholder="Optional e.g. 15"
                        className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Only notify if page mentions words (optional)
                      </label>
                      <input
                        type="text"
                        value={keywordMatch}
                        onChange={(e) => setKeywordMatch(e.target.value)}
                        placeholder="e.g. remote, sale, restock"
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="flex items-end gap-5 pb-2">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={alertOnNew}
                          onChange={(e) => setAlertOnNew(e.target.checked)}
                          className="rounded border-slate-300 dark:border-slate-600"
                        />
                        <span>Tell me about new items</span>
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={alertOnChange}
                          onChange={(e) => setAlertOnChange(e.target.checked)}
                          className="rounded border-slate-300 dark:border-slate-600"
                        />
                        <span>Tell me when something changes</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Optional Collapsed Advanced Section */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                >
                  {showAdvanced ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  <span>Advanced options (for custom layouts)</span>
                </button>

                <AnimatePresence>
                  {showAdvanced && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.16 }}
                      className="overflow-hidden"
                    >
                      <div className="pt-4 space-y-4">
                        {inspection && inspection.inspection.suggestedItemSelectors.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                              Repeating lists found on page (click to pick one):
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {inspection.inspection.suggestedItemSelectors.map((c, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setItemSelector(c.selector)}
                                  className="px-2.5 py-1 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-500"
                                >
                                  {c.selector} ({c.count} items)
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {inspection && inspection.inspection.detectedPriceCandidates.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                              Prices spotted on page (click to lock):
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {inspection.inspection.detectedPriceCandidates.map((p, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => {
                                    setFields((prev) => {
                                      const withoutPrice = prev.filter((r) => r.field !== 'price');
                                      return [
                                        ...withoutPrice,
                                        { field: 'price', selector: p.selector, attribute: 'text' },
                                      ];
                                    });
                                  }}
                                  className="px-2.5 py-1 text-xs font-mono-tabular rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/40"
                                >
                                  {p.selector} → {p.text}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {sourceType === 'json' || sourceType === 'api' ? (
                            <div>
                              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                                JSON Items Path (optional)
                              </label>
                              <input
                                type="text"
                                value={itemsPath}
                                onChange={(e) => setItemsPath(e.target.value)}
                                placeholder="e.g. data.results"
                                className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200"
                              />
                            </div>
                          ) : (
                            <div>
                              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                                Repeating Item Selector (optional)
                              </label>
                              <input
                                type="text"
                                value={itemSelector}
                                onChange={(e) => setItemSelector(e.target.value)}
                                placeholder="e.g. article.product_pod or .job-card"
                                className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200"
                              />
                            </div>
                          )}

                          <div>
                            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                              Areas to Ignore (reduces false alerts)
                            </label>
                            <input
                              type="text"
                              value={ignoredSelectors}
                              onChange={(e) => setIgnoredSelectors(e.target.value)}
                              placeholder="e.g. .ad-banner, .timestamp, footer"
                              className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200"
                            />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                              Custom Field Picks
                            </span>
                            <button
                              type="button"
                              onClick={addFieldRule}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Custom Field</span>
                            </button>
                          </div>

                          {fields.map((rule, idx) => (
                            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                              <input
                                type="text"
                                value={rule.field}
                                onChange={(e) => updateFieldRule(idx, { field: e.target.value })}
                                placeholder="Field (e.g. price)"
                                className="col-span-3 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200"
                              />
                              <input
                                type="text"
                                value={rule.selector}
                                onChange={(e) => updateFieldRule(idx, { selector: e.target.value })}
                                placeholder={
                                  sourceType === 'json' || sourceType === 'api'
                                    ? 'JSON dot path'
                                    : 'CSS selector (e.g. .price_color)'
                                }
                                className="col-span-6 px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200"
                              />
                              <select
                                value={rule.attribute || 'text'}
                                onChange={(e) => updateFieldRule(idx, { attribute: e.target.value })}
                                className="col-span-2 px-2 py-1.5 text-xs bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200"
                              >
                                <option value="text">Text</option>
                                <option value="href">Link URL</option>
                                <option value="src">Image URL</option>
                                <option value="content">Meta tag</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => removeFieldRule(idx)}
                                aria-label="Remove field rule"
                                className="col-span-1 flex justify-center p-1.5 text-slate-400 hover:text-rose-500"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editingSource ? 'Save Changes' : 'Save & Start Watching'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
