import { useEffect, useState } from 'react';
import { Bot, Eye, Loader2, Plus, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import { api } from '../api/client';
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
}

const MODULE_OPTIONS = [
  { slug: 'price_tracker', label: 'Price Tracker' },
  { slug: 'job_monitor', label: 'Job Monitor' },
  { slug: 'news_aggregator', label: 'News & Articles' },
  { slug: 'website_changes', label: 'Website Changes' },
  { slug: 'competitor_monitor', label: 'Competitor Monitor' },
  { slug: 'research_monitor', label: 'Research Monitor' },
  { slug: 'social_monitor', label: 'Social & Community' },
  { slug: 'custom_monitor', label: 'Custom Monitor' },
];

const INTERVAL_OPTIONS = [
  { value: 5, label: 'Every 5 minutes (minimum)' },
  { value: 15, label: 'Every 15 minutes' },
  { value: 30, label: 'Every 30 minutes' },
  { value: 60, label: 'Hourly' },
  { value: 360, label: 'Every 6 hours' },
  { value: 1440, label: 'Daily' },
  { value: 10080, label: 'Weekly' },
];

const FIELD_PRESETS: Record<string, FieldRule[]> = {
  price_tracker: [
    { field: 'title', selector: 'h1, .product_main h1, title', attribute: 'text' },
    { field: 'price', selector: '[itemprop="price"], .price_color, .price', attribute: 'text' },
    { field: 'availability', selector: '.availability, .instock', attribute: 'text' },
    { field: 'image', selector: '.item.active img, main img', attribute: 'src' },
  ],
  job_monitor: [
    { field: 'title', selector: 'h2, h3, a', attribute: 'text' },
    { field: 'employer', selector: '.company, .employer', attribute: 'text' },
    { field: 'location', selector: '.location', attribute: 'text' },
    { field: 'url', selector: 'a', attribute: 'href' },
  ],
  website_changes: [
    { field: 'title', selector: 'h1, title', attribute: 'text' },
    { field: 'content', selector: 'main, article, body', attribute: 'text' },
  ],
};

