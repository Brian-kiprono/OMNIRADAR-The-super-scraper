import csv
import io
import json
import sqlite3
import tempfile
from datetime import datetime, timezone
from html import escape
from pathlib import Path
from sqlalchemy.orm import Session
from app.db.models import CollectedItem, DatasetExport, Source

EXPORT_ALLOWED_FIELDS = [
    "id",
    "module_slug",
    "source_name",
    "title",
    "price_numeric",
    "currency",
    "availability",
    "author",
    "location",
    "canonical_url",
    "summary",
    "published_at",
    "first_seen_at",
    "last_seen_at",
    "observation_count",
]


def csv_safe_cell(value: object) -> str:
    s = "" if value is None else str(value)
    if s and s[0] in ("=", "+", "-", "@"):
        return f"'{s}"
    return s


def build_dataset_export(db: Session, fmt: str, name: str, filters: dict) -> dict:
    q = db.query(CollectedItem, Source.name.label("source_name")).outerjoin(Source, Source.id == CollectedItem.source_id)

    module_slug = filters.get("moduleSlug")
    if module_slug:
        q = q.filter(CollectedItem.module_slug == str(module_slug))
    if filters.get("sourceId"):
        q = q.filter(CollectedItem.source_id == int(filters["sourceId"]))
    if filters.get("savedOnly"):
        q = q.filter(CollectedItem.is_saved.is_(True))
    search = str(filters.get("search") or "").strip()
    if search:
        like = f"%{search}%"
        q = q.filter(
            (CollectedItem.title.ilike(like))
            | (CollectedItem.summary.ilike(like))
            | (CollectedItem.author.ilike(like))
        )

    rows_raw = q.order_by(CollectedItem.last_seen_at.desc()).limit(5000).all()
    requested_fields = filters.get("fields") or [
        "module_slug",
        "source_name",
        "title",
        "price_numeric",
        "currency",
        "availability",
        "canonical_url",
        "last_seen_at",
    ]
    fields = [f for f in requested_fields if f in EXPORT_ALLOWED_FIELDS] or EXPORT_ALLOWED_FIELDS[:6]

    dedup = filters.get("deduplicateByUrl", True) is not False
    seen_urls: set[str] = set()
    rows: list[dict] = []
    skipped = 0

    for item, source_name in rows_raw:
        url_key = item.canonical_url.strip()
        if dedup and url_key and url_key in seen_urls:
            skipped += 1
            continue
        if url_key:
            seen_urls.add(url_key)
        row_dict = {
            "id": item.id,
            "module_slug": item.module_slug,
            "source_name": source_name or "",
            "title": item.title,
            "price_numeric": item.price_numeric,
            "currency": item.currency,
            "availability": item.availability,
            "author": item.author,
            "location": item.location,
            "canonical_url": item.canonical_url,
            "summary": item.summary,
            "published_at": item.published_at,
            "first_seen_at": item.first_seen_at,
            "last_seen_at": item.last_seen_at,
            "observation_count": item.observation_count,
        }
        rows.append({f: row_dict.get(f) for f in fields})

    safe_name = "".join(ch if ch.isalnum() or ch in ("-", "_") else "-" for ch in (name or "omniradar-dataset").lower()).strip("-") or "omniradar-dataset"
    now_iso = datetime.now(timezone.utc).isoformat()

    if fmt == "json":
        content = json.dumps({"exportedAt": now_iso, "totalRows": len(rows), "skippedRows": skipped, "rows": rows}, indent=2)
        mime_type = "application/json; charset=utf-8"
        filename = f"{safe_name}.json"
    elif fmt == "excel_xml":
        header_cells = "".join(f'<Cell><Data ss:Type="String">{escape(f)}</Data></Cell>' for f in fields)
        row_xml = [f"<Row>{header_cells}</Row>"]
        for r in rows:
            cells = []
            for f in fields:
                val = r.get(f)
                if isinstance(val, (int, float)) and val is not None:
                    cells.append(f'<Cell><Data ss:Type="Number">{val}</Data></Cell>')
                else:
                    cells.append(f'<Cell><Data ss:Type="String">{escape(csv_safe_cell(val))}</Data></Cell>')
            row_xml.append(f"<Row>{''.join(cells)}</Row>")
        content = (
            '<?xml version="1.0"?>\n'
            '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" '
            'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'
            f'<Worksheet ss:Name="OMNIRADAR"><Table>{"".join(row_xml)}</Table></Worksheet></Workbook>'
        )
        mime_type = "application/vnd.ms-excel; charset=utf-8"
        filename = f"{safe_name}.xls"
    else:
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(fields)
        for r in rows:
            writer.writerow([csv_safe_cell(r.get(f)) for f in fields])
        content = buf.getvalue()
        mime_type = "text/csv; charset=utf-8"
        filename = f"{safe_name}.csv"

    db.add(
        DatasetExport(
            name=name or safe_name,
            format=fmt,
            filters_json=json.dumps(filters),
            total_rows=len(rows),
            skipped_rows=skipped,
            status="completed",
            file_path=filename,
            created_at=now_iso,
        )
    )
    db.commit()

    return {
        "filename": filename,
        "mimeType": mime_type,
        "content": content,
        "totalRows": len(rows),
        "skippedRows": skipped,
    }


def validate_sqlite_backup_bytes(raw_bytes: bytes) -> tuple[bool, str]:
    if len(raw_bytes) < 100 or raw_bytes[:16] != b"SQLite format 3\x00":
        return False, "Uploaded file is not a valid SQLite 3 database."
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tf:
            tf.write(raw_bytes)
            tmp_path = tf.name
        conn = sqlite3.connect(tmp_path)
        tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        conn.close()
        required = {"sources", "monitoring_tasks", "collected_items"}
        if not required.issubset(tables):
            return False, "SQLite file is missing required OMNIRADAR tables."
        return True, "Valid OMNIRADAR backup."
    except Exception as exc:
        return False, f"Invalid SQLite database: {exc}"
    finally:
        if tmp_path:
            Path(tmp_path).unlink(missing_ok=True)
