import * as cheerio from 'cheerio';
import { XMLParser } from 'fast-xml-parser';
import { cleanText, normalizeTimestamp, normalizeUrl, parsePriceValue, parseSalaryValue } from './normalizer.ts';

export interface FieldRule {
  field: string;
  selector: string;
  attribute?: 'text' | 'href' | 'src' | 'content' | 'html' | string;
  required?: boolean;
}

export interface ExtractionConfig {
  mode?: 'auto' | 'html_single' | 'html_list' | 'html_table' | 'rss' | 'atom' | 'sitemap' | 'json';
  item_selector?: string;
  items_path?: string;
  fields?: FieldRule[];
  ignored_selectors?: string[];
  keyword_filter?: string;
}

export interface MediaVideo {
  url: string;
  kind: 'video' | 'embed';
  poster?: string;
  mime?: string;
  title?: string;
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
  media_images: string[];
  media_videos: MediaVideo[];
  media_audio: string[];
  favicon_url: string | null;
  full_content: string;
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
  mediaSummary?: { images: number; videos: number; audio: number };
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

const PRICE_TRACKING_MODULES = new Set([
  'price_tracker',
  'deals_coupons',
  'stock_availability',
  'real_estate',
  'crypto_stocks',
  'travel_flights',
  'competitor_monitor',
]);

const JOB_SALARY_MODULES = new Set(['job_monitor', 'freelance_gigs']);

function buildDefaultHtmlRules(moduleSlug: string): FieldRule[] {
  if (PRICE_TRACKING_MODULES.has(moduleSlug)) {
    return [
      { field: 'title', selector: 'h1, .product_main h1, [itemprop="name"], title', attribute: 'text' },
      { field: 'price', selector: '[itemprop="price"], .price_color, .price, [data-price]', attribute: 'text' },
      { field: 'availability', selector: '.availability, .instock, [itemprop="availability"]', attribute: 'text' },
      { field: 'image', selector: '.item.active img, [itemprop="image"], main img, img', attribute: 'src' },
    ];
  }
  if (JOB_SALARY_MODULES.has(moduleSlug)) {
    return [
      { field: 'title', selector: 'h1, h2, h3, a', attribute: 'text' },
      { field: 'employer', selector: '.company, .employer, [data-company]', attribute: 'text' },
      { field: 'location', selector: '.location, [data-location]', attribute: 'text' },
      { field: 'salary', selector: '.salary, .compensation, [data-salary]', attribute: 'text' },
      { field: 'url', selector: 'a', attribute: 'href' },
    ];
  }
  return [
    { field: 'title', selector: 'h1, h2, title', attribute: 'text' },
    { field: 'summary', selector: 'meta[name="description"]', attribute: 'content' },
    { field: 'content', selector: 'main, article, body', attribute: 'text' },
  ];
}

function cleanMediaUrl(raw: unknown, baseUrl: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('1x1.') ||
    lower.includes('/pixel') ||
    lower.includes('spacer.') ||
    lower.includes('blank.gif') ||
    lower.endsWith('.svg')
  ) {
    return null;
  }
  return normalizeUrl(trimmed, baseUrl) || null;
}

function pickFromSrcset(srcset: string | undefined): string {
  if (!srcset) return '';
  const candidates = srcset
    .split(',')
    .map((part) => {
      const tokens = part.trim().split(/\s+/);
      const candidateUrl = tokens[0] || '';
      const desc = tokens[1] || '';
      const score = desc.endsWith('w')
        ? parseInt(desc, 10) || 0
        : desc.endsWith('x')
          ? Math.round((parseFloat(desc) || 1) * 1000)
          : 1;
      return { url: candidateUrl, score };
    })
    .filter((c) => c.url);
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.url || '';
}

