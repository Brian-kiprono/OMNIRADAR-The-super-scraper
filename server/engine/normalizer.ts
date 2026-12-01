import crypto from 'crypto';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
]);

export function normalizeUrl(rawUrl: string, baseUrl?: string): string {
  if (!rawUrl || !rawUrl.trim()) return '';
  try {
    const resolved = baseUrl ? new URL(rawUrl.trim(), baseUrl) : new URL(rawUrl.trim());
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return '';
    }
    resolved.hash = '';
    resolved.hostname = resolved.hostname.toLowerCase();
    if (resolved.pathname.length > 1) {
      resolved.pathname = resolved.pathname.replace(/\/+$/, '') || '/';
    }

    const cleanParams = new URLSearchParams();
    const entries = Array.from(resolved.searchParams.entries())
      .filter(([k]) => !TRACKING_PARAMS.has(k.toLowerCase()))
      .sort(([a], [b]) => a.localeCompare(b));
    for (const [k, v] of entries) {
      cleanParams.append(k, v);
    }
    resolved.search = cleanParams.toString() ? `?${cleanParams.toString()}` : '';

    return resolved.toString();
  } catch {
    return '';
  }
}

export interface ParsedPrice {
  numeric: number | null;
  currency: string | null;
}

export function parsePriceValue(raw: string | number | null | undefined): ParsedPrice {
  if (raw === null || raw === undefined) {
    return { numeric: null, currency: null };
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { numeric: raw, currency: 'USD' } : { numeric: null, currency: null };
  }
  const text = String(raw).trim();
  if (!text) return { numeric: null, currency: null };

  let currency: string | null = null;
  if (text.includes('£') || /\bGBP\b/i.test(text)) currency = 'GBP';
  else if (text.includes('€') || /\bEUR\b/i.test(text)) currency = 'EUR';
  else if (text.includes('¥') || /\bJPY\b/i.test(text)) currency = 'JPY';
  else if (text.includes('$') || /\bUSD\b/i.test(text)) currency = 'USD';

  // Match standard decimal numbers like 1,299.99 or 49.90 or 49,90
  const match = text.match(/([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/);
  if (!match) {
    return { numeric: null, currency };
  }

  const cleaned = match[1].replace(/,/g, '');
  const numeric = Number.parseFloat(cleaned);
  if (!Number.isFinite(numeric)) {
    return { numeric: null, currency };
  }

  return { numeric, currency: currency || 'USD' };
}

export function cleanText(input: string | null | undefined): string {
  if (!input) return '';
  return String(input).replace(/\s+/g, ' ').trim();
}

export function normalizeTimestamp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function computeStableKey(
  sourceId: number,
  canonicalUrl: string,
  guidOrId: string | undefined,
  title: string
): string {
  const identityBasis = guidOrId?.trim() || canonicalUrl.trim() || title.trim().toLowerCase();
  return crypto.createHash('sha256').update(`${sourceId}::${identityBasis}`).digest('hex');
}

export function computeContentHash(
  fields: Record<string, unknown>,
  ignoredFields: string[] = []
): string {
  const ignoredSet = new Set(ignoredFields.map((f) => f.toLowerCase()));
  const filtered: Record<string, unknown> = {};
  for (const key of Object.keys(fields).sort()) {
    if (ignoredSet.has(key.toLowerCase())) continue;
    filtered[key] = fields[key];
  }
  return crypto.createHash('sha256').update(JSON.stringify(filtered)).digest('hex');
}
