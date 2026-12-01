import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';
import { getDb, resetDbConnection } from '../db/database.ts';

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

export function buildDatasetExport(
  format: 'csv' | 'json' | 'excel_xml',
  name: string,
  filters: ExportFilters = {}
): GeneratedDataset {
  const db = getDb();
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
  const validRows: Array<Record<string, unknown>> = [];
  let skippedRows = 0;

  const selectedFields =
    filters.fields && filters.fields.length > 0
      ? filters.fields
      : [
          'id',
          'module_slug',
          'source_name',
          'title',
          'price_numeric',
          'currency',
          'availability',
          'author',
          'location',
          'canonical_url',
          'summary',
          'published_at',
          'first_seen_at',
          'last_seen_at',
          'observation_count',
        ];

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

    let extra: Record<string, unknown> = {};
    try {
      extra = JSON.parse(row.normalized_data || '{}');
    } catch {
      extra = {};
    }

    const record: Record<string, unknown> = {};
    for (const f of selectedFields) {
      record[f] = row[f] !== undefined ? row[f] : extra[f] ?? '';
    }
    validRows.push(record);
  }

  const safeSlug = (name || 'omniradar-dataset')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-|-$/g, '') || 'omniradar-dataset';

  let content = '';
  let mimeType = 'application/json';
  let ext = 'json';

  if (format === 'csv') {
    ext = 'csv';
    mimeType = 'text/csv; charset=utf-8';
    const header = selectedFields.map(escapeCsvCell).join(',');
    const bodyLines = validRows.map((r) => selectedFields.map((f) => escapeCsvCell(r[f])).join(','));
    content = [header, ...bodyLines].join('\r\n');
  } else if (format === 'excel_xml') {
    ext = 'xls';
    mimeType = 'application/vnd.ms-excel; charset=utf-8';
    const headerRow = `<Row>${selectedFields.map((f) => `<Cell><Data ss:Type="String">${escapeXml(f)}</Data></Cell>`).join('')}</Row>`;
    const dataRows = validRows
      .map(
        (r) =>
          `<Row>${selectedFields
            .map((f) => {
              const v = r[f];
              const isNum = typeof v === 'number' && Number.isFinite(v);
              return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(v)}</Data></Cell>`;
            })
            .join('')}</Row>`
      )
      .join('');
    content = `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="OMNIRADAR"><Table>${headerRow}${dataRows}</Table></Worksheet></Workbook>`;
  } else {
    ext = 'json';
    mimeType = 'application/json; charset=utf-8';
    content = JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        total_rows: validRows.length,
        skipped_rows: skippedRows,
        filters,
        rows: validRows,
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
    .run(name || safeSlug, format, JSON.stringify(filters), validRows.length, skippedRows, new Date().toISOString());

  return {
    exportId: Number(ins.lastInsertRowid),
    filename: `${safeSlug}.${ext}`,
    mimeType,
    content,
    totalRows: validRows.length,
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
