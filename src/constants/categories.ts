import type { SourceType } from '../types/omniradar';

export type CategoryAlertMode = 'price' | 'salary' | 'content';

export type CategoryGroupLabel =
  | 'Shopping, Prices & Markets'
  | 'Jobs & Career'
  | 'News, Updates & Everything Else';

export interface CategoryDefinition {
  slug: string;
  label: string;
  description: string;
  group: CategoryGroupLabel;
  alertMode: CategoryAlertMode;
  viewType: 'price' | 'changes' | 'list';
}

export const CATEGORIES: CategoryDefinition[] = [
  // Shopping, Prices & Markets
  {
    slug: 'price_tracker',
    label: 'Price Drops',
    description: 'Keep an eye on store product prices, stock status, and price history over time.',
    group: 'Shopping, Prices & Markets',
    alertMode: 'price',
    viewType: 'price',
  },
  {
    slug: 'deals_coupons',
    label: 'Deals & Coupons',
    description: 'Watch clearance shelves, promo boards, and daily deal pages before discounts expire.',
    group: 'Shopping, Prices & Markets',
    alertMode: 'price',
    viewType: 'price',
  },
  {
    slug: 'stock_availability',
    label: 'Back in Stock',
    description: 'Get notified the moment sold-out products or restock pages become available again.',
    group: 'Shopping, Prices & Markets',
    alertMode: 'price',
    viewType: 'price',
  },
  {
    slug: 'real_estate',
    label: 'Homes & Rentals',
    description: 'Follow apartment listings, home sales, and rent or asking-price drops.',
    group: 'Shopping, Prices & Markets',
    alertMode: 'price',
    viewType: 'list',
  },
  {
    slug: 'crypto_stocks',
    label: 'Crypto & Markets',
    description: 'Watch public market tickers, rate tables, and token or asset price pages.',
    group: 'Shopping, Prices & Markets',
    alertMode: 'price',
    viewType: 'price',
  },
  {
    slug: 'travel_flights',
    label: 'Travel & Fares',
    description: 'Track public flight deal pages, hotel promos, and vacation fare changes.',
    group: 'Shopping, Prices & Markets',
    alertMode: 'price',
    viewType: 'price',
  },
  {
    slug: 'competitor_monitor',
    label: 'Competitors',
    description: 'Keep an eye on product launches, pricing updates, and announcements.',
    group: 'Shopping, Prices & Markets',
    alertMode: 'price',
    viewType: 'changes',
  },

  // Jobs & Career
  {
    slug: 'job_monitor',
    label: 'Job Openings',
    description: 'Collect new job posts from public career boards matching your target salary.',
    group: 'Jobs & Career',
    alertMode: 'salary',
    viewType: 'list',
  },
  {
    slug: 'freelance_gigs',
    label: 'Freelance & Gigs',
    description: 'Spot new contract projects, consulting boards, and remote freelance openings.',
    group: 'Jobs & Career',
    alertMode: 'salary',
    viewType: 'list',
  },

  // News, Updates & Everything Else
  {
    slug: 'news_aggregator',
    label: 'News & Blogs',
    description: 'Read clean updates from your favorite news sites and blogs in one place.',
    group: 'News, Updates & Everything Else',
    alertMode: 'content',
    viewType: 'list',
  },
  {
    slug: 'website_changes',
    label: 'Page Changes',
    description: 'See clear side-by-side differences whenever a page updates.',
    group: 'News, Updates & Everything Else',
    alertMode: 'content',
    viewType: 'changes',
  },
  {
    slug: 'software_releases',
    label: 'Software Updates',
    description: 'Track public app changelogs, version tags, and GitHub release notes.',
    group: 'News, Updates & Everything Else',
    alertMode: 'content',
    viewType: 'changes',
  },
  {
    slug: 'research_monitor',
    label: 'Research Papers',
    description: 'Follow new open-access studies, summaries, and scientific articles.',
    group: 'News, Updates & Everything Else',
    alertMode: 'content',
    viewType: 'list',
  },
  {
    slug: 'social_monitor',
    label: 'Discussions',
    description: 'Keep up with public community boards and trending topic threads.',
    group: 'News, Updates & Everything Else',
    alertMode: 'content',
    viewType: 'list',
  },
  {
    slug: 'events_tickets',
    label: 'Events & Tickets',
    description: 'Watch public event calendars, conferences, concerts, and seat openings.',
    group: 'News, Updates & Everything Else',
    alertMode: 'content',
    viewType: 'list',
  },
  {
    slug: 'gov_legal',
    label: 'Grants & Public Notices',
    description: 'Follow scholarships, research grants, policy changes, and official public notices.',
    group: 'News, Updates & Everything Else',
    alertMode: 'content',
    viewType: 'list',
  },
  {
    slug: 'custom_monitor',
    label: 'Custom Watchers',
    description: 'Watch any public store page, table, sitemap, blog, or feed your own way.',
    group: 'News, Updates & Everything Else',
    alertMode: 'content',
    viewType: 'list',
  },
];

export const CATEGORY_LABELS: Record<string, string> = {
  ...Object.fromEntries(CATEGORIES.map((c) => [c.slug, c.label])),
  dataset_builder: 'Saved Data',
};

export const CATEGORY_GROUPS: CategoryGroupLabel[] = [
  'Shopping, Prices & Markets',
  'Jobs & Career',
  'News, Updates & Everything Else',
];

