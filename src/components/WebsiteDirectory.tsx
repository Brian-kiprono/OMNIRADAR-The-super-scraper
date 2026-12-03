import { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  Globe,
  GraduationCap,
  Loader2,
  Newspaper,
  Play,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS, friendlySourceType } from '../constants/categories';
import type { StarterTemplate } from '../types/omniradar';

interface WebsiteDirectoryProps {
  templates: StarterTemplate[];
  watchedUrls?: Set<string>;
  onWatchTemplate: (tpl: StarterTemplate) => void | Promise<void>;
  onCustomizeTemplate?: (tpl: StarterTemplate) => void;
  watchingId?: string | null;
  compact?: boolean;
  primaryButtonLabel?: string;
}

const GROUP_ORDER = [
  'All Websites',
  'Jobs & Career',
  'Scholarships & Grants',
  'Tech & AI',
  'News & World',
  'Research & Science',
  'Shopping & Deals',
  'Finance & Markets',
  'Software Updates',
];

function groupIcon(groupName: string) {
  switch (groupName) {
    case 'Jobs & Career':
      return Briefcase;
    case 'Scholarships & Grants':
      return GraduationCap;
    case 'Shopping & Deals':
      return Tag;
    case 'Finance & Markets':
      return TrendingUp;
    case 'Software Updates':
      return Wrench;
    case 'News & World':
    case 'Tech & AI':
    case 'Research & Science':
      return Newspaper;
    default:
      return Globe;
  }
}

function getTemplateGroup(tpl: StarterTemplate): string {
  if (tpl.category_group) return tpl.category_group;
  if (tpl.module_slug === 'job_monitor' || tpl.module_slug === 'freelance_gigs') return 'Jobs & Career';
  if (tpl.module_slug === 'gov_legal') return 'Scholarships & Grants';
  if (tpl.module_slug === 'price_tracker' || tpl.module_slug === 'deals_coupons') return 'Shopping & Deals';
  if (tpl.module_slug === 'crypto_stocks') return 'Finance & Markets';
  if (tpl.module_slug === 'software_releases') return 'Software Updates';
  if (tpl.module_slug === 'research_monitor') return 'Research & Science';
  return 'Tech & AI';
}

function domainFromUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function WebsiteDirectory({
  templates,
  watchedUrls,
  onWatchTemplate,
  onCustomizeTemplate,
  watchingId = null,
  compact = false,
  primaryButtonLabel = 'Watch This Website',
}: WebsiteDirectoryProps) {
  const [search, setSearch] = useState('');
  const [activeGroup, setActiveGroup] = useState('All Websites');
  const [selectedId, setSelectedId] = useState<string | null>(() => templates[0]?.id ?? null);
  const [showAllRows, setShowAllRows] = useState(false);

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = { 'All Websites': templates.length };
    for (const tpl of templates) {
      const grp = getTemplateGroup(tpl);
      counts[grp] = (counts[grp] || 0) + 1;
    }
    return counts;
  }, [templates]);

  const availableGroups = useMemo(
    () => GROUP_ORDER.filter((g) => g === 'All Websites' || (groupCounts[g] || 0) > 0),
    [groupCounts]
  );

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      const grp = getTemplateGroup(tpl);
      if (activeGroup !== 'All Websites' && grp !== activeGroup) return false;
      if (!q) return true;
      const catLabel = CATEGORY_LABELS[tpl.module_slug] || tpl.module_slug;
      const haystack = [
        tpl.name,
        tpl.description,
        tpl.url,
        tpl.scrapes_what || '',
        grp,
        catLabel,
        ...(tpl.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).every((token) => haystack.includes(token));
    });
  }, [templates, activeGroup, search]);

  const selectedTemplate = useMemo(() => {
    if (filteredTemplates.length === 0) return null;
    return filteredTemplates.find((t) => t.id === selectedId) || filteredTemplates[0];
  }, [filteredTemplates, selectedId]);

  const defaultVisibleLimit = compact ? 8 : 18;
  const isSearchingOrFiltered = Boolean(search.trim()) || activeGroup !== 'All Websites';
  const visibleTemplates =
    showAllRows || isSearchingOrFiltered
      ? filteredTemplates
      : filteredTemplates.slice(0, defaultVisibleLimit);

  if (templates.length === 0) return null;

  return (
    <div className="space-y-4" data-testid="website-directory">
      {/* Search Bar + Quick Topics */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${templates.length} websites & job boards (e.g. "remote jobs", "python", "scholarships", "crypto", "deals")...`}
            aria-label="Search websites directory"
            className="w-full pl-10 pr-9 py-2.5 text-sm bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500 transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear directory search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setActiveGroup(activeGroup === 'Jobs & Career' ? 'All Websites' : 'Jobs & Career')}
          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
            activeGroup === 'Jobs & Career'
              ? 'border-sky-500 bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-400'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>All Job Boards ({groupCounts['Jobs & Career'] || 0})</span>
        </button>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Website directory categories">
        {availableGroups.map((group) => {
          const isActive = activeGroup === group;
          const Icon = groupIcon(group);
          return (
            <button
              key={group}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveGroup(group)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1522] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{group}</span>
              <span className="font-mono-tabular opacity-75">({groupCounts[group] || 0})</span>
            </button>
          );
        })}
      </div>

      {/* Selected Website Action Bar */}
      {selectedTemplate && (
        <div
          data-testid="selected-website-bar"
          className="p-4 rounded-xl border border-sky-200 dark:border-sky-500/40 bg-sky-50/70 dark:bg-sky-950/20 flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-sky-700 dark:text-sky-300 font-medium">
              <span>Selected Website</span>
              <span aria-hidden="true">·</span>
              <span>{getTemplateGroup(selectedTemplate)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{domainFromUrl(selectedTemplate.url)}</span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {selectedTemplate.name}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
              {selectedTemplate.scrapes_what
                ? `Reads automatically: ${selectedTemplate.scrapes_what}`
                : selectedTemplate.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onCustomizeTemplate && (
              <button
                type="button"
                onClick={() => onCustomizeTemplate(selectedTemplate)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Set Rules First</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void onWatchTemplate(selectedTemplate)}
              disabled={watchingId === selectedTemplate.id}
              data-testid="watch-selected-website-btn"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {watchingId === selectedTemplate.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>
                {watchingId === selectedTemplate.id ? 'Adding & Reading...' : primaryButtonLabel}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Searchable Selectable Grid */}
      {filteredTemplates.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No preset website matched "{search}"
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            You can clear the search box or paste any public website link directly into the bar above — OMNIRADAR reads any site!
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setActiveGroup('All Websites');
            }}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
          >
            Show All Websites ({templates.length})
          </button>
        </div>
      ) : (
        <>
          <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'} gap-3`}>
            {visibleTemplates.map((tpl) => {
              const isSelected = selectedTemplate?.id === tpl.id;
              const isAlreadyWatched = watchedUrls?.has(tpl.url) ?? false;
              const grp = getTemplateGroup(tpl);

              return (
                <div
                  key={tpl.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedId(tpl.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(tpl.id);
                    }
                  }}
                  aria-pressed={isSelected}
                  data-testid={`directory-site-${tpl.id}`}
                  className={`text-left p-3.5 rounded-xl border transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2.5 ${
                    isSelected
                      ? 'border-sky-500 ring-2 ring-sky-500/15 bg-white dark:bg-[#121D2E] shadow-xs'
                      : 'border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B111B] hover:border-sky-300 dark:hover:border-sky-600/60 hover:bg-white dark:hover:bg-slate-900/60'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-1">
                        {tpl.name}
                      </span>
                      {isSelected ? (
                        <Check className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5 opacity-80" />
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      <span>{grp}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{friendlySourceType(tpl.source_type)}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400 truncate">
                      {isAlreadyWatched ? 'Already watched' : tpl.scrapes_what || domainFromUrl(tpl.url)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(tpl.id);
                        void onWatchTemplate(tpl);
                      }}
                      disabled={watchingId === tpl.id}
                      className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 text-white dark:text-slate-950'
                          : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-400'
                      }`}
                    >
                      {watchingId === tpl.id ? 'Adding...' : 'Watch Website'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {!isSearchingOrFiltered && filteredTemplates.length > defaultVisibleLimit && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowAllRows((v) => !v)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {showAllRows
                  ? `Show Fewer Websites (${defaultVisibleLimit})`
                  : `Show All ${filteredTemplates.length} Websites & Job Boards`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
