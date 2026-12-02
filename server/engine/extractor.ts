import * as cheerio from 'cheerio';
import { XMLParser } from 'fast-xml-parser';
import { cleanText, normalizeTimestamp, normalizeUrl, parsePriceValue } from './normalizer.ts';

export interface FieldRule {
  field: string;
  selector: string;
  attribute?: 'text' | 'href' | 'src' | 'content' | 'html' | string;
  required?: boolean;
}

export interface ExtractionConfig {
  mode?: 'auto' | 'html_single' | 'html_list' | 'rss' | 'atom' | 'json';
  item_selector?: string;
  items_path?: string;
  fields?: FieldRule[];
  ignored_selectors?: string[];
  keyword_filter?: string;
}

export interface ExtractedRecord {
  title: string;
  summary: string;
  url: string;
  guid?: string;
  price_numeric: number | null;
  currency: string | null;
  availability: string | null;
  author: string | null;
  location: string | null;
  published_at: string | null;
  image_url: string | null;
  fields: Record<string, string>;
  raw_excerpt: string;
}

export interface ExtractionResult {
  records: ExtractedRecord[];
  detectedType: string;
  warnings: string[];
}

export interface PageInspectionResult {
  pageTitle: string;
  metaDescription: string;
  detectedType: string;
  detectedFeeds: Array<{ title: string; url: string; type: string }>;
  suggestedItemSelectors: Array<{ selector: string; count: number; sampleTitle: string }>;
  detectedPriceCandidates: Array<{ selector: string; text: string; numeric: number | null }>;
  headings: string[];
  linksCount: number;
  tablesCount: number;
  previewRecords: ExtractedRecord[];
  warnings: string[];
}