function resolveVideoCandidate(
  rawUrl: string | undefined,
  baseUrl: string,
  poster?: string,
  title?: string,
  mime?: string
): MediaVideo | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const resolved = normalizeUrl(rawUrl.trim(), baseUrl);
  if (!resolved) return null;

  try {
    const u = new URL(resolved);
    const host = u.hostname.toLowerCase();
    const pathLower = u.pathname.toLowerCase();

    if (
      /\.(mp4|webm|m3u8|mov|ogv|m4v)(\?|$)/.test(pathLower) ||
      (mime && mime.toLowerCase().startsWith('video/'))
    ) {
      return { url: resolved, kind: 'video', poster, mime, title };
    }

    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (pathLower.startsWith('/embed/')) {
        const vidId = pathLower.split('/embed/')[1]?.split(/[/?]/)[0];
        return {
          url: resolved,
          kind: 'embed',
          poster: poster || (vidId ? `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg` : undefined),
          title,
        };
      }
      const vParam = u.searchParams.get('v');
      if (vParam) {
        return {
          url: `https://www.youtube.com/embed/${vParam}`,
          kind: 'embed',
          poster: poster || `https://i.ytimg.com/vi/${vParam}/hqdefault.jpg`,
          title,
        };
      }
    }

    if (host === 'youtu.be') {
      const vidId = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (vidId) {
        return {
          url: `https://www.youtube.com/embed/${vidId}`,
          kind: 'embed',
          poster: poster || `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
          title,
        };
      }
    }

    if (host.includes('vimeo.com')) {
      if (host.includes('player.vimeo.com')) {
        return { url: resolved, kind: 'embed', poster, title };
      }
      const match = u.pathname.match(/\/(\d{6,})/);
      if (match) {
        return { url: `https://player.vimeo.com/video/${match[1]}`, kind: 'embed', poster, title };
      }
    }

    if (
      host.includes('dailymotion.com') &&
      pathLower.includes('/embed/') ||
      host.includes('loom.com') && pathLower.includes('/embed/') ||
      host.includes('streamable.com')
    ) {
      return { url: resolved, kind: 'embed', poster, title };
    }
  } catch {
    return null;
  }
  return null;
}

function addUniqueImage(list: string[], raw: unknown, baseUrl: string, limit = 24): void {
  if (list.length >= limit) return;
  const url = cleanMediaUrl(raw, baseUrl);
  if (url && !list.includes(url)) {
    list.push(url);
  }
}

function addUniqueVideo(list: MediaVideo[], vid: MediaVideo | null, limit = 12): void {
  if (!vid || list.length >= limit) return;
  if (!list.some((existing) => existing.url === vid.url)) {
    list.push(vid);
  }
}

function addUniqueAudio(list: string[], raw: unknown, baseUrl: string, limit = 10): void {
  if (typeof raw !== 'string' || list.length >= limit) return;
  const resolved = normalizeUrl(raw.trim(), baseUrl);
  if (resolved && !list.includes(resolved)) {
    list.push(resolved);
  }
}

function collectElementMedia(
  $: cheerio.CheerioAPI,
  scope: cheerio.Cheerio<any>,
  baseUrl: string,
  images: string[],
  videos: MediaVideo[],
  audio: string[]
): void {
  scope.find('img').each((_, el) => {
    const img = $(el);
    const width = Number(img.attr('width') || 0);
    const height = Number(img.attr('height') || 0);
    if ((width > 0 && width <= 4) || (height > 0 && height <= 4)) return;
    const srcsetUrl = pickFromSrcset(img.attr('srcset') || img.attr('data-srcset'));
    const candidate =
      srcsetUrl ||
      img.attr('data-src') ||
      img.attr('data-lazy-src') ||
      img.attr('data-original') ||
      img.attr('src') ||
      '';
    addUniqueImage(images, candidate, baseUrl);
  });

  scope.find('picture source[srcset]').each((_, el) => {
    const url = pickFromSrcset($(el).attr('srcset'));
    addUniqueImage(images, url, baseUrl);
  });

  scope.find('video').each((_, el) => {
    const v = $(el);
    const posterRaw = v.attr('poster');
    const poster = posterRaw ? cleanMediaUrl(posterRaw, baseUrl) || undefined : undefined;
    if (poster) addUniqueImage(images, poster, baseUrl);
    const src = v.attr('src');
    if (src) {
      addUniqueVideo(videos, resolveVideoCandidate(src, baseUrl, poster, undefined, v.attr('type')) || {
        url: normalizeUrl(src, baseUrl) || src,
        kind: 'video',
        poster,
      });
    }
    v.find('source').each((__, sEl) => {
      const sSrc = $(sEl).attr('src');
      const sType = $(sEl).attr('type');
      if (sSrc) {
        const resolved = normalizeUrl(sSrc, baseUrl);
        if (resolved) {
          addUniqueVideo(videos, { url: resolved, kind: 'video', poster, mime: sType });
        }
      }
    });
  });

  scope.find('iframe[src]').each((_, el) => {
    const iframe = $(el);
    const src = iframe.attr('src');
    const title = cleanText(iframe.attr('title')) || undefined;
    addUniqueVideo(videos, resolveVideoCandidate(src, baseUrl, undefined, title));
  });

  scope.find('audio').each((_, el) => {
    const a = $(el);
    if (a.attr('src')) addUniqueAudio(audio, a.attr('src'), baseUrl);
    a.find('source[src]').each((__, sEl) => {
      addUniqueAudio(audio, $(sEl).attr('src'), baseUrl);
    });
  });

  scope.find('a[href]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const lower = href.toLowerCase();
    if (/\.(mp4|webm|m3u8|mov)(\?|$)/.test(lower) || /youtube\.com\/watch|youtu\.be\//.test(lower)) {
      addUniqueVideo(videos, resolveVideoCandidate(href, baseUrl, undefined, cleanText($(el).text()) || undefined));
    } else if (/\.(mp3|m4a|ogg|wav)(\?|$)/.test(lower)) {
      addUniqueAudio(audio, href, baseUrl);
    }
  });
}

