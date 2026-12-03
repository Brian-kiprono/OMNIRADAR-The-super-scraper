import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';
import { getDb, resetDbConnection } from '../db/database.ts';

export type ExportFormat = 'readable_html' | 'txt' | 'csv' | 'json' | 'excel_xml';

export interface ExportFilters {
  moduleSlug?: string;
  sourceId?: number;
  search?: string;
  savedOnly?: boolean;
  fields?: string[];
  deduplicateByUrl?: boolean;
}

export interface GeneratedDataset {
  exportId: number;
  filename: string;
  mimeType: string;
  content: string;
  totalRows: number;
  skippedRows: number;
}

const FRIENDLY_FIELD_LABELS: Record<string, string> = {
  id: 'Item Number',
  module_slug: 'Category',
  source_name: 'Website',
  title: 'Title',
  price_numeric: 'Price',
  currency: 'Currency',
  availability: 'Availability',
  author: 'Written By',
  location: 'Location',
  canonical_url: 'Website Link',
  summary: 'Short Summary',
  full_content: 'Full Story & Details',
  media_images: 'Pictures',
  media_videos: 'Videos',
  media_audio: 'Audio Clips',
  published_at: 'Published Date',
  first_seen_at: 'First Found',
  last_seen_at: 'Last Checked',
  observation_count: 'Times Checked',
};

const DEFAULT_CATEGORY_NAMES: Record<string, string> = {
  price_tracker: 'Price Drops',
  deals_coupons: 'Deals & Coupons',
  stock_availability: 'Back in Stock',
  real_estate: 'Homes & Rentals',
  crypto_stocks: 'Crypto & Stocks',
  travel_flights: 'Flights & Hotels',
  competitor_monitor: 'Competitors',
  job_monitor: 'Job Openings',
  freelance_gigs: 'Freelance Gigs',
  news_aggregator: 'News & Blogs',
  website_changes: 'Page Changes',
  software_releases: 'App Updates',
  research_monitor: 'Research Papers',
  social_monitor: 'Social & Forums',
  events_tickets: 'Events & Tickets',
  gov_legal: 'Laws & Rules',
  custom_monitor: 'Anything Else',
};