function getByDotPath(obj: unknown, pathExpr: string): unknown {
  if (!pathExpr || obj === null || obj === undefined) return undefined;
  const parts = pathExpr.split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      const idx = Number(part);
      cur = Number.isInteger(idx) ? cur[idx] : undefined;
    } else if (typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function extractCheerioField(
  $: cheerio.CheerioAPI,
  scope: cheerio.Cheerio<any>,
  rule: FieldRule,
  baseUrl: string
): string {
  if (!rule.selector) return '';
  const el = rule.selector === ':self' ? scope : scope.find(rule.selector).first();
  if (!el || el.length === 0) return '';

  const attr = rule.attribute || 'text';
  let value = '';
  if (attr === 'text') {
    value = el.text();
  } else if (attr === 'html') {
    value = el.html() || '';
  } else if (attr === 'href' || attr === 'src') {
    const rawAttr = el.attr(attr) || '';
    value = rawAttr ? normalizeUrl(rawAttr, baseUrl) || rawAttr : '';
  } else {
    value = el.attr(attr) || '';
  }
  return cleanText(value);
}

function buildDefaultHtmlRules(moduleSlug: string): FieldRule[] {
  if (moduleSlug === 'price_tracker' || moduleSlug === 'competitor_monitor') {
    return [
      { field: 'title', selector: 'h1, .product_main h1, [itemprop="name"], title', attribute: 'text' },
      { field: 'price', selector: '[itemprop="price"], .price_color, .price, [data-price]', attribute: 'text' },
      { field: 'availability', selector: '.availability, .instock, [itemprop="availability"]', attribute: 'text' },
      { field: 'image', selector: '.item.active img, [itemprop="image"], main img, img', attribute: 'src' },
    ];
  }
  if (moduleSlug === 'job_monitor') {
    return [
      { field: 'title', selector: 'h1, h2, h3, a', attribute: 'text' },
      { field: 'employer', selector: '.company, .employer, [data-company]', attribute: 'text' },
      { field: 'location', selector: '.location, [data-location]', attribute: 'text' },
      { field: 'url', selector: 'a', attribute: 'href' },
    ];
  }
  return [
    { field: 'title', selector: 'h1, h2, title', attribute: 'text' },
    { field: 'summary', selector: 'meta[name="description"]', attribute: 'content' },
    { field: 'content', selector: 'main, article, body', attribute: 'text' },
  ];
}

function extractJsonLdSignals($: cheerio.CheerioAPI): {
  title?: string;
  description?: string;
  price?: string;
  currency?: string;
  availability?: string;
  image?: string;
  author?: string;
  location?: string;
  published_at?: string;
} {
  const out: {
    title?: string;
    description?: string;
    price?: string;
    currency?: string;
    availability?: string;
    image?: string;
    author?: string;
    location?: string;
    published_at?: string;
  } = {};

  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (Array.isArray(obj['@graph'])) {
      visit(obj['@graph']);
    }
    if (!out.title && typeof obj.name === 'string') out.title = cleanText(obj.name);
    if (!out.title && typeof obj.headline === 'string') out.title = cleanText(obj.headline);
    if (!out.title && typeof obj.title === 'string') out.title = cleanText(obj.title);
    if (!out.description && typeof obj.description === 'string') {
      out.description = cleanText(obj.description).slice(0, 400);
    }
    if (!out.published_at && typeof obj.datePublished === 'string') {
      out.published_at = obj.datePublished;
    }
    if (!out.image) {
      if (typeof obj.image === 'string') out.image = obj.image;
      else if (Array.isArray(obj.image) && typeof obj.image[0] === 'string') out.image = obj.image[0];
      else if (obj.image && typeof obj.image === 'object' && typeof (obj.image as any).url === 'string') {
        out.image = (obj.image as any).url;
      }
    }
    if (!out.author && obj.author) {
      if (typeof obj.author === 'string') out.author = cleanText(obj.author);
      else if (typeof (obj.author as any).name === 'string') out.author = cleanText((obj.author as any).name);
    }
    if (!out.author && obj.hiringOrganization && typeof (obj.hiringOrganization as any).name === 'string') {
      out.author = cleanText((obj.hiringOrganization as any).name);
    }
    if (!out.location && obj.jobLocation && typeof (obj.jobLocation as any).address === 'object') {
      const addr = (obj.jobLocation as any).address;
      const locParts = [addr?.addressLocality, addr?.addressRegion, addr?.addressCountry].filter(Boolean);
      if (locParts.length > 0) out.location = cleanText(locParts.join(', '));
    }
    const offers = obj.offers;
    if (offers) {
      const firstOffer = Array.isArray(offers) ? offers[0] : offers;
      if (firstOffer && typeof firstOffer === 'object') {
        const fo = firstOffer as Record<string, unknown>;
        if (!out.price && (fo.price !== undefined || fo.lowPrice !== undefined)) {
          const cur = typeof fo.priceCurrency === 'string' ? `${fo.priceCurrency} ` : '';
          out.price = `${cur}${fo.price ?? fo.lowPrice}`;
          if (typeof fo.priceCurrency === 'string') out.currency = fo.priceCurrency;
        }
        if (!out.availability && typeof fo.availability === 'string') {
          out.availability = fo.availability.replace(/^https?:\/\/schema\.org\//i, '').replace(/([A-Z])/g, ' $1').trim();
        }
      }
    }
  };

  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text();
    if (!raw) return;
    try {
      visit(JSON.parse(raw));
    } catch {
      // ignore malformed third-party JSON-LD
    }
  });

  return out;
}

