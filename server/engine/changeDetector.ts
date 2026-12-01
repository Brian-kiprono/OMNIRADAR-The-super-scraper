export interface ExistingItemSnapshot {
  id: number;
  title: string;
  summary: string;
  content_hash: string;
  price_numeric: number | null;
  currency: string | null;
  availability: string | null;
  raw_excerpt: string;
  normalized_data: string;
}

export interface IncomingItemSnapshot {
  title: string;
  summary: string;
  content_hash: string;
  price_numeric: number | null;
  currency: string | null;
  availability: string | null;
  raw_excerpt: string;
  fields: Record<string, string>;
}

export interface DetectedChange {
  changeType:
    | 'new_item'
    | 'price_drop'
    | 'price_increase'
    | 'availability_change'
    | 'content_changed'
    | 'field_changed';
  summary: string;
  previousValue: string | null;
  currentValue: string | null;
  diffDetails: Record<string, unknown>;
  priceDiff?: number;
  pctChange?: number;
  shouldNotify: boolean;
}

export interface ConditionConfig {
  alert_on_new?: boolean;
  alert_on_change?: boolean;
  price_below?: number | null;
  min_drop_pct?: number | null;
  keyword_match?: string;
}

function matchesKeywords(item: IncomingItemSnapshot, keywordExpr?: string): boolean {
  if (!keywordExpr || !keywordExpr.trim()) return true;
  const terms = keywordExpr
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = `${item.title} ${item.summary} ${item.raw_excerpt}`.toLowerCase();
  return terms.some((term) => haystack.includes(term));
}

export function detectChanges(
  existing: ExistingItemSnapshot | null,
  incoming: IncomingItemSnapshot,
  moduleSlug: string,
  conditions: ConditionConfig = {}
): DetectedChange[] {
  const keywordOk = matchesKeywords(incoming, conditions.keyword_match);

  if (!existing) {
    const alertOnNew = conditions.alert_on_new !== false;
    const priceTrigger =
      conditions.price_below !== null &&
      conditions.price_below !== undefined &&
      incoming.price_numeric !== null &&
      incoming.price_numeric <= conditions.price_below;

    const shouldNotify =
      keywordOk &&
      (priceTrigger || (alertOnNew && moduleSlug !== 'website_changes'));

    return [
      {
        changeType: 'new_item',
        summary:
          incoming.price_numeric !== null
            ? `New item tracked: ${incoming.title} (${incoming.currency || 'USD'} ${incoming.price_numeric.toFixed(2)})`
            : `New discovery: ${incoming.title}`,
        previousValue: null,
        currentValue: incoming.price_numeric !== null ? String(incoming.price_numeric) : incoming.title,
        diffDetails: {
          title: incoming.title,
          price: incoming.price_numeric,
          availability: incoming.availability,
        },
        shouldNotify,
      },
    ];
  }

  const changes: DetectedChange[] = [];

  // 1. Price comparison
  if (
    existing.price_numeric !== null &&
    incoming.price_numeric !== null &&
    existing.price_numeric !== incoming.price_numeric
  ) {
    const prev = existing.price_numeric;
    const curr = incoming.price_numeric;
    const diff = Number((curr - prev).toFixed(2));
    const pct = prev > 0 ? Number((((curr - prev) / prev) * 100).toFixed(2)) : 0;
    const isDrop = curr < prev;

    let meetsThreshold = conditions.alert_on_change !== false;
    if (isDrop && conditions.min_drop_pct !== null && conditions.min_drop_pct !== undefined) {
      meetsThreshold = Math.abs(pct) >= conditions.min_drop_pct;
    }
    if (isDrop && conditions.price_below !== null && conditions.price_below !== undefined) {
      meetsThreshold = curr <= conditions.price_below;
    }

    changes.push({
      changeType: isDrop ? 'price_drop' : 'price_increase',
      summary: `${incoming.title}: price ${isDrop ? 'dropped' : 'increased'} from ${prev.toFixed(2)} to ${curr.toFixed(2)} (${pct > 0 ? '+' : ''}${pct}%)`,
      previousValue: prev.toFixed(2),
      currentValue: curr.toFixed(2),
      priceDiff: diff,
      pctChange: pct,
      diffDetails: {
        previous_price: prev,
        current_price: curr,
        difference: diff,
        percentage_change: pct,
        currency: incoming.currency || existing.currency || 'USD',
      },
      shouldNotify: keywordOk && meetsThreshold,
    });
  }

  // 2. Availability comparison
  const prevAvail = (existing.availability || '').trim();
  const currAvail = (incoming.availability || '').trim();
  if (prevAvail && currAvail && prevAvail.toLowerCase() !== currAvail.toLowerCase()) {
    changes.push({
      changeType: 'availability_change',
      summary: `${incoming.title}: availability changed from "${prevAvail}" to "${currAvail}"`,
      previousValue: prevAvail,
      currentValue: currAvail,
      diffDetails: { previous_availability: prevAvail, current_availability: currAvail },
      shouldNotify: keywordOk && conditions.alert_on_change !== false,
    });
  }

  // 3. Content / field hash comparison
  if (existing.content_hash !== incoming.content_hash) {
    let prevFields: Record<string, string> = {};
    try {
      prevFields = JSON.parse(existing.normalized_data || '{}');
    } catch {
      prevFields = {};
    }

    const changedFields: Array<{ field: string; before: string; after: string }> = [];
    const allKeys = new Set([...Object.keys(prevFields), ...Object.keys(incoming.fields)]);
    for (const k of allKeys) {
      const before = String(prevFields[k] ?? '');
      const after = String(incoming.fields[k] ?? '');
      if (before !== after && k !== 'price' && k !== 'availability') {
        changedFields.push({
          field: k,
          before: before.slice(0, 400),
          after: after.slice(0, 400),
        });
      }
    }

    if (changedFields.length > 0 || (changes.length === 0 && existing.raw_excerpt !== incoming.raw_excerpt)) {
      changes.push({
        changeType: changedFields.length > 0 ? 'field_changed' : 'content_changed',
        summary: `${incoming.title}: content updated (${changedFields.map((c) => c.field).join(', ') || 'page text'})`,
        previousValue: existing.raw_excerpt.slice(0, 400),
        currentValue: incoming.raw_excerpt.slice(0, 400),
        diffDetails: {
          previous_hash: existing.content_hash,
          current_hash: incoming.content_hash,
          changed_fields: changedFields,
        },
        shouldNotify: keywordOk && conditions.alert_on_change !== false,
      });
    }
  }

  return changes;
}
