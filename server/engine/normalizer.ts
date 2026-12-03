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

export interface ParsedSalary {
  minAnnual: number | null;
  maxAnnual: number | null;
  currency: string | null;
  rawMatch: string | null;
}

export function parseSalaryValue(raw: string | null | undefined): ParsedSalary {
  if (!raw || !String(raw).trim()) {
    return { minAnnual: null, maxAnnual: null, currency: null, rawMatch: null };
  }
  const text = String(raw).replace(/[\u2013\u2014]/g, '-');

  let currency: string | null = null;
  if (text.includes('£') || /\bGBP\b/i.test(text)) currency = 'GBP';
  else if (text.includes('€') || /\bEUR\b/i.test(text)) currency = 'EUR';
  else if (text.includes('$') || /\bUSD\b/i.test(text)) currency = 'USD';

  // Check explicit hourly rate e.g. $55/hr, $45 - $65 per hour
  const hourlyMatch = text.match(
    /(?:[$£€]\s*|USD\s*|GBP\s*|EUR\s*)?([0-9]{2,3}(?:\.[0-9]{1,2})?)(?:\s*[-–to]+\s*(?:[$£€]\s*)?([0-9]{2,3}(?:\.[0-9]{1,2})?))?\s*(?:\/|\bper\s+)(?:hr|hour)\b/i
  );
  if (hourlyMatch) {
    const low = Number.parseFloat(hourlyMatch[1]) * 2080;
    const high = hourlyMatch[2] ? Number.parseFloat(hourlyMatch[2]) * 2080 : low;
    if (Number.isFinite(low) && low >= 15_000 && high <= 1_000_000) {
      return {
        minAnnual: Math.round(low),
        maxAnnual: Math.round(high),
        currency: currency || 'USD',
        rawMatch: hourlyMatch[0].trim(),
      };
    }
  }

  // Check monthly rate e.g. $5,000/mo or $5000 per month
  const monthlyMatch = text.match(
    /(?:[$£€]\s*|USD\s*|GBP\s*|EUR\s*)([0-9]{3,5}(?:,[0-9]{3})?)(?:\s*[-–to]+\s*(?:[$£€]\s*)?([0-9]{3,5}(?:,[0-9]{3})?))?\s*(?:\/|\bper\s+)(?:mo|month)\b/i
  );
  if (monthlyMatch) {
    const low = Number.parseFloat(monthlyMatch[1].replace(/,/g, '')) * 12;
    const high = monthlyMatch[2] ? Number.parseFloat(monthlyMatch[2].replace(/,/g, '')) * 12 : low;
    if (Number.isFinite(low) && low >= 6_000) {
      return {
        minAnnual: Math.round(low),
        maxAnnual: Math.round(high),
        currency: currency || 'USD',
        rawMatch: monthlyMatch[0].trim(),
      };
    }
  }

  // Match annual salary patterns e.g. $120,000, $95k - $130k, 85k-110k, USD 90,000
  const values: number[] = [];
  let rawMatch: string | null = null;
  const kPattern = /(?:[$£€]\s*|\b(?:USD|GBP|EUR)\s+)?([0-9]{2,3}(?:\.[0-9]+)?)\s*k\b/gi;
  let m: RegExpExecArray | null;
  while ((m = kPattern.exec(text)) !== null) {
    const num = Number.parseFloat(m[1]) * 1000;
    if (Number.isFinite(num) && num >= 15_000 && num <= 2_000_000) {
      values.push(Math.round(num));
      if (!rawMatch) rawMatch = m[0].trim();
    }
  }

  const fullPattern = /(?:[$£€]\s*|\b(?:USD|GBP|EUR)\s+)([0-9]{2,3},[0-9]{3}(?:\.[0-9]{1,2})?|[0-9]{5,7})/gi;
  while ((m = fullPattern.exec(text)) !== null) {
    const num = Number.parseFloat(m[1].replace(/,/g, ''));
    if (Number.isFinite(num) && num >= 15_000 && num <= 2_000_000) {
      values.push(Math.round(num));
      if (!rawMatch) rawMatch = m[0].trim();
    }
  }

  if (values.length === 0) {
    return { minAnnual: null, maxAnnual: null, currency, rawMatch: null };
  }

  return {
    minAnnual: Math.min(...values),
    maxAnnual: Math.max(...values),
    currency: currency || 'USD',
    rawMatch,
  };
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