export interface SourceTypeOption {
  value: SourceType;
  label: string;
  group: 'Smart & Web Pages' | 'Feeds & Structured Data';
  hint: string;
}

export const SOURCE_TYPE_OPTIONS: SourceTypeOption[] = [
  {
    value: 'auto',
    label: 'Automatic (Recommended)',
    group: 'Smart & Web Pages',
    hint: 'Automatically detects products, lists, tables, or feeds for you.',
  },
  {
    value: 'html',
    label: 'Single Web Page',
    group: 'Smart & Web Pages',
    hint: 'Best for one specific product page, article, or detail link.',
  },
  {
    value: 'html_list',
    label: 'Product or Listing Grid',
    group: 'Smart & Web Pages',
    hint: 'Reads multiple cards in a shop catalog, job board, or listing search.',
  },
  {
    value: 'html_table',
    label: 'Table or Directory Page',
    group: 'Smart & Web Pages',
    hint: 'Reads rows and columns cleanly from prices, rates, or schedules in a table.',
  },
  {
    value: 'browser',
    label: 'Modern App-Style Page',
    group: 'Smart & Web Pages',
    hint: 'Reads rich embedded data (JSON-LD & page state) on dynamic websites.',
  },
  {
    value: 'rss',
    label: 'RSS News Feed',
    group: 'Feeds & Structured Data',
    hint: 'Fast, reliable reader for blogs, news outlets, and job RSS links.',
  },
  {
    value: 'atom',
    label: 'Atom Feed',
    group: 'Feeds & Structured Data',
    hint: 'Ideal for GitHub releases, arXiv research, and technical feeds.',
  },
  {
    value: 'sitemap',
    label: 'Sitemap Index (XML)',
    group: 'Feeds & Structured Data',
    hint: 'Watches XML sitemaps to spot newly published pages right away.',
  },
  {
    value: 'json',
    label: 'Structured Data (JSON)',
    group: 'Feeds & Structured Data',
    hint: 'Reads clean JSON data feeds directly without HTML clutter.',
  },
  {
    value: 'api',
    label: 'Open Data API',
    group: 'Feeds & Structured Data',
    hint: 'Connects to public API endpoints returning lists or updates.',
  },
];

export function friendlySourceType(sourceType: string): string {
  const found = SOURCE_TYPE_OPTIONS.find((o) => o.value === sourceType);
  if (found) return found.label.replace(' (Recommended)', '');
  return sourceType.toUpperCase();
}

export function getCategoryAlertMode(moduleSlug: string, url = ''): CategoryAlertMode {
  const match = CATEGORIES.find((c) => c.slug === moduleSlug);
  if (match && moduleSlug !== 'custom_monitor') {
    return match.alertMode;
  }
  const lowerUrl = url.toLowerCase();
  if (/\b(jobs?|careers?|hiring|vacanc(y|ies)|greenhouse\.io|lever\.co|workable|indeed|linkedin\.com\/jobs)\b/.test(lowerUrl)) {
    return 'salary';
  }
  if (/\b(shop|store|product|products|catalogue|dp\/|deals|sale|price|flights?|hotels?|real-estate|homes)\b/.test(lowerUrl)) {
    return 'price';
  }
  return 'content';
}

export function detectSuggestionFromUrl(rawUrl: string): { moduleSlug?: string; sourceType?: SourceType } {
  const u = rawUrl.trim().toLowerCase();
  if (!u) return {};

  let sourceType: SourceType | undefined;
  if (/sitemap.*\.xml|\.xml$/.test(u) && u.includes('sitemap')) sourceType = 'sitemap';
  else if (/\.atom$|releases\.atom/.test(u)) sourceType = 'atom';
  else if (/(\/rss|\/feed|\.rss)(\/|\?|$)/.test(u)) sourceType = 'rss';
  else if (/\.json(\?|$)/.test(u)) sourceType = 'json';

  let moduleSlug: string | undefined;
  if (/\b(jobs?|careers?|hiring|vacanc(y|ies)|greenhouse\.io|lever\.co|workable)\b/.test(u)) {
    moduleSlug = 'job_monitor';
  } else if (/\b(freelance|gigs?|contracts?)\b/.test(u)) {
    moduleSlug = 'freelance_gigs';
  } else if (/\b(releases\.atom|changelog|releases)\b/.test(u)) {
    moduleSlug = 'software_releases';
  } else if (/\b(arxiv\.org|biorxiv|medrxiv|research)\b/.test(u)) {
    moduleSlug = 'research_monitor';
  } else if (/\b(deals?|coupons?|promo|clearance)\b/.test(u)) {
    moduleSlug = 'deals_coupons';
  } else if (/\b(real-?estate|zillow|redfin|realtor|apartments?|rentals?)\b/.test(u)) {
    moduleSlug = 'real_estate';
  } else if (/\b(crypto|bitcoin|coinmarketcap|coingecko|stocks?|finance)\b/.test(u)) {
    moduleSlug = 'crypto_stocks';
  } else if (/\b(flights?|hotels?|airbnb|booking\.com|kayak|fares?)\b/.test(u)) {
    moduleSlug = 'travel_flights';
  } else if (/\b(shop|store|product|products|catalogue|books\.toscrape|\/dp\/)\b/.test(u)) {
    moduleSlug = 'price_tracker';
  } else if (/\b(hnrss|reddit|news|blog)\b/.test(u)) {
    moduleSlug = 'news_aggregator';
  }

  return { moduleSlug, sourceType };
}