function extractJsonLdSignals(
  $: cheerio.CheerioAPI,
  baseUrl: string
): {
  title?: string;
  description?: string;
  price?: string;
  currency?: string;
  availability?: string;
  image?: string;
  images: string[];
  videos: MediaVideo[];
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
    images: string[];
    videos: MediaVideo[];
    author?: string;
    location?: string;
    published_at?: string;
  } = { images: [], videos: [] };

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
    if (obj.image) {
      const imgList = Array.isArray(obj.image) ? obj.image : [obj.image];
      for (const im of imgList) {
        const rawUrl = typeof im === 'string' ? im : im && typeof im === 'object' ? String((im as any).url || '') : '';
        if (rawUrl) {
          addUniqueImage(out.images, rawUrl, baseUrl);
          if (!out.image) out.image = rawUrl;
        }
      }
    }
    if (typeof obj.thumbnailUrl === 'string') {
      addUniqueImage(out.images, obj.thumbnailUrl, baseUrl);
      if (!out.image) out.image = obj.thumbnailUrl;
    }
    if (obj['@type'] === 'VideoObject' || obj.contentUrl || obj.embedUrl) {
      const poster = typeof obj.thumbnailUrl === 'string' ? cleanMediaUrl(obj.thumbnailUrl, baseUrl) || undefined : undefined;
      const vidTitle = typeof obj.name === 'string' ? cleanText(obj.name) : undefined;
      if (typeof obj.contentUrl === 'string') {
        addUniqueVideo(out.videos, resolveVideoCandidate(obj.contentUrl, baseUrl, poster, vidTitle));
      }
      if (typeof obj.embedUrl === 'string') {
        addUniqueVideo(out.videos, resolveVideoCandidate(obj.embedUrl, baseUrl, poster, vidTitle));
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
  const jsonLd = extractJsonLdSignals($, baseUrl);
  const ogTitle = cleanText($('meta[property="og:title"]').attr('content') || $('meta[name="twitter:title"]').attr('content'));
  const ogDesc = cleanText($('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content'));
  const ogImage = cleanText(
    $('meta[property="og:image:secure_url"]').attr('content') ||
      $('meta[property="og:image"]').attr('content') ||
      $('meta[name="twitter:image"]').attr('content')
  );
  const ogVideo = cleanText(
    $('meta[property="og:video:secure_url"]').attr('content') ||
      $('meta[property="og:video:url"]').attr('content') ||
      $('meta[property="og:video"]').attr('content') ||
      $('meta[name="twitter:player:stream"]').attr('content')
  );
  const rawFavicon =
    $('link[rel="icon"]').attr('href') ||
    $('link[rel="shortcut icon"]').attr('href') ||
    $('link[rel="apple-touch-icon"]').attr('href') ||
    '';
  const faviconUrl = rawFavicon ? normalizeUrl(rawFavicon, baseUrl) : null;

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
        nextDataText = cleanText(JSON.stringify(props).replace(/[{}"[\]]/g, ' ')).slice(0, 1200);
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

      const mediaImages: string[] = [];
      const mediaVideos: MediaVideo[] = [];
      const mediaAudio: string[] = [];
      if (fieldMap.image) addUniqueImage(mediaImages, fieldMap.image, baseUrl);
      collectElementMedia($, scope, baseUrl, mediaImages, mediaVideos, mediaAudio);
      const itemImage = mediaImages[0] || (fieldMap.image ? normalizeUrl(fieldMap.image, baseUrl) || fieldMap.image : null);

      const title =
        fieldMap.title ||
        cleanText(scope.find('h1, h2, h3, a').first().text()) ||
        cleanText(scope.text()).slice(0, 90);

      if (!title && Object.values(fieldMap).every((v) => !v) && mediaImages.length === 0 && mediaVideos.length === 0) {
        return;
      }

      const fullContent = cleanText(fieldMap.content || scope.text()).slice(0, 2500);
      records.push({
        title: title || 'Untitled item',
        summary: fieldMap.summary || fullContent.slice(0, 320),
        url: itemUrl,
        price_numeric: parsedPrice.numeric,
        currency: parsedPrice.currency,
        availability: fieldMap.availability || null,
        author: fieldMap.author || null,
        location: fieldMap.location || null,
        published_at: normalizeTimestamp(fieldMap.published_at),
        image_url: itemImage,
        media_images: mediaImages,
        media_videos: mediaVideos,
        media_audio: mediaAudio,
        favicon_url: faviconUrl,
        full_content: fullContent,
        fields: fieldMap,
        raw_excerpt: fullContent.slice(0, 600),
      });
    });
  } else if (sourceType === 'html_table' && !cfg.item_selector) {
    // Dedicated HTML Table & Directory extraction
    let bestTable: cheerio.Cheerio<any> | null = null;
    let bestRowCount = 0;
    $('table').each((_, tbl) => {
      const count = $(tbl).find('tr').length;
      if (count > bestRowCount) {
        bestRowCount = count;
        bestTable = $(tbl);
      }
    });

    if (!bestTable || bestRowCount < 2) {
      warnings.push('No multi-row data table was found on this page.');
    } else {
      const headers: string[] = [];
      (bestTable as cheerio.Cheerio<any>)
        .find('thead tr')
        .first()
        .find('th, td')
        .each((idx, cell) => {
          headers.push(cleanText($(cell).text()) || `col_${idx + 1}`);
        });

      const bodyRows = (bestTable as cheerio.Cheerio<any>).find('tbody tr');
      const rows = bodyRows.length > 0 ? bodyRows : (bestTable as cheerio.Cheerio<any>).find('tr');

      rows.slice(0, 100).each((rowIdx, tr) => {
        if (rowIdx === 0 && headers.length === 0 && $(tr).find('th').length > 0) {
          $(tr)
            .find('th')
            .each((idx, cell) => {
              headers.push(cleanText($(cell).text()) || `col_${idx + 1}`);
            });
          return;
        }
        const cells = $(tr).find('td, th');
        if (cells.length === 0) return;

        const fieldMap: Record<string, string> = {};
        const cellTexts: string[] = [];
        cells.each((cIdx, cell) => {
          const val = cleanText($(cell).text());
          const key = (headers[cIdx] || `col_${cIdx + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '_');
          if (val) {
            fieldMap[key] = val;
            cellTexts.push(val);
          }
        });
        if (cellTexts.length === 0) return;

        const rowImages: string[] = [];
        const rowVideos: MediaVideo[] = [];
        const rowAudio: string[] = [];
        collectElementMedia($, $(tr), baseUrl, rowImages, rowVideos, rowAudio);

        const rowText = cellTexts.join(' · ');
        const title = cellTexts[0].slice(0, 140);
        const linkHref = $(tr).find('a[href]').first().attr('href') || '';
        const itemUrl = normalizeUrl(linkHref || baseUrl, baseUrl) || baseUrl;
        const priceCandidate = PRICE_TRACKING_MODULES.has(moduleSlug)
          ? cellTexts.find((t) => /[$£€₹]\s*[0-9]/.test(t)) || ''
          : '';
        const parsedPrice = parsePriceValue(priceCandidate);
        if (JOB_SALARY_MODULES.has(moduleSlug)) {
          const parsedSal = parseSalaryValue(rowText);
          if (parsedSal.maxAnnual !== null) {
            fieldMap.salary = parsedSal.rawMatch || '';
            fieldMap.salary_max_annual = String(parsedSal.maxAnnual);
          }
        }

        records.push({
          title,
          summary: cellTexts.slice(1).join(' | ').slice(0, 320),
          url: itemUrl,
          price_numeric: parsedPrice.numeric,
          currency: parsedPrice.currency,
          availability: null,
          author: null,
          location: null,
          published_at: null,
          image_url: rowImages[0] || null,
          media_images: rowImages,
          media_videos: rowVideos,
          media_audio: rowAudio,
          favicon_url: faviconUrl,
          full_content: rowText,
          fields: fieldMap,
          raw_excerpt: rowText.slice(0, 600),
        });
      });
    }
    return { records, detectedType: 'html', warnings };
  } else {
    if ((sourceType === 'auto' || sourceType === 'html_list') && (!cfg.fields || cfg.fields.length === 0)) {
      const minCards = sourceType === 'html_list' ? 2 : 3;
      const autoCardSelectors = [
        '.product_pod',
        '[data-component="product"]',
        'article',
        '.job-listing',
        '.posting',
        'tr.athing',
        'li.item',
        '.card',
      ];
      for (const sel of autoCardSelectors) {
        const matched = $(sel);
        if (matched.length >= minCards) {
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
    if (!fieldMap.price && (PRICE_TRACKING_MODULES.has(moduleSlug) || sourceType === 'auto')) {
      const bodyMatch = $('body')
        .text()
        .match(/([$£€₹]\s*[0-9]{1,5}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/);
      if (bodyMatch) {
        fieldMap.price = bodyMatch[1];
      }
    }

    if (JOB_SALARY_MODULES.has(moduleSlug) && !fieldMap.salary) {
      const sal = parseSalaryValue($('body').text().slice(0, 4000));
      if (sal.maxAnnual !== null) {
        fieldMap.salary = sal.rawMatch || '';
        fieldMap.salary_max_annual = String(sal.maxAnnual);
      }
    }

    const parsedPrice = parsePriceValue(fieldMap.price);
    const fullContent = cleanText(
      fieldMap.content || $('main').text() || $('article').text() || $('body').text() || nextDataText
    ).slice(0, 3000);
    const bodyExcerpt = fullContent.slice(0, 1200);

    const mediaImages: string[] = [];
    const mediaVideos: MediaVideo[] = [...jsonLd.videos];
    const mediaAudio: string[] = [];
    if (fieldMap.image) addUniqueImage(mediaImages, fieldMap.image, baseUrl);
    if (ogImage) addUniqueImage(mediaImages, ogImage, baseUrl);
    for (const img of jsonLd.images) addUniqueImage(mediaImages, img, baseUrl);
    if (ogVideo) {
      addUniqueVideo(mediaVideos, resolveVideoCandidate(ogVideo, baseUrl, mediaImages[0], fieldMap.title));
    }
    collectElementMedia($, $('body'), baseUrl, mediaImages, mediaVideos, mediaAudio);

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
      image_url: fieldMap.image || mediaImages[0] || null,
      media_images: mediaImages,
      media_videos: mediaVideos,
      media_audio: mediaAudio,
      favicon_url: faviconUrl,
      full_content: fullContent,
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

  const feedTitle = cleanText(
    typeof parsed?.rss?.channel?.title === 'object'
      ? parsed.rss.channel.title['#text']
      : parsed?.rss?.channel?.title ||
          (typeof parsed?.feed?.title === 'object' ? parsed.feed.title['#text'] : parsed?.feed?.title)
  );

  // RSS 2.0
  if (parsed?.rss?.channel) {
    const channel = parsed.rss.channel;
    const channelImg =
      typeof channel.image === 'object' ? channel.image?.url : typeof channel.image === 'string' ? channel.image : '';
    const rawItems = Array.isArray(channel.item) ? channel.item : channel.item ? [channel.item] : [];
    for (const item of rawItems.slice(0, 100)) {
      const title = cleanText(typeof item.title === 'object' ? item.title['#text'] : item.title);
      const rawLink = typeof item.link === 'object' ? item.link['#text'] || item.link['@_href'] : item.link;
      const url = normalizeUrl(rawLink || baseUrl, baseUrl) || baseUrl;
      const rawDesc =
        typeof item['content:encoded'] === 'string'
          ? item['content:encoded']
          : typeof item.description === 'object'
            ? item.description['#text']
            : item.description || item['content:encoded'] || '';
      const descHtml = String(rawDesc || '');
      const $desc = cheerio.load(descHtml);
      const fullContent = cleanText($desc.text()).slice(0, 3000);
      const plainSummary = fullContent.slice(0, 400);
      const guidVal = typeof item.guid === 'object' ? item.guid['#text'] : item.guid;
      const author = cleanText(item['dc:creator'] || item.author || '');
      const publishedAt = normalizeTimestamp(item.pubDate || item['dc:date']);

      const mediaImages: string[] = [];
      const mediaVideos: MediaVideo[] = [];
      const mediaAudio: string[] = [];

      collectElementMedia($desc, $desc.root(), url, mediaImages, mediaVideos, mediaAudio);

      const enclosures = Array.isArray(item.enclosure) ? item.enclosure : item.enclosure ? [item.enclosure] : [];
      for (const enc of enclosures) {
        const encUrl = enc?.['@_url'] || '';
        const encType = String(enc?.['@_type'] || '').toLowerCase();
        if (!encUrl) continue;
        if (encType.startsWith('image/')) addUniqueImage(mediaImages, encUrl, url);
        else if (encType.startsWith('video/')) {
          addUniqueVideo(mediaVideos, resolveVideoCandidate(encUrl, url, mediaImages[0], title, encType));
        } else if (encType.startsWith('audio/')) {
          addUniqueAudio(mediaAudio, encUrl, url);
        }
      }

      const mediaContents = Array.isArray(item['media:content'])
        ? item['media:content']
        : item['media:content']
          ? [item['media:content']]
          : [];
      for (const mc of mediaContents) {
        const mcUrl = mc?.['@_url'] || '';
        const mcMedium = String(mc?.['@_medium'] || '').toLowerCase();
        const mcType = String(mc?.['@_type'] || '').toLowerCase();
        if (!mcUrl) continue;
        if (mcMedium === 'image' || mcType.startsWith('image/')) addUniqueImage(mediaImages, mcUrl, url);
        else if (mcMedium === 'video' || mcType.startsWith('video/')) {
          addUniqueVideo(mediaVideos, resolveVideoCandidate(mcUrl, url, mediaImages[0], title, mcType));
        } else if (mcMedium === 'audio' || mcType.startsWith('audio/')) {
          addUniqueAudio(mediaAudio, mcUrl, url);
        }
      }

      const thumbNodes = Array.isArray(item['media:thumbnail'])
        ? item['media:thumbnail']
        : item['media:thumbnail']
          ? [item['media:thumbnail']]
          : [];
      for (const th of thumbNodes) {
        addUniqueImage(mediaImages, th?.['@_url'], url);
      }
      if (item['itunes:image']?.['@_href']) addUniqueImage(mediaImages, item['itunes:image']['@_href'], url);
      if (channelImg && mediaImages.length === 0) addUniqueImage(mediaImages, channelImg, baseUrl);
      addUniqueVideo(mediaVideos, resolveVideoCandidate(url, url, mediaImages[0], title));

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
        image_url: mediaImages[0] || null,
        media_images: mediaImages,
        media_videos: mediaVideos,
        media_audio: mediaAudio,
        favicon_url: null,
        full_content: fullContent,
        fields: {
          title: title || url,
          summary: plainSummary,
          url,
          author,
          published_at: publishedAt || '',
          ...(feedTitle ? { feed_title: feedTitle } : {}),
        },
        raw_excerpt: plainSummary,
      });
    }
    return { records, detectedType: 'rss', warnings };
  }

  // Atom 1.0 (including YouTube Atom feeds)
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
      const mediaGroup = entry['media:group'];
      const rawSummary =
        typeof entry.content === 'object'
          ? entry.content['#text']
          : entry.content ||
            (typeof entry.summary === 'object' ? entry.summary['#text'] : entry.summary) ||
            (typeof mediaGroup?.['media:description'] === 'object'
              ? mediaGroup['media:description']['#text']
              : mediaGroup?.['media:description']) ||
            '';
      const $desc = cheerio.load(String(rawSummary || ''));
      const fullContent = cleanText($desc.text()).slice(0, 3000);
      const plainSummary = fullContent.slice(0, 400);

      let author = '';
      if (Array.isArray(entry.author)) {
        author = entry.author.map((a: any) => cleanText(a?.name)).filter(Boolean).join(', ');
      } else if (entry.author && typeof entry.author === 'object') {
        author = cleanText(entry.author.name);
      }

      const publishedAt = normalizeTimestamp(entry.published || entry.updated);
      const guidVal = typeof entry.id === 'object' ? entry.id['#text'] : entry.id;

      const mediaImages: string[] = [];
      const mediaVideos: MediaVideo[] = [];
      const mediaAudio: string[] = [];

      collectElementMedia($desc, $desc.root(), url, mediaImages, mediaVideos, mediaAudio);

      const thumbUrl =
        entry['media:thumbnail']?.['@_url'] || mediaGroup?.['media:thumbnail']?.['@_url'] || '';
      if (thumbUrl) addUniqueImage(mediaImages, thumbUrl, url);

      const ytVideoId = entry['yt:videoId']
        ? cleanText(typeof entry['yt:videoId'] === 'object' ? entry['yt:videoId']['#text'] : entry['yt:videoId'])
        : '';
      if (ytVideoId) {
        const poster = mediaImages[0] || `https://i.ytimg.com/vi/${ytVideoId}/hqdefault.jpg`;
        addUniqueImage(mediaImages, poster, url);
        addUniqueVideo(mediaVideos, {
          url: `https://www.youtube.com/embed/${ytVideoId}`,
          kind: 'embed',
          poster,
          title,
        });
      }
      addUniqueVideo(mediaVideos, resolveVideoCandidate(url, url, mediaImages[0], title));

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
        image_url: mediaImages[0] || null,
        media_images: mediaImages,
        media_videos: mediaVideos,
        media_audio: mediaAudio,
        favicon_url: null,
        full_content: fullContent,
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

  // XML Sitemap (<urlset> or <sitemapindex>)
  if (parsed?.urlset?.url || parsed?.sitemapindex?.sitemap) {
    const rawEntries = parsed?.urlset?.url
      ? Array.isArray(parsed.urlset.url)
        ? parsed.urlset.url
        : [parsed.urlset.url]
      : Array.isArray(parsed.sitemapindex.sitemap)
        ? parsed.sitemapindex.sitemap
        : [parsed.sitemapindex.sitemap];

    for (const entry of rawEntries.slice(0, 100)) {
      const loc = cleanText(typeof entry?.loc === 'object' ? entry.loc['#text'] : entry?.loc);
      if (!loc) continue;
      const url = normalizeUrl(loc, baseUrl) || loc;
      let label = url;
      try {
        const u = new URL(url);
        const seg = u.pathname.split('/').filter(Boolean).pop() || u.hostname;
        label = cleanText(seg.replace(/[-_]+/g, ' ').replace(/\.(html?|php|aspx)$/i, '')) || u.hostname;
      } catch {
        // fallback to url
      }
      const lastmod = normalizeTimestamp(entry?.lastmod);
      records.push({
        title: label,
        summary: url,
        url,
        guid: url,
        price_numeric: null,
        currency: null,
        availability: null,
        author: null,
        location: null,
        published_at: lastmod,
        image_url: null,
        media_images: [],
        media_videos: [],
        media_audio: [],
        favicon_url: null,
        full_content: `${label}\n${url}`,
        fields: {
          title: label,
          url,
          published_at: lastmod || '',
        },
        raw_excerpt: `${label} ${url}`,
      });
    }
    return { records, detectedType: 'sitemap', warnings };
  }

  return {
    records: [],
    detectedType: 'feed',
    warnings: ['Document did not contain a recognized RSS, Atom, or XML Sitemap root element.'],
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

  const stripHtmlTags = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    const raw = String(val);
    if (!/[<&]/.test(raw)) return cleanText(raw);
    try {
      const $frag = cheerio.load(`<div>${raw}</div>`);
      return cleanText($frag('div').text());
    } catch {
      return cleanText(raw.replace(/<[^>]+>/g, ' '));
    }
  };

  for (const rawItem of items.slice(0, 100)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const obj = rawItem as Record<string, unknown>;

    // Skip API legal/notice header objects (e.g. RemoteOK index 0 { legal: '...' })
    if (
      !obj.title &&
      !obj.position &&
      !obj.job_title &&
      !obj.role &&
      !obj.name &&
      (obj.legal || obj.notice || obj.disclaimer)
    ) {
      continue;
    }

    const fieldMap: Record<string, string> = {};

    if (rules.length > 0) {
      for (const r of rules) {
        const val = getByDotPath(obj, r.selector);
        fieldMap[r.field] = val !== undefined && val !== null ? stripHtmlTags(val) : '';
      }
    } else {
      for (const key of [
        'title',
        'position',
        'job_title',
        'name',
        'symbol',
        'summary',
        'excerpt',
        'description',
        'body',
        'url',
        'link',
        'applicationLink',
        'apply_url',
        'price',
        'current_price',
        'salary',
        'author',
        'company',
        'company_name',
        'companyName',
        'location',
        'candidate_required_location',
        'published_at',
        'publication_date',
        'pubDate',
        'created_at',
      ]) {
        if (obj[key] !== undefined && obj[key] !== null) {
          fieldMap[key] = stripHtmlTags(obj[key]);
        }
      }
    }

    const companyName =
      fieldMap.author ||
      fieldMap.company ||
      fieldMap.company_name ||
      fieldMap.companyName ||
      null;

    const rawTitle =
      fieldMap.title ||
      fieldMap.position ||
      fieldMap.job_title ||
      fieldMap.name ||
      cleanText(String(obj.title || obj.position || obj.name || obj.id || 'JSON Item'));
    const title =
      companyName &&
      rawTitle &&
      !rawTitle.toLowerCase().includes(companyName.toLowerCase()) &&
      Boolean(obj.position || obj.job_title || obj.company || obj.company_name || obj.companyName)
        ? `${rawTitle} — ${companyName}`
        : rawTitle;

    let rawUrl =
      fieldMap.url ||
      fieldMap.link ||
      fieldMap.applicationLink ||
      fieldMap.apply_url ||
      String(obj.url || obj.link || obj.html_url || obj.applicationLink || '');
    if (!rawUrl && obj.id && baseUrl.includes('coingecko.com')) {
      rawUrl = `https://www.coingecko.com/en/coins/${String(obj.id)}`;
    }
    const url = normalizeUrl(rawUrl || baseUrl, baseUrl) || baseUrl;

    const rawDesc =
      fieldMap.summary || fieldMap.excerpt || fieldMap.description || fieldMap.body || '';
    const summary = rawDesc.slice(0, 400);

    const rawPrice =
      fieldMap.price ||
      fieldMap.current_price ||
      (obj.price as string | number | undefined) ||
      (obj.current_price as string | number | undefined);
    const parsedPrice = parsePriceValue(rawPrice);

    let salaryText = fieldMap.salary || '';
    const minSal = Number(obj.salary_min ?? obj.minSalary ?? NaN);
    const maxSal = Number(obj.salary_max ?? obj.maxSalary ?? NaN);
    const salCurr = typeof obj.currency === 'string' && obj.currency ? obj.currency : '$';
    if (!salaryText && Number.isFinite(minSal) && minSal > 0) {
      salaryText =
        Number.isFinite(maxSal) && maxSal > minSal
          ? `${salCurr}${Math.round(minSal).toLocaleString()} - ${salCurr}${Math.round(maxSal).toLocaleString()}`
          : `${salCurr}${Math.round(minSal).toLocaleString()}`;
    }
    if (salaryText) {
      fieldMap.salary = salaryText;
      const sal = parseSalaryValue(salaryText);
      if (sal.maxAnnual) fieldMap.salary_max_annual = String(sal.maxAnnual);
    }

    let locationText = fieldMap.location || fieldMap.candidate_required_location || '';
    if (!locationText && Array.isArray(obj.locationRestrictions) && obj.locationRestrictions.length > 0) {
      locationText = obj.locationRestrictions.slice(0, 3).map(String).join(', ');
    }

    let publishedAt = normalizeTimestamp(
      fieldMap.published_at ||
        fieldMap.publication_date ||
        fieldMap.pubDate ||
        fieldMap.created_at ||
        String(obj.published_at || obj.publication_date || obj.date || obj.created_at || '')
    );
    if (!publishedAt && typeof obj.pubDate === 'number') {
      publishedAt = normalizeTimestamp(new Date(obj.pubDate * 1000).toISOString());
    }
    if (!publishedAt && typeof obj.epoch === 'number') {
      publishedAt = normalizeTimestamp(new Date(obj.epoch * 1000).toISOString());
    }

    const mediaImages: string[] = [];
    const mediaVideos: MediaVideo[] = [];
    const mediaAudio: string[] = [];
    for (const imgKey of [
      'image',
      'image_url',
      'thumbnail',
      'thumbnail_url',
      'poster',
      'cover',
      'avatar',
      'company_logo',
      'companyLogo',
      'logo',
    ]) {
      if (obj[imgKey]) addUniqueImage(mediaImages, String(obj[imgKey]), baseUrl);
    }
    if (fieldMap.image) addUniqueImage(mediaImages, fieldMap.image, baseUrl);
    for (const vidKey of ['video', 'video_url', 'stream_url', 'embed_url']) {
      if (typeof obj[vidKey] === 'string') {
        addUniqueVideo(mediaVideos, resolveVideoCandidate(String(obj[vidKey]), baseUrl, mediaImages[0], title));
      }
    }
    for (const audKey of ['audio', 'audio_url', 'podcast_url']) {
      if (typeof obj[audKey] === 'string') addUniqueAudio(mediaAudio, String(obj[audKey]), baseUrl);
    }

    const fullContent = (rawDesc || fieldMap.body || fieldMap.description || fieldMap.summary || '').slice(0, 3000);
    records.push({
      title,
      summary,
      url,
      guid: obj.id !== undefined ? String(obj.id) : obj.guid !== undefined ? String(obj.guid) : undefined,
      price_numeric: parsedPrice.numeric,
      currency: parsedPrice.currency,
      availability:
        fieldMap.availability ||
        (obj.price_change_percentage_24h !== undefined
          ? `${Number(obj.price_change_percentage_24h).toFixed(2)}% (24h)`
          : null),
      author: companyName,
      location: locationText || null,
      published_at: publishedAt,
      image_url: mediaImages[0] || fieldMap.image || null,
      media_images: mediaImages,
      media_videos: mediaVideos,
      media_audio: mediaAudio,
      favicon_url: null,
      full_content: fullContent || JSON.stringify(obj).slice(0, 1200),
      fields: fieldMap,
      raw_excerpt: fullContent.slice(0, 500) || JSON.stringify(obj).slice(0, 500),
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
    sourceType === 'sitemap' ||
    contentType.includes('xml') ||
    contentType.includes('rss') ||
    contentType.includes('atom') ||
    trimmed.startsWith('<?xml') ||
    trimmed.startsWith('<rss') ||
    trimmed.startsWith('<feed') ||
    trimmed.startsWith('<urlset') ||
    trimmed.startsWith('<sitemapindex')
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

  const mediaSummary = {
    images: new Set(extraction.records.flatMap((r) => r.media_images)).size,
    videos: new Set(extraction.records.flatMap((r) => r.media_videos.map((v) => v.url))).size,
    audio: new Set(extraction.records.flatMap((r) => r.media_audio)).size,
  };

  if (
    extraction.detectedType === 'rss' ||
    extraction.detectedType === 'atom' ||
    extraction.detectedType === 'sitemap' ||
    extraction.detectedType === 'json'
  ) {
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
      mediaSummary,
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
    mediaSummary,
    previewRecords: extraction.records.slice(0, 15),
    warnings: extraction.warnings,
  };
}