export function SourceWizardModal({
  isOpen,
  onClose,
  onSaved,
  defaultModule = 'custom_monitor',
  editingSource = null,
  initialTemplate = null,
}: SourceWizardModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [sourceType, setSourceType] = useState<SourceType>('html');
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

  const [testing, setTesting] = useState(false);
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [aiRationale, setAiRationale] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspection, setInspection] = useState<SourceInspectionResponse | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setAiNotice(null);
    setAiRationale(null);
    setInspection(null);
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
    } else if (initialTemplate) {
      setName(initialTemplate.name);
      setDescription(initialTemplate.description);
      setUrl(initialTemplate.url);
      setSourceType(initialTemplate.source_type);
      setModuleSlug(initialTemplate.module_slug);
      setItemSelector(initialTemplate.extraction_config?.item_selector || '');
      setFields(initialTemplate.extraction_config?.fields || []);
    } else {
      setName('');
      setDescription('');
      setUrl('');
      setModuleSlug(defaultModule);
      setSourceType(
        defaultModule === 'news_aggregator' || defaultModule === 'job_monitor' || defaultModule === 'research_monitor'
          ? 'rss'
          : 'html'
      );
      setRespectRobots(true);
      setItemSelector('');
      setItemsPath('');
      setKeywordFilter('');
      setIgnoredSelectors('');
      setFields(FIELD_PRESETS[defaultModule] || FIELD_PRESETS.website_changes);
      setIntervalMinutes(60);
      setPriceBelow('');
      setMinDropPct('');
      setKeywordMatch('');
      setAlertOnNew(true);
      setAlertOnChange(true);
    }
  }, [isOpen, editingSource, initialTemplate, defaultModule]);

  if (!isOpen) return null;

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

  const handleTest = async () => {
    if (!url.trim()) {
      setError('Enter a public http:// or https:// URL first.');
      return;
    }
    setTesting(true);
    setError(null);
    try {
      const result = await api.testSource({
        url: url.trim(),
        source_type: sourceType,
        module_slug: moduleSlug,
        respect_robots: respectRobots,
        extraction_config: {
          item_selector: itemSelector.trim() || undefined,
          items_path: itemsPath.trim() || undefined,
          keyword_filter: keywordFilter.trim() || undefined,
          fields: fields.filter((f) => f.field.trim() && f.selector.trim()),
        },
      });
      setInspection(result);
    } catch (err) {
      setInspection(null);
      setError(err instanceof Error ? err.message : 'Failed to test URL.');
    } finally {
      setTesting(false);
    }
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
          `${res.suggestion.rationale || 'Selectors updated by server AI.'} (${res.provider})`
        );
      }
    } catch (err) {
      setAiNotice(
        err instanceof Error
          ? err.message
          : 'AI rule suggestion unavailable. You can click detected containers below without any AI key.'
      );
    } finally {
      setAiSuggesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Source name is required.');
      return;
    }
    if (!url.trim()) {
      setError('Source URL is required.');
      return;
    }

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
          name: name.trim(),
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
          name: name.trim(),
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
      setError(err instanceof Error ? err.message : 'Could not save source.');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-[#111827] border border-slate-800 rounded-xl shadow-2xl my-auto max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              {editingSource ? 'Edit Monitoring Source' : 'Visual Source & Rule Builder'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Test any permitted public URL, inspect detected selectors, and preview extracted rows before monitoring.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="overflow-y-auto px-6 py-5 space-y-6">
          {!editingSource && templates.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-slate-400">
                  Safe Public Starter Configurations (Optional)
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900/70 text-slate-300 hover:border-sky-500/60 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                    <span>{tpl.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg border border-rose-500/40 bg-rose-950/30 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Source Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sony WH-1000XM5 Price Monitor"
                className="w-full px-3.5 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Module</label>
                <select
                  value={moduleSlug}
                  onChange={(e) => setModuleSlug(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  {MODULE_OPTIONS.map((m) => (
                    <option key={m.slug} value={m.slug}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Source Type</label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as SourceType)}
                  className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  <option value="html">Public HTML Page</option>
                  <option value="rss">RSS Feed</option>
                  <option value="atom">Atom Feed</option>
                  <option value="json">Public JSON Endpoint</option>
                  <option value="api">Authorized API</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Target Public URL</label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/product-or-feed"
                className="flex-1 px-3.5 py-2 text-sm font-mono-tabular bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500"
                required
              />
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-sky-500/50 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                <span>{testing ? 'Inspecting...' : 'Test & Inspect URL'}</span>
              </button>
            </div>
            <div className="flex items-center justify-between mt-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={respectRobots}
                  onChange={(e) => setRespectRobots(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-sky-500"
                />
                <span>Enforce robots.txt & responsible rate throttling</span>
              </label>
              <span className="text-xs text-slate-500">All requests validated server-side against SSRF</span>
            </div>
          </div>

          {/* Visual Inspection Results */}
          {inspection && (
            <div className="p-4 rounded-lg border border-slate-800 bg-[#0B0F17] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="text-xs text-slate-300 space-x-2">
                  <span className="text-emerald-400 font-medium">HTTP {inspection.httpStatus}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{inspection.elapsedMs}ms</span>
                  <span aria-hidden="true">·</span>
                  <span>Detected: {inspection.inspection.detectedType.toUpperCase()}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 truncate max-w-[260px]">
                    {inspection.inspection.pageTitle}
                  </span>
                  <button
                    type="button"
                    onClick={handleAiSuggestRules}
                    disabled={aiSuggesting}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {aiSuggesting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Bot className="w-3.5 h-3.5" />
                    )}
                    <span>{aiSuggesting ? 'Analyzing...' : 'AI Suggest Rules'}</span>
                  </button>
                </div>
              </div>

              {aiRationale && (
                <div className="p-2.5 rounded border border-sky-500/40 bg-sky-950/20 text-xs text-sky-200">
                  AI Recommendation: {aiRationale}
                </div>
              )}

              {aiNotice && (
                <div className="p-2.5 rounded border border-slate-700 bg-slate-900/70 text-xs text-slate-300">
                  {aiNotice}
                </div>
              )}

              {inspection.inspection.detectedFeeds.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-sky-300 mb-1.5">
                    Official Feeds Discovered on This Page (Recommended)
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
                        className="px-2.5 py-1 text-xs rounded border border-sky-500/40 text-sky-300 hover:bg-sky-500/10"
                      >
                        Use {f.type.toUpperCase()}: {f.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {inspection.inspection.suggestedItemSelectors.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-300 mb-1.5">
                    Detected Repeating List Containers (Click to Apply)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {inspection.inspection.suggestedItemSelectors.map((c, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setItemSelector(c.selector)}
                        className="px-2.5 py-1 text-xs font-mono-tabular rounded border border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-500"
                      >
                        {c.selector} ({c.count} items)
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {inspection.inspection.detectedPriceCandidates.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-300 mb-1.5">
                    Detected Price Elements (Click to Map Price Field)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {inspection.inspection.detectedPriceCandidates.map((p, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setFields((prev) => {
                            const withoutPrice = prev.filter((r) => r.field !== 'price');
                            return [...withoutPrice, { field: 'price', selector: p.selector, attribute: 'text' }];
                          });
                        }}
                        className="px-2.5 py-1 text-xs font-mono-tabular rounded border border-emerald-500/40 bg-emerald-950/20 text-emerald-300 hover:bg-emerald-950/40"
                      >
                        {p.selector} → {p.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {inspection.inspection.warnings.length > 0 && (
                <div className="text-xs text-amber-300 space-y-1">
                  {inspection.inspection.warnings.map((w, i) => (
                    <div key={i}>Warning: {w}</div>
                  ))}
                </div>
              )}

              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-2">
                  <Eye className="w-3.5 h-3.5 text-sky-400" />
                  <span>Live Extracted Preview ({inspection.inspection.previewRecords.length} record(s))</span>
                </div>
                {inspection.inspection.previewRecords.length === 0 ? (
                  <p className="text-xs text-slate-500">No records matched the current selectors yet.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-800 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="px-3 py-2 font-medium">Title</th>
                          <th className="px-3 py-2 font-medium">Price</th>
                          <th className="px-3 py-2 font-medium">Availability</th>
                          <th className="px-3 py-2 font-medium">Summary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {inspection.inspection.previewRecords.slice(0, 6).map((rec, i) => (
                          <tr key={i} className="hover:bg-slate-900/40">
                            <td className="px-3 py-2 text-slate-200 max-w-xs truncate">{rec.title}</td>
                            <td className="px-3 py-2 font-mono-tabular text-emerald-400 whitespace-nowrap">
                              {rec.price_numeric !== null ? `${rec.currency || 'USD'} ${rec.price_numeric.toFixed(2)}` : '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-400 whitespace-nowrap">{rec.availability || '—'}</td>
                            <td className="px-3 py-2 text-slate-400 max-w-sm truncate">{rec.summary || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Extraction Rule Builder */}
          {(sourceType === 'html' || sourceType === 'json' || sourceType === 'api') && (
            <div className="space-y-3 border-t border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-200">Extraction Rules</h3>
                  <p className="text-xs text-slate-400">
                    Define safe CSS selectors or JSON paths for fields to extract on every run.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addFieldRule}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Field</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {sourceType === 'html' ? (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Repeating Item Selector (optional, for lists/grids)
                    </label>
                    <input
                      type="text"
                      value={itemSelector}
                      onChange={(e) => setItemSelector(e.target.value)}
                      placeholder="e.g. article.product_pod or .job-card"
                      className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">JSON Items Array Path (optional)</label>
                    <input
                      type="text"
                      value={itemsPath}
                      onChange={(e) => setItemsPath(e.target.value)}
                      placeholder="e.g. data.results"
                      className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Ignored CSS Selectors (comma-separated, reduces noise)
                  </label>
                  <input
                    type="text"
                    value={ignoredSelectors}
                    onChange={(e) => setIgnoredSelectors(e.target.value)}
                    placeholder="e.g. .ad-banner, .timestamp, footer"
                    className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {fields.map((rule, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={rule.field}
                      onChange={(e) => updateFieldRule(idx, { field: e.target.value })}
                      placeholder="Field (e.g. price)"
                      className="col-span-3 px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                    />
                    <input
                      type="text"
                      value={rule.selector}
                      onChange={(e) => updateFieldRule(idx, { selector: e.target.value })}
                      placeholder={sourceType === 'html' ? 'CSS selector (e.g. .price_color)' : 'JSON dot path'}
                      className="col-span-6 px-2.5 py-1.5 text-xs font-mono-tabular bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                    />
                    <select
                      value={rule.attribute || 'text'}
                      onChange={(e) => updateFieldRule(idx, { attribute: e.target.value })}
                      className="col-span-2 px-2 py-1.5 text-xs bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                    >
                      <option value="text">Text</option>
                      <option value="href">Link URL</option>
                      <option value="src">Image URL</option>
                      <option value="content">Meta content</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeFieldRule(idx)}
                      aria-label="Remove field rule"
                      className="col-span-1 flex justify-center p-1.5 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Schedule & Monitoring Conditions */}
          {!editingSource && (
            <div className="space-y-3 border-t border-slate-800 pt-4">
              <h3 className="text-sm font-semibold text-slate-200">Schedule & Alert Conditions</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Collection Interval</label>
                  <select
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                  >
                    {INTERVAL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Alert if Price Falls Below ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={priceBelow}
                    onChange={(e) => setPriceBelow(e.target.value)}
                    placeholder="Optional e.g. 450"
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Min Price Drop (%)</label>
                  <input
                    type="number"
                    step="1"
                    value={minDropPct}
                    onChange={(e) => setMinDropPct(e.target.value)}
                    placeholder="Optional e.g. 10"
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Keyword Filter (comma-separated, optional)
                  </label>
                  <input
                    type="text"
                    value={keywordMatch}
                    onChange={(e) => setKeywordMatch(e.target.value)}
                    placeholder="e.g. python, remote, fastapi"
                    className="w-full px-3 py-2 text-xs bg-[#0B0F17] border border-slate-700 rounded-lg text-slate-200"
                  />
                </div>
                <div className="flex items-end gap-5 pb-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alertOnNew}
                      onChange={(e) => setAlertOnNew(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-900"
                    />
                    <span>Notify on new items</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alertOnChange}
                      onChange={(e) => setAlertOnChange(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-900"
                    />
                    <span>Notify on changes</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-slate-100 rounded-lg border border-slate-700 hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingSource ? 'Save Changes' : 'Save & Start Monitoring'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