function friendlyDate(raw: unknown): string {
  if (!raw || typeof raw !== 'string') return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  // Prevent CSV formula injection in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function escapeXml(val: unknown): string {
  return String(val === null || val === undefined ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeHtml(val: unknown): string {
  return String(val === null || val === undefined ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url) return false;
  return /^https?:\/\//i.test(url);
}

function loadCategoryLookup(): Record<string, string> {
  const map: Record<string, string> = { ...DEFAULT_CATEGORY_NAMES };
  try {
    const db = getDb();
    const mods = db.prepare(`SELECT slug, name FROM modules`).all() as Array<{ slug: string; name: string }>;
    for (const m of mods) {
      if (m.slug && m.name) map[m.slug] = m.name;
    }
  } catch {
    // fallback to built-in map
  }
  return map;
}

function formatFieldForHumans(
  field: string,
  row: Record<string, any>,
  extra: Record<string, any>,
  categoryLookup: Record<string, string>,
  preserveNumbers = false
): unknown {
  if (field === 'module_slug') {
    return categoryLookup[row.module_slug] || String(row.module_slug || '').replace(/_/g, ' ');
  }
  if (field === 'published_at' || field === 'first_seen_at' || field === 'last_seen_at') {
    return friendlyDate(row[field]);
  }
  if (field === 'price_numeric') {
    const num = row.price_numeric;
    if (num === null || num === undefined || num === '') return '';
    const n = Number(num);
    if (!Number.isFinite(n)) return '';
    return preserveNumbers ? n : `${row.currency || 'USD'} ${n.toFixed(2)}`;
  }
  if (field === 'observation_count') {
    const count = Number(row.observation_count || 1);
    return preserveNumbers ? count : count === 1 ? '1 time' : `${count} times`;
  }
  if (field === 'full_content') {
    return (typeof extra.full_content === 'string' && extra.full_content.trim()) || row.summary || '';
  }
  if (field === 'media_images') {
    const list: string[] = [];
    if (typeof extra.image_url === 'string' && extra.image_url) list.push(extra.image_url);
    if (Array.isArray(extra.media_images)) {
      for (const u of extra.media_images) {
        if (typeof u === 'string' && u && !list.includes(u)) list.push(u);
      }
    }
    return list.join(' | ');
  }
  if (field === 'media_videos') {
    if (!Array.isArray(extra.media_videos) || extra.media_videos.length === 0) return '';
    return extra.media_videos
      .map((v: any) => (v?.title ? `${v.title} (${v.url})` : String(v?.url || '')))
      .filter(Boolean)
      .join(' | ');
  }
  if (field === 'media_audio') {
    if (!Array.isArray(extra.media_audio) || extra.media_audio.length === 0) return '';
    return extra.media_audio.filter((a: any) => typeof a === 'string').join(' | ');
  }

  const raw = row[field] !== undefined ? row[field] : extra[field] ?? '';
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'object') return JSON.stringify(raw);
  return raw;
}

export function buildDatasetExport(
  format: ExportFormat,
  name: string,
  filters: ExportFilters = {}
): GeneratedDataset {
  const db = getDb();
  const categoryLookup = loadCategoryLookup();
  const clauses: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (filters.moduleSlug) {
    clauses.push('ci.module_slug = ?');
    params.push(filters.moduleSlug);
  }
  if (filters.sourceId) {
    clauses.push('ci.source_id = ?');
    params.push(filters.sourceId);
  }
  if (filters.savedOnly) {
    clauses.push('ci.is_saved = 1');
  }
  if (filters.search && filters.search.trim()) {
    clauses.push('(ci.title LIKE ? OR ci.summary LIKE ?)');
    const q = `%${filters.search.trim()}%`;
    params.push(q, q);
  }

  const rows = db
    .prepare(
      `SELECT ci.*, s.name AS source_name
       FROM collected_items ci
       LEFT JOIN sources s ON s.id = ci.source_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY ci.last_seen_at DESC
       LIMIT 5000`
    )
    .all(...params) as Array<Record<string, any>>;

  const seenUrls = new Set<string>();
  const validEntries: Array<{
    row: Record<string, any>;
    extra: Record<string, any>;
    spreadsheetValues: Record<string, unknown>;
    friendlyRecord: Record<string, unknown>;
  }> = [];
  let skippedRows = 0;

  const selectedFields =
    filters.fields && filters.fields.length > 0
      ? filters.fields
      : [
          'source_name',
          'module_slug',
          'title',
          'price_numeric',
          'availability',
          'author',
          'location',
          'summary',
          'canonical_url',
          'last_seen_at',
          'observation_count',
        ];

  const preserveNums = format === 'csv' || format === 'excel_xml';

  for (const row of rows) {
    if (!row.title) {
      skippedRows += 1;
      continue;
    }
    if (filters.deduplicateByUrl && row.canonical_url) {
      if (seenUrls.has(row.canonical_url)) {
        skippedRows += 1;
        continue;
      }
      seenUrls.add(row.canonical_url);
    }

    let extra: Record<string, any> = {};
    try {
      extra = JSON.parse(row.normalized_data || '{}');
    } catch {
      extra = {};
    }

    const spreadsheetValues: Record<string, unknown> = {};
    const friendlyRecord: Record<string, unknown> = {};
    for (const f of selectedFields) {
      const label = FRIENDLY_FIELD_LABELS[f] || f.replace(/_/g, ' ');
      const val = formatFieldForHumans(f, row, extra, categoryLookup, preserveNums);
      spreadsheetValues[f] = val;
      if (val !== '' && val !== null && val !== undefined) {
        friendlyRecord[label] = val;
      }
    }

    validEntries.push({ row, extra, spreadsheetValues, friendlyRecord });
  }

  const safeSlug =
    (name || 'omniradar-saved-items')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-|-$/g, '') || 'omniradar-saved-items';

  const friendlyHeaders = selectedFields.map((f) => FRIENDLY_FIELD_LABELS[f] || f.replace(/_/g, ' '));
  const exportedLabel = friendlyDate(new Date().toISOString());

  let content = '';
  let mimeType = 'text/html; charset=utf-8';
  let ext = 'html';

  if (format === 'readable_html') {
    ext = 'html';
    mimeType = 'text/html; charset=utf-8';
    const cardsHtml =
      validEntries.length === 0
        ? `<div class="empty">Nothing has been saved for this selection yet. Check a website first and download again!</div>`
        : validEntries
            .map(({ row, extra }, idx) => {
              const cat = categoryLookup[row.module_slug] || String(row.module_slug || '').replace(/_/g, ' ');
              const site = row.source_name || 'Watched Website';
              const priceText =
                row.price_numeric !== null && row.price_numeric !== undefined
                  ? `${row.currency || 'USD'} ${Number(row.price_numeric).toFixed(2)}`
                  : typeof extra.salary === 'string' && extra.salary
                    ? extra.salary
                    : '';
              const story =
                (typeof extra.full_content === 'string' && extra.full_content.trim()) ||
                (typeof row.summary === 'string' && row.summary.trim()) ||
                '';
              const thumb =
                (typeof extra.image_url === 'string' && isSafeHttpUrl(extra.image_url) && extra.image_url) ||
                (Array.isArray(extra.media_images) && isSafeHttpUrl(extra.media_images[0]) && extra.media_images[0]) ||
                '';
              const videos: Array<{ url: string; title?: string }> = Array.isArray(extra.media_videos)
                ? extra.media_videos.filter((v: any) => v && isSafeHttpUrl(v.url))
                : [];
              const audioList: string[] = Array.isArray(extra.media_audio)
                ? extra.media_audio.filter((a: any) => isSafeHttpUrl(a))
                : [];

              const infoChips = [
                row.availability ? `Status: ${row.availability}` : '',
                row.author ? `By: ${row.author}` : '',
                row.location ? `Place: ${row.location}` : '',
              ].filter(Boolean);

              return `
                <article class="card">
                  <div class="card-top">
                    <span class="badge">#${idx + 1} · ${escapeHtml(site)} · ${escapeHtml(cat)}</span>
                    ${priceText ? `<span class="price">${escapeHtml(priceText)}</span>` : ''}
                  </div>
                  <div class="card-body">
                    ${
                      thumb
                        ? `<img class="thumb" src="${escapeHtml(thumb)}" alt="${escapeHtml(row.title)}" referrerpolicy="no-referrer" onerror="this.style.display='none'" />`
                        : ''
                    }
                    <div class="text-col">
                      <h2>${escapeHtml(row.title)}</h2>
                      ${story ? `<p class="story">${escapeHtml(story)}</p>` : ''}
                      ${
                        infoChips.length > 0
                          ? `<p class="details">${escapeHtml(infoChips.join('  ·  '))}</p>`
                          : ''
                      }
                      ${
                        videos.length > 0 || audioList.length > 0
                          ? `<div class="media-links">
                              ${videos
                                .map(
                                  (v, vIdx) =>
                                    `<a class="media-btn" href="${escapeHtml(v.url)}" target="_blank" rel="noreferrer">Watch Video ${videos.length > 1 ? vIdx + 1 : ''}</a>`
                                )
                                .join('')}
                              ${audioList
                                .map(
                                  (a, aIdx) =>
                                    `<a class="media-btn" href="${escapeHtml(a)}" target="_blank" rel="noreferrer">Listen Audio ${audioList.length > 1 ? aIdx + 1 : ''}</a>`
                                )
                                .join('')}
                             </div>`
                          : ''
                      }
                      <div class="card-footer">
                        <span>First found: ${escapeHtml(friendlyDate(row.first_seen_at) || 'Today')} · Last checked: ${escapeHtml(friendlyDate(row.last_seen_at) || 'Today')}</span>
                        ${
                          isSafeHttpUrl(row.canonical_url)
                            ? `<a class="open-link" href="${escapeHtml(row.canonical_url)}" target="_blank" rel="noreferrer">Open Original Website ↗</a>`
                            : ''
                        }
                      </div>
                    </div>
                  </div>
                </article>`;
            })
            .join('\n');

    content = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(name || 'What OMNIRADAR Found')}</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #f6f8fb; color: #0f172a; margin: 0; padding: 28px 18px; line-height: 1.6; }
    .wrap { max-width: 900px; margin: 0 auto; }
    .hero { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 24px 28px; margin-bottom: 22px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px; }
    .hero h1 { margin: 0 0 6px; font-size: 26px; color: #0f172a; }
    .hero p { margin: 0; color: #475569; font-size: 15px; }
    .print-btn { background: #0284c7; color: #ffffff; border: 0; border-radius: 12px; padding: 10px 18px; font-size: 14px; font-weight: 600; cursor: pointer; }
    .card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 24px; margin-bottom: 16px; }
    .card-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 10px; }
    .badge { font-size: 13px; font-weight: 600; color: #0369a1; }
    .price { font-size: 16px; font-weight: 700; color: #047857; background: #ecfdf5; padding: 4px 12px; border-radius: 10px; }
    .card-body { display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start; }
    .thumb { width: 140px; height: 110px; object-fit: cover; border-radius: 12px; border: 1px solid #e2e8f0; flex-shrink: 0; }
    .text-col { flex: 1; min-width: 240px; }
    h2 { margin: 0 0 8px; font-size: 19px; color: #0f172a; }
    .story { margin: 0 0 10px; font-size: 15px; color: #334155; }
    .details { margin: 0 0 10px; font-size: 14px; color: #475569; font-weight: 500; }
    .media-links { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
    .media-btn { display: inline-block; font-size: 13px; font-weight: 600; color: #0369a1; background: #f0f9ff; border: 1px solid #bae6fd; padding: 5px 12px; border-radius: 8px; text-decoration: none; }
    .card-footer { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; font-size: 13px; color: #64748b; padding-top: 10px; border-top: 1px solid #f1f5f9; }
    .open-link { color: #0284c7; font-weight: 600; text-decoration: none; }
    .open-link:hover { text-decoration: underline; }
    .empty { background: #ffffff; border: 1px dashed #cbd5e1; border-radius: 16px; padding: 36px; text-align: center; color: #475569; font-size: 16px; }
    @media print { body { background: #fff; padding: 0; } .print-btn { display: none; } .card { break-inside: avoid; } }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <div>
        <h1>What OMNIRADAR Found for You</h1>
        <p>Saved on ${escapeHtml(exportedLabel)} · ${validEntries.length} ${validEntries.length === 1 ? 'item' : 'items'} ready to read</p>
      </div>
      <button class="print-btn" onclick="window.print()">Print or Save as PDF</button>
    </header>
    ${cardsHtml}
  </div>
</body>
</html>`;
  } else if (format === 'txt') {
    ext = 'txt';
    mimeType = 'text/plain; charset=utf-8';
    const lines: string[] = [
      '============================================================',
      'WHAT OMNIRADAR FOUND FOR YOU',
      `Saved on: ${exportedLabel}`,
      `Total items: ${validEntries.length}`,
      '============================================================',
      '',
    ];
    if (validEntries.length === 0) {
      lines.push('Nothing has been saved for this selection yet.');
    } else {
      validEntries.forEach(({ row, extra }, idx) => {
        const cat = categoryLookup[row.module_slug] || String(row.module_slug || '').replace(/_/g, ' ');
        const site = row.source_name || 'Watched Website';
        lines.push(`${idx + 1}. ${row.title}`);
        lines.push(`   From: ${site} (${cat})`);
        if (row.price_numeric !== null && row.price_numeric !== undefined) {
          lines.push(`   Price: ${row.currency || 'USD'} ${Number(row.price_numeric).toFixed(2)}`);
        } else if (typeof extra.salary === 'string' && extra.salary) {
          lines.push(`   Pay / Salary: ${extra.salary}`);
        }
        if (row.availability) lines.push(`   Availability: ${row.availability}`);
        if (row.author) lines.push(`   Written by: ${row.author}`);
        if (row.location) lines.push(`   Location: ${row.location}`);
        const story =
          (typeof extra.full_content === 'string' && extra.full_content.trim()) ||
          (typeof row.summary === 'string' && row.summary.trim()) ||
          '';
        if (story) lines.push(`   Story / Details: ${story}`);
        if (row.canonical_url) lines.push(`   Website link: ${row.canonical_url}`);
        lines.push(`   Last checked: ${friendlyDate(row.last_seen_at) || 'Today'}`);
        lines.push('');
      });
    }
    content = lines.join('\r\n');
  } else if (format === 'csv') {
    ext = 'csv';
    mimeType = 'text/csv; charset=utf-8';
    const header = friendlyHeaders.map(escapeCsvCell).join(',');
    const bodyLines = validEntries.map(({ spreadsheetValues }) =>
      selectedFields.map((f) => escapeCsvCell(spreadsheetValues[f])).join(',')
    );
    // Prepend UTF-8 BOM so Excel opens currencies & symbols cleanly
    content = '\uFEFF' + [header, ...bodyLines].join('\r\n');
  } else if (format === 'excel_xml') {
    ext = 'xls';
    mimeType = 'application/vnd.ms-excel; charset=utf-8';
    const headerRow = `<Row>${friendlyHeaders
      .map((h) => `<Cell ss:StyleID="hdr"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
      .join('')}</Row>`;
    const dataRows = validEntries
      .map(
        ({ spreadsheetValues }) =>
          `<Row>${selectedFields
            .map((f) => {
              const v = spreadsheetValues[f];
              const isNum = typeof v === 'number' && Number.isFinite(v);
              return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(v)}</Data></Cell>`;
            })
            .join('')}</Row>`
      )
      .join('');
    content = `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="hdr"><Font ss:Bold="1"/></Style></Styles><Worksheet ss:Name="Saved Items"><Table>${headerRow}${dataRows}</Table></Worksheet></Workbook>`;
  } else {
    ext = 'json';
    mimeType = 'application/json; charset=utf-8';
    content = JSON.stringify(
      {
        title: 'What OMNIRADAR Found for You',
        saved_on: exportedLabel,
        total_items: validEntries.length,
        duplicates_skipped: skippedRows,
        items: validEntries.map((e) => e.friendlyRecord),
      },
      null,
      2
    );
  }

  const ins = db
    .prepare(
      `INSERT INTO dataset_exports (name, format, filters_json, total_rows, skipped_rows, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'completed', ?)`
    )
    .run(
      name || safeSlug,
      format,
      JSON.stringify(filters),
      validEntries.length,
      skippedRows,
      new Date().toISOString()
    );

  return {
    exportId: Number(ins.lastInsertRowid),
    filename: `${safeSlug}.${ext}`,
    mimeType,
    content,
    totalRows: validEntries.length,
    skippedRows,
  };
}

export function createDatabaseBackupBuffer(): { filename: string; buffer: Buffer } {
  const db = getDb();
  const backupsDir = path.resolve(config.dataDir, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupsDir, `omniradar-backup-${stamp}.db`);

  // Safe consistent SQLite snapshot using VACUUM INTO
  const escapedPath = backupFile.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escapedPath}'`);
  const buffer = fs.readFileSync(backupFile);
  return {
    filename: path.basename(backupFile),
    buffer,
  };
}

export function validateAndRestoreDatabase(rawBuffer: Buffer): {
  restored: boolean;
  message: string;
} {
  if (!rawBuffer || rawBuffer.length < 100) {
    return { restored: false, message: 'Uploaded file is empty or too small to be a SQLite database.' };
  }

  const magic = rawBuffer.subarray(0, 16).toString('utf8');
  if (magic !== 'SQLite format 3\0') {
    return { restored: false, message: 'Invalid file format: missing SQLite 3 database header.' };
  }

  const stagingDir = path.resolve(config.dataDir, 'staging');
  fs.mkdirSync(stagingDir, { recursive: true });
  const tempPath = path.join(stagingDir, `restore-${Date.now()}.db`);
  fs.writeFileSync(tempPath, rawBuffer);

  try {
    const candidate = new DatabaseSync(tempPath);
    const tables = candidate
      .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
      .all() as Array<{ name: string }>;
    const tableSet = new Set(tables.map((t) => t.name));
    candidate.close();

    const required = ['sources', 'monitoring_tasks', 'collected_items', 'collection_runs'];
    const missing = required.filter((t) => !tableSet.has(t));
    if (missing.length > 0) {
      fs.unlinkSync(tempPath);
      return {
        restored: false,
        message: `Uploaded database is missing required OMNIRADAR tables: ${missing.join(', ')}.`,
      };
    }

    // Create a safety pre-restore backup before swapping
    createDatabaseBackupBuffer();
    resetDbConnection();
    fs.copyFileSync(tempPath, config.dbPath);
    fs.unlinkSync(tempPath);
    getDb(); // Re-open and ensure schema/modules
    return {
      restored: true,
      message: 'Database restored and verified successfully (a pre-restore snapshot was saved in data/backups).',
    };
  } catch (err) {
    if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    return {
      restored: false,
      message: `Backup validation failed: ${err instanceof Error ? err.message : 'corrupt database'}`,
    };
  }
}