export function extractFromHtml(
  html: string,
  baseUrl: string,
  sourceType: string,
  moduleSlug: string,
  cfg: ExtractionConfig = {}
): ExtractionResult {
  const $ = cheerio.load(html);
  const warnings: string[] = [];

  // Extract structured JSON-LD & OpenGraph signals BEFORE stripping scripts
  const jsonLd = extractJsonLdSignals($);
  const ogTitle = cleanText($('meta[property="og:title"]').attr('content') || $('meta[name="twitter:title"]').attr('content'));
  const ogDesc = cleanText($('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content'));
  const ogImage = cleanText($('meta[property="og:image"]').attr('content'));
  const ogPrice = cleanText(
    $('meta[property="product:price:amount"]').attr('content') ||
      $('meta[property="og:price:amount"]').attr('content')
  );
  const ogCurrency = cleanText(
    $('meta[property="product:price:currency"]').attr('content') ||
      $('meta[property="og:price:currency"]').attr('content')
  );
  const ogPublished = cleanText($('meta[property="article:published_time"]').attr('content'));

  let nextDataText = '';
  const nextRaw = $('script#__NEXT_DATA__').contents().text();
  if (nextRaw && nextRaw.length < 300_000) {
    try {
      const parsedNext = JSON.parse(nextRaw);
      const props = parsedNext?.props?.pageProps;
      if (props && typeof props === 'object') {
        nextDataText = cleanText(JSON.stringify(props).replace(/[{}"[\]]/g, ' ')).slice(0, 600);
      }
    } catch {
      // ignore
    }
  }

  // Strip ignored selectors and non-content noise
  $('script, style, noscript, svg').remove();
  for (const ignored of cfg.ignored_selectors || []) {
    if (ignored.trim()) {
      try {
        $(ignored).remove();
      } catch {
        warnings.push(`Ignored invalid selector "${ignored}".`);
      }
    }
  }

  const rules = cfg.fields && cfg.fields.length > 0 ? cfg.fields : buildDefaultHtmlRules(moduleSlug);
  const records: ExtractedRecord[] = [];

  if (cfg.item_selector && cfg.item_selector.trim()) {
    let nodes: cheerio.Cheerio<any>;
    try {
      nodes = $(cfg.item_selector);
    } catch {
      return {
        records: [],
        detectedType: 'html',
        warnings: [`Invalid CSS selector for item container: "${cfg.item_selector}".`],
      };
    }

    if (nodes.length === 0) {
      warnings.push(`Container selector "${cfg.item_selector}" matched 0 elements on this page.`);
    }

    nodes.slice(0, 100).each((_, node) => {
      const scope = $(node);
      const fieldMap: Record<string, string> = {};
      for (const rule of rules) {
        try {
          fieldMap[rule.field] = extractCheerioField($, scope, rule, baseUrl);
        } catch {
          warnings.push(`Invalid selector "${rule.selector}" for field "${rule.field}".`);
        }
      }

      const rawPrice =
        fieldMap.price ||
        (cleanText(scope.text()).match(/([$£€₹]\s*[0-9]{1,5}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/)?.[1] ?? '');
      const parsedPrice = parsePriceValue(rawPrice);
      const itemUrl =
        normalizeUrl(fieldMap.url || scope.find('a').first().attr('href') || baseUrl, baseUrl) || baseUrl;
      const rawImg = fieldMap.image || scope.find('img').first().attr('src') || '';
      const itemImage = rawImg ? normalizeUrl(rawImg, baseUrl) || rawImg : null;
      const title =
        fieldMap.title ||
        cleanText(scope.find('h1, h2, h3, a').first().text()) ||
        cleanText(scope.text()).slice(0, 90);

      if (!title && Object.values(fieldMap).every((v) => !v)) {
        return;
      }

      records.push({
        title: title || 'Untitled item',
        summary: fieldMap.summary || cleanText(fieldMap.content || scope.text()).slice(0, 320),
        url: itemUrl,
        price_numeric: parsedPrice.numeric,
        currency: parsedPrice.currency,
        availability: fieldMap.availability || null,
        author: fieldMap.author || null,
        location: fieldMap.location || null,
        published_at: normalizeTimestamp(fieldMap.published_at),
        image_url: itemImage,
        fields: fieldMap,
        raw_excerpt: cleanText(scope.text()).slice(0, 600),
      });
    });
  } else {
    if (sourceType === 'auto' && (!cfg.fields || cfg.fields.length === 0)) {
      const autoCardSelectors = [
        '.product_pod',
        '[data-component="product"]',
        'article',
        '.job-listing',
        '.posting',
        'tr.athing',
        'li.item',
      ];
      for (const sel of autoCardSelectors) {
        const matched = $(sel);
        if (matched.length >= 3) {
          return extractFromHtml(html, baseUrl, 'html', moduleSlug, {
            ...cfg,
            item_selector: sel,
          });
        }
      }
    }
    // Single-page extraction
    const fieldMap: Record<string, string> = {};
    const rootScope = $('html');
    for (const rule of rules) {
      try {
        let val = extractCheerioField($, rootScope, rule, baseUrl);
        if (!val && rule.field === 'summary') {
          val = cleanText($('p').first().text()).slice(0, 320);
        }
        fieldMap[rule.field] = val;
      } catch {
        warnings.push(`Invalid selector "${rule.selector}" for field "${rule.field}".`);
      }
    }

    if (!fieldMap.title) {
      fieldMap.title =
        jsonLd.title ||
        ogTitle ||
        cleanText($('h1').first().text()) ||
        cleanText($('title').text()) ||
        baseUrl;
    }

    if (!fieldMap.summary && (jsonLd.description || ogDesc)) {
      fieldMap.summary = jsonLd.description || ogDesc;
    }

    if (!fieldMap.price && (jsonLd.price || ogPrice)) {
      fieldMap.price = jsonLd.price || (ogCurrency ? `${ogCurrency} ${ogPrice}` : ogPrice);
    }

    if (!fieldMap.availability && jsonLd.availability) {
      fieldMap.availability = jsonLd.availability;
    }

    if (!fieldMap.image && (jsonLd.image || ogImage)) {
      const rawImg = jsonLd.image || ogImage;
      fieldMap.image = normalizeUrl(rawImg, baseUrl) || rawImg;
    }

    if (!fieldMap.author && jsonLd.author) {
      fieldMap.author = jsonLd.author;
    }

    if (!fieldMap.location && jsonLd.location) {
      fieldMap.location = jsonLd.location;
    }

    if (!fieldMap.published_at && (jsonLd.published_at || ogPublished)) {
      fieldMap.published_at = jsonLd.published_at || ogPublished;
    }

    // Fallback price scan if user configured price rule that missed or price tracker mode
    if (!fieldMap.price && (moduleSlug === 'price_tracker' || moduleSlug === 'competitor_monitor' || sourceType === 'auto')) {
      const bodyMatch = $('body')
        .text()
        .match(/([$£€₹]\s*[0-9]{1,5}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/);
      if (bodyMatch) {
        fieldMap.price = bodyMatch[1];
      }
    }

    const parsedPrice = parsePriceValue(fieldMap.price);
    const bodyExcerpt = cleanText(
      fieldMap.content || $('main').text() || $('article').text() || $('body').text() || nextDataText
    ).slice(0, 1200);

    if (rules.some((r) => r.required && !fieldMap[r.field])) {
      const missing = rules.filter((r) => r.required && !fieldMap[r.field]).map((r) => r.field);
      warnings.push(`Some custom fields did not match on this page: ${missing.join(', ')}.`);
    }

    records.push({
      title: fieldMap.title || 'Untitled page',
      summary: fieldMap.summary || bodyExcerpt.slice(0, 320),
      url: normalizeUrl(fieldMap.url || baseUrl, baseUrl) || baseUrl,
      price_numeric: parsedPrice.numeric,
      currency: parsedPrice.currency || ogCurrency || jsonLd.currency || null,
      availability: fieldMap.availability || null,
      author: fieldMap.author || null,
      location: fieldMap.location || null,
      published_at: normalizeTimestamp(fieldMap.published_at),
      image_url: fieldMap.image || null,
      fields: fieldMap,
      raw_excerpt: bodyExcerpt,
    });
  }

  return { records, detectedType: sourceType === 'browser' ? 'html' : 'html', warnings };
}

export function extractFromFeed(xmlText: string, baseUrl: string): ExtractionResult {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
  });
  const warnings: string[] = [];
  let parsed: Record<string, any>;
  try {
    parsed = parser.parse(xmlText);
  } catch (err) {
    return {
      records: [],
      detectedType: 'feed',
      warnings: [`Failed to parse XML/RSS/Atom feed: ${err instanceof Error ? err.message : 'invalid XML'}`],
    };
  }

  const records: ExtractedRecord[] = [];

  // RSS 2.0
  if (parsed?.rss?.channel) {
    const channel = parsed.rss.channel;
    const rawItems = Array.isArray(channel.item) ? channel.item : channel.item ? [channel.item] : [];
    for (const item of rawItems.slice(0, 100)) {
      const title = cleanText(typeof item.title === 'object' ? item.title['#text'] : item.title);
      const rawLink = typeof item.link === 'object' ? item.link['#text'] || item.link['@_href'] : item.link;
      const url = normalizeUrl(rawLink || baseUrl, baseUrl) || baseUrl;
      const rawDesc =
        typeof item.description === 'object'
          ? item.description['#text']
          : item.description || item['content:encoded'] || '';
      const plainSummary = cleanText(cheerio.load(String(rawDesc || '')).text()).slice(0, 400);
      const guidVal = typeof item.guid === 'object' ? item.guid['#text'] : item.guid;
      const author = cleanText(item['dc:creator'] || item.author || '');
      const publishedAt = normalizeTimestamp(item.pubDate || item['dc:date']);

      if (!title && !url) continue;
      records.push({
        title: title || url,
        summary: plainSummary,
        url,
        guid: guidVal ? String(guidVal) : undefined,
        price_numeric: null,
        currency: null,
        availability: null,
        author: author || null,
        location: null,
        published_at: publishedAt,
        image_url: null,
        fields: {
          title: title || url,
          summary: plainSummary,
          url,
          author,
          published_at: publishedAt || '',
        },
        raw_excerpt: plainSummary,
      });
    }
    return { records, detectedType: 'rss', warnings };
  }

  // Atom 1.0
  if (parsed?.feed) {
    const feed = parsed.feed;
    const rawEntries = Array.isArray(feed.entry) ? feed.entry : feed.entry ? [feed.entry] : [];
    for (const entry of rawEntries.slice(0, 100)) {
      const title = cleanText(typeof entry.title === 'object' ? entry.title['#text'] : entry.title);
      let rawLink = '';
      if (Array.isArray(entry.link)) {
        const alt = entry.link.find((l: any) => l['@_rel'] === 'alternate') || entry.link[0];
        rawLink = alt?.['@_href'] || '';
      } else if (entry.link && typeof entry.link === 'object') {
        rawLink = entry.link['@_href'] || '';
      } else if (typeof entry.link === 'string') {
        rawLink = entry.link;
      }

      const url = normalizeUrl(rawLink || baseUrl, baseUrl) || baseUrl;
      const rawSummary =
        typeof entry.summary === 'object'
          ? entry.summary['#text']
          : entry.summary || (typeof entry.content === 'object' ? entry.content['#text'] : entry.content) || '';
      const plainSummary = cleanText(cheerio.load(String(rawSummary || '')).text()).slice(0, 400);

      let author = '';
      if (Array.isArray(entry.author)) {
        author = entry.author.map((a: any) => cleanText(a?.name)).filter(Boolean).join(', ');
      } else if (entry.author && typeof entry.author === 'object') {
        author = cleanText(entry.author.name);
      }

      const publishedAt = normalizeTimestamp(entry.published || entry.updated);
      const guidVal = typeof entry.id === 'object' ? entry.id['#text'] : entry.id;

      if (!title && !url) continue;
      records.push({
        title: title || url,
        summary: plainSummary,
        url,
        guid: guidVal ? String(guidVal) : undefined,
        price_numeric: null,
        currency: null,
        availability: null,
        author: author || null,
        location: null,
        published_at: publishedAt,
        image_url: null,
        fields: {
          title: title || url,
          summary: plainSummary,
          url,
          author,
          published_at: publishedAt || '',
        },
        raw_excerpt: plainSummary,
      });
    }
    return { records, detectedType: 'atom', warnings };
  }

  return {
    records: [],
    detectedType: 'feed',
    warnings: ['Document did not contain a recognized RSS <channel> or Atom <feed> root element.'],
  };
}

export function extractFromJson(
  jsonText: string,
  baseUrl: string,
  cfg: ExtractionConfig = {}
): ExtractionResult {
  const warnings: string[] = [];
  let data: unknown;
  try {
    data = JSON.parse(jsonText);
  } catch (err) {
    return {
      records: [],
      detectedType: 'json',
      warnings: [`Invalid JSON payload: ${err instanceof Error ? err.message : 'parse error'}`],
    };
  }

  let items: unknown[] = [];
  if (cfg.items_path) {
    const target = getByDotPath(data, cfg.items_path);
    items = Array.isArray(target) ? target : target ? [target] : [];
  } else if (Array.isArray(data)) {
    items = data;
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const autoArrayKey = ['items', 'results', 'data', 'entries', 'jobs', 'articles', 'products'].find((k) =>
      Array.isArray(obj[k])
    );
    items = autoArrayKey ? (obj[autoArrayKey] as unknown[]) : [data];
  }

  if (items.length === 0) {
    warnings.push('No items matched the configured JSON path.');
  }

  const rules = cfg.fields && cfg.fields.length > 0 ? cfg.fields : [];
  const records: ExtractedRecord[] = [];

  for (const rawItem of items.slice(0, 100)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const obj = rawItem as Record<string, unknown>;
    const fieldMap: Record<string, string> = {};

    if (rules.length > 0) {
      for (const r of rules) {
        const val = getByDotPath(obj, r.selector);
        fieldMap[r.field] = val !== undefined && val !== null ? cleanText(String(val)) : '';
      }
    } else {
      for (const key of ['title', 'name', 'summary', 'description', 'body', 'url', 'link', 'price', 'author', 'location', 'published_at', 'created_at']) {
        if (obj[key] !== undefined && obj[key] !== null) {
          fieldMap[key] = cleanText(String(obj[key]));
        }
      }
    }

    const title = fieldMap.title || fieldMap.name || cleanText(String(obj.title || obj.name || obj.id || 'JSON Item'));
    const rawUrl = fieldMap.url || fieldMap.link || String(obj.url || obj.link || obj.html_url || baseUrl);
    const url = normalizeUrl(rawUrl, baseUrl) || baseUrl;
    const summary = (fieldMap.summary || fieldMap.description || fieldMap.body || '').slice(0, 400);
    const parsedPrice = parsePriceValue(fieldMap.price ?? (obj.price as string | number | undefined));
    const publishedAt = normalizeTimestamp(
      fieldMap.published_at || fieldMap.created_at || String(obj.published_at || obj.created_at || '')
    );

    records.push({
      title,
      summary,
      url,
      guid: obj.id !== undefined ? String(obj.id) : undefined,
      price_numeric: parsedPrice.numeric,
      currency: parsedPrice.currency,
      availability: fieldMap.availability || null,
      author: fieldMap.author || null,
      location: fieldMap.location || null,
      published_at: publishedAt,
      image_url: fieldMap.image || null,
      fields: fieldMap,
      raw_excerpt: JSON.stringify(obj).slice(0, 500),
    });
  }

  return { records, detectedType: 'json', warnings };
}

export function runExtraction(
  body: string,
  contentType: string,
  baseUrl: string,
  sourceType: string,
  moduleSlug: string,
  cfg: ExtractionConfig = {}
): ExtractionResult {
  const trimmed = body.trim();
  let result: ExtractionResult;

  if (
    sourceType === 'rss' ||
    sourceType === 'atom' ||
    contentType.includes('xml') ||
    contentType.includes('rss') ||
    contentType.includes('atom') ||
    trimmed.startsWith('<?xml') ||
    trimmed.startsWith('<rss') ||
    trimmed.startsWith('<feed')
  ) {
    result = extractFromFeed(body, baseUrl);
  } else if (
    sourceType === 'json' ||
    sourceType === 'api' ||
    contentType.includes('application/json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[')
  ) {
    result = extractFromJson(body, baseUrl, cfg);
  } else {
    result = extractFromHtml(body, baseUrl, sourceType, moduleSlug, cfg);
  }

  if (cfg.keyword_filter && cfg.keyword_filter.trim()) {
    const terms = cfg.keyword_filter
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (terms.length > 0) {
      result.records = result.records.filter((r) => {
        const haystack = `${r.title} ${r.summary} ${r.author || ''} ${r.location || ''}`.toLowerCase();
        return terms.some((term) => haystack.includes(term));
      });
    }
  }

  return result;
}

export function inspectPageStructure(
  body: string,
  contentType: string,
  baseUrl: string,
  sourceType: string,
  moduleSlug: string,
  cfg: ExtractionConfig = {}
): PageInspectionResult {
  const extraction = runExtraction(body, contentType, baseUrl, sourceType, moduleSlug, cfg);

  if (extraction.detectedType === 'rss' || extraction.detectedType === 'atom' || extraction.detectedType === 'json') {
    return {
      pageTitle: baseUrl,
      metaDescription: `Detected ${extraction.detectedType.toUpperCase()} structured source with ${extraction.records.length} items.`,
      detectedType: extraction.detectedType,
      detectedFeeds: [],
      suggestedItemSelectors: [],
      detectedPriceCandidates: [],
      headings: extraction.records.slice(0, 6).map((r) => r.title),
      linksCount: extraction.records.length,
      tablesCount: 0,
      previewRecords: extraction.records.slice(0, 15),
      warnings: extraction.warnings,
    };
  }

  const $ = cheerio.load(body);
  const pageTitle = cleanText($('title').text()) || cleanText($('h1').first().text()) || baseUrl;
  const metaDescription = cleanText($('meta[name="description"]').attr('content'));

  const detectedFeeds: Array<{ title: string; url: string; type: string }> = [];
  $('link[rel="alternate"]').each((_, el) => {
    const type = $(el).attr('type') || '';
    const href = $(el).attr('href') || '';
    if ((type.includes('rss') || type.includes('atom')) && href) {
      detectedFeeds.push({
        title: $(el).attr('title') || 'Discovered Feed',
        url: normalizeUrl(href, baseUrl) || href,
        type: type.includes('atom') ? 'atom' : 'rss',
      });
    }
  });

  // Auto-detect candidate repeating containers for visual rule builder
  const candidateSelectors = [
    'article',
    '.product_pod',
    '[data-component="product"]',
    '.job-listing',
    '.job',
    '.posting',
    'tr.athing',
    'li.item',
    '.card',
    'tbody tr',
  ];
  const suggestedItemSelectors: Array<{ selector: string; count: number; sampleTitle: string }> = [];
  for (const sel of candidateSelectors) {
    const els = $(sel);
    if (els.length >= 2) {
      suggestedItemSelectors.push({
        selector: sel,
        count: els.length,
        sampleTitle: cleanText(els.first().find('h1,h2,h3,a,td').first().text() || els.first().text()).slice(0, 80),
      });
    }
  }

  // Auto-detect price candidates
  const detectedPriceCandidates: Array<{ selector: string; text: string; numeric: number | null }> = [];
  const priceSelectors = ['[itemprop="price"]', '.price_color', '.price', '[class*="price"]', '[data-price]'];
  for (const sel of priceSelectors) {
    const el = $(sel).first();
    if (el.length > 0) {
      const txt = cleanText(el.text());
      const parsed = parsePriceValue(txt);
      if (txt && parsed.numeric !== null) {
        detectedPriceCandidates.push({ selector: sel, text: txt, numeric: parsed.numeric });
      }
    }
  }

  const headings: string[] = [];
  $('h1, h2').slice(0, 8).each((_, el) => {
    const t = cleanText($(el).text());
    if (t) headings.push(t);
  });

  return {
    pageTitle,
    metaDescription,
    detectedType: 'html',
    detectedFeeds,
    suggestedItemSelectors,
    detectedPriceCandidates,
    headings,
    linksCount: $('a[href]').length,
    tablesCount: $('table').length,
    previewRecords: extraction.records.slice(0, 15),
    warnings: extraction.warnings,
  };
}
