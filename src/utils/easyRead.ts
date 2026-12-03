import { CATEGORY_LABELS } from '../constants/categories';
import type { CollectedItem } from '../types/omniradar';

export interface EasyItemSummary {
  id: number;
  title: string;
  website: string;
  category: string;
  headlineFact: string | null;
  quickSentence: string;
  bullets: string[];
  detailsList: Array<{ label: string; value: string }>;
  url: string;
}

export interface EasyCollectionDigest {
  heading: string;
  intro: string;
  totalItems: number;
  withPricesCount: number;
  withMediaCount: number;
  highlights: string[];
  itemSummaries: EasyItemSummary[];
}

function cleanPlainProse(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function splitCleanSentences(text: string): string[] {
  const cleaned = cleanPlainProse(text);
  if (!cleaned) return [];
  const rawParts = cleaned.split(/(?<=[.!?])\s+(?=[A-Z0-9$£€"'(])/);
  const out: string[] = [];
  for (const part of rawParts) {
    const trimmed = part.trim().replace(/^[-•*·]+\s*/, '');
    if (trimmed.length >= 18) {
      out.push(trimmed.length > 210 ? `${trimmed.slice(0, 207).trimEnd()}...` : trimmed);
    }
  }
  return out;
}

function pickKeySentences(sentences: string[], maxCount = 4): string[] {
  if (sentences.length <= maxCount) return sentences;

  const scored = sentences.map((s, idx) => {
    let score = idx === 0 ? 5 : idx === 1 ? 3 : 1;
    if (/([$£€₹]\s?\d|\d+\s?(%|usd|eur|gbp|year|yr|month|week|day|remote|hybrid|free|off|sale|salary))/i.test(s)) {
      score += 4;
    }
    if (/(require|include|offer|apply|deadline|launch|announc|report|found|salary|price|benefit|role|team)/i.test(s)) {
      score += 2;
    }
    if (s.length > 180) score -= 1;
    return { s, idx, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCount)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.s);
}

export function summarizeSingleItemForEasyReading(item: CollectedItem): EasyItemSummary {
  const nd = item.normalized_data || {};
  const website = item.source_name || 'Watched Website';
  const category = CATEGORY_LABELS[item.module_slug] || item.module_slug.replace(/_/g, ' ');

  let headlineFact: string | null = null;
  if (item.price_numeric !== null && item.price_numeric !== undefined) {
    headlineFact = `${item.currency || 'USD'} ${item.price_numeric.toFixed(2)}`;
  } else if (typeof nd.salary === 'string' && nd.salary.trim()) {
    headlineFact = nd.salary.trim();
  }

  const detailsList: Array<{ label: string; value: string }> = [];
  if (headlineFact) {
    detailsList.push({
      label: item.price_numeric !== null ? 'Price' : 'Salary / Pay',
      value: headlineFact,
    });
  }
  if (item.availability) {
    detailsList.push({ label: 'Status', value: cleanPlainProse(item.availability) });
  }
  if (item.author) {
    detailsList.push({
      label: item.module_slug.includes('job') || item.module_slug.includes('freelance') ? 'Company' : 'By',
      value: cleanPlainProse(item.author),
    });
  }
  if (item.location) {
    detailsList.push({ label: 'Place', value: cleanPlainProse(item.location) });
  }

  const fullText = cleanPlainProse(
    (typeof nd.full_content === 'string' && nd.full_content.trim()) || item.summary || ''
  );

  const sentences = splitCleanSentences(fullText);
  const bullets = pickKeySentences(sentences, 4);

  let quickSentence = '';
  if (bullets.length > 0) {
    quickSentence = bullets[0];
  } else if (fullText) {
    quickSentence = fullText.length > 180 ? `${fullText.slice(0, 177).trimEnd()}...` : fullText;
  } else {
    quickSentence = `${item.title} from ${website}.`;
  }

  const extraBullets = bullets.length > 1 ? bullets : bullets.length === 1 ? bullets : [quickSentence];

  return {
    id: item.id,
    title: cleanPlainProse(item.title),
    website,
    category,
    headlineFact,
    quickSentence,
    bullets: extraBullets,
    detailsList,
    url: item.canonical_url,
  };
}

export function summarizeCollectionForEasyReading(
  items: CollectedItem[],
  heading = 'Easy-Read Summary'
): EasyCollectionDigest {
  const summaries = items.slice(0, 25).map(summarizeSingleItemForEasyReading);
  const withPricesCount = items.filter(
    (it) => it.price_numeric !== null || Boolean(it.normalized_data?.salary)
  ).length;
  const withMediaCount = items.filter((it) => {
    const nd = it.normalized_data || {};
    return (
      Boolean(nd.image_url) ||
      (Array.isArray(nd.media_images) && nd.media_images.length > 0) ||
      (Array.isArray(nd.media_videos) && nd.media_videos.length > 0) ||
      (Array.isArray(nd.media_audio) && nd.media_audio.length > 0)
    );
  }).length;

  const uniqueSites = Array.from(new Set(items.map((it) => it.source_name).filter(Boolean)));
  const highlights: string[] = [];

  if (summaries.length > 0) {
    highlights.push(`Top finding: ${summaries[0].title}${summaries[0].headlineFact ? ` (${summaries[0].headlineFact})` : ''}.`);
  }
  const priced = items.filter((it) => it.price_numeric !== null && Number.isFinite(it.price_numeric));
  if (priced.length > 0) {
    const lowest = priced.reduce((a, b) => ((a.price_numeric ?? 0) <= (b.price_numeric ?? 0) ? a : b));
    highlights.push(
      `Lowest price spotted: ${lowest.title} at ${lowest.currency || 'USD'} ${Number(lowest.price_numeric).toFixed(2)}.`
    );
  }
  const salaried = summaries.filter((s) => s.detailsList.some((d) => d.label.includes('Salary')));
  if (salaried.length > 0) {
    const firstSal = salaried[0];
    highlights.push(`Highlighted pay listed on "${firstSal.title}": ${firstSal.headlineFact}.`);
  }
  if (uniqueSites.length > 1) {
    highlights.push(`Gathered from ${uniqueSites.length} websites: ${uniqueSites.slice(0, 4).join(', ')}${uniqueSites.length > 4 ? '…' : ''}.`);
  }

  const intro =
    items.length === 0
      ? 'There are no saved items to summarize yet. Check a website first and open Easy-Read Summary again.'
      : `Here is the short, easy-to-read version of ${items.length} ${items.length === 1 ? 'item' : 'items'}${uniqueSites.length === 1 ? ` from ${uniqueSites[0]}` : ''}.`;

  return {
    heading,
    intro,
    totalItems: items.length,
    withPricesCount,
    withMediaCount,
    highlights,
    itemSummaries: summaries,
  };
}
