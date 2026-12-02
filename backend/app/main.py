import json
import math
from contextlib import asynccontextmanager
from dataclasses import asdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import Body, Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.models import (
    AppSetting,
    Base,
    ChangeEvent,
    CollectedItem,
    CollectionRun,
    DatasetExport,
    ItemObservation,
    Module,
    MonitoringTask,
    Notification,
    NotificationDelivery,
    PriceHistory,
    SecurityLog,
    Source,
    User,
    engine,
    get_db,
)
from app.engine.ai import generate_ai_text, resolve_ai_runtime, suggest_extraction_rules_with_ai
from app.engine.collector import run_source_collection
from app.engine.exporter import build_dataset_export, validate_sqlite_backup_bytes
from app.engine.extractor import inspect_page_structure
from app.engine.fetcher import safe_fetch
from app.engine.notifications import (
    get_integration_statuses,
    get_notification_preferences,
    test_notification_provider,
)
from app.security.ssrf import validate_outbound_url, validate_url_syntax

CORE_MODULES = [
    ("price_tracker", "Price Tracker", "Commerce", "html"),
    ("job_monitor", "Job Monitor", "Career", "rss"),
    ("news_aggregator", "News & Articles", "Media", "rss"),
    ("website_changes", "Website Changes", "Monitoring", "html"),
    ("competitor_monitor", "Competitors", "Strategy", "html"),
    ("social_monitor", "Social & Community", "Community", "rss"),
    ("research_monitor", "Research Monitor", "Research", "atom"),
    ("dataset_builder", "Dataset Builder", "Data", "json"),
    ("custom_monitor", "Custom Monitor", "Custom", "html"),
]

STARTER_TEMPLATES = [
    {
        "id": "books_price_demo",
        "name": "Books to Scrape — Sample Product",
        "description": "Official public scraping sandbox product page for testing price and stock monitoring.",
        "url": "https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html",
        "source_type": "html",
        "module_slug": "price_tracker",
        "extraction_config": {
            "fields": [
                {"field": "title", "selector": ".product_main h1", "attribute": "text"},
                {"field": "price", "selector": ".price_color", "attribute": "text"},
                {"field": "availability", "selector": ".instock.availability", "attribute": "text"},
                {"field": "image", "selector": ".item.active img", "attribute": "src"},
            ]
        },
    },
    {
        "id": "python_jobs_rss",
        "name": "Python.org Official Job Board",
        "description": "Permitted official Python Software Foundation public RSS job feed.",
        "url": "https://www.python.org/jobs/feed/rss/",
        "source_type": "rss",
        "module_slug": "job_monitor",
        "extraction_config": {},
    },
    {
        "id": "hn_frontpage_rss",
        "name": "Hacker News Public RSS",
        "description": "Public community technology and software engineering RSS feed.",
        "url": "https://hnrss.org/frontpage",
        "source_type": "rss",
        "module_slug": "news_aggregator",
        "extraction_config": {},
    },
]


def _parse_json(raw: str | None, fallback):
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def _serialize_source(s: Source, db: Session | None = None) -> dict:
    item_count = db.query(CollectedItem).filter(CollectedItem.source_id == s.id).count() if db else 0
    active_tasks = (
        db.query(MonitoringTask).filter(MonitoringTask.source_id == s.id, MonitoringTask.is_active.is_(True)).count()
        if db
        else 0
    )
    return {
        "id": s.id,
        "name": s.name,
        "description": s.description,
        "url": s.url,
        "source_type": s.source_type,
        "module_slug": s.module_slug,
        "status": s.status,
        "health_status": s.health_status,
        "respect_robots": 1 if s.respect_robots else 0,
        "extraction_config": _parse_json(s.extraction_config, {}),
        "ignored_selectors": _parse_json(s.ignored_selectors, []),
        "last_collected_at": s.last_collected_at,
        "last_success_at": s.last_success_at,
        "last_error": s.last_error,
        "created_at": s.created_at,
        "updated_at": s.updated_at,
        "item_count": item_count,
        "active_task_count": active_tasks,
    }


def _serialize_item(item: CollectedItem, source_name: str | None = None) -> dict:
    return {
        "id": item.id,
        "source_id": item.source_id,
        "source_name": source_name or f"Source #{item.source_id}",
        "module_slug": item.module_slug,
        "canonical_url": item.canonical_url,
        "title": item.title,
        "summary": item.summary,
        "price_numeric": item.price_numeric,
        "currency": item.currency,
        "availability": item.availability,
        "author": item.author,
        "location": item.location,
        "published_at": item.published_at,
        "is_saved": 1 if item.is_saved else 0,
        "is_read": 1 if item.is_read else 0,
        "first_seen_at": item.first_seen_at,
        "last_seen_at": item.last_seen_at,
        "observation_count": item.observation_count,
        "normalized_data": _parse_json(item.normalized_data, {}),
    }


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = next(get_db())
    try:
        if not db.query(User).filter(User.id == 1).first():
            db.add(User(id=1, username="local-owner", role="owner", auth_provider="single_user_local"))
        for slug, name, category, src_type in CORE_MODULES:
            if not db.query(Module).filter(Module.slug == slug).first():
                db.add(Module(slug=slug, name=name, category=category, default_source_type=src_type))
        db.commit()
    finally:
        db.close()
    yield


settings = get_settings()
app = FastAPI(
    title="OMNIRADAR API",
    description="Universal Web Intelligence, Monitoring, Data Collection & Automation Platform",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin, "http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"error": "Please check your input details and try again.", "detail": str(exc.errors())},
    )


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"error": "Something unexpected happened on the server. Please try again."},
    )


class SourceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    url: str = Field(min_length=8, max_length=2048)
    source_type: str = "html"
    module_slug: str = "custom_monitor"
    description: str = ""
    respect_robots: bool = True
    extraction_config: dict = Field(default_factory=dict)
    ignored_selectors: list[str] = Field(default_factory=list)
    create_task: bool = True
    interval_minutes: int = 60
    condition_config: dict = Field(default_factory=dict)
    notification_channels: list[str] = Field(default_factory=lambda: ["in_app"])
    run_immediately: bool = True


class SourceTestRequest(BaseModel):
    url: str
    source_type: str = "html"
    module_slug: str = "custom_monitor"
    respect_robots: bool = True
    extraction_config: dict = Field(default_factory=dict)


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    return {
        "status": "ok",
        "platform": "OMNIRADAR",
        "backend": "fastapi",
        "auth_mode": settings.auth_mode,
        "database": "sqlite",
        "modules_loaded": db.query(Module).count(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/modules")
def list_modules(db: Session = Depends(get_db)):
    return {"modules": db.query(Module).all()}


@app.get("/api/starter-templates")
def list_starter_templates():
    return {"templates": STARTER_TEMPLATES}


@app.get("/api/overview")
def overview(db: Session = Depends(get_db)):
    active_sources = db.query(Source).filter(Source.status == "active").count()
    total_sources = db.query(Source).count()
    active_tasks = db.query(MonitoringTask).filter(MonitoringTask.is_active.is_(True)).count()
    ok_runs = db.query(CollectionRun).filter(CollectionRun.status.in_(["completed", "partially_completed"])).count()
    fail_runs = db.query(CollectionRun).filter(CollectionRun.status == "failed").count()
    total_runs = ok_runs + fail_runs
    success_rate = round((ok_runs / total_runs) * 100, 1) if total_runs > 0 else None

    recent_runs_rows = db.query(CollectionRun, Source.name).outerjoin(Source, Source.id == CollectionRun.source_id).order_by(CollectionRun.started_at.desc()).limit(8).all()
    recent_changes_rows = db.query(ChangeEvent, Source.name, CollectedItem.title).outerjoin(Source, Source.id == ChangeEvent.source_id).outerjoin(CollectedItem, CollectedItem.id == ChangeEvent.item_id).order_by(ChangeEvent.detected_at.desc()).limit(8).all()

    return {
        "stats": {
            "activeSources": active_sources,
            "totalSources": total_sources,
            "activeTasks": active_tasks,
            "successfulRuns": ok_runs,
            "failedRuns": fail_runs,
            "successRate": success_rate,
            "totalItems": db.query(CollectedItem).count(),
            "totalChanges": db.query(ChangeEvent).count(),
            "unreadNotifications": db.query(Notification).filter(Notification.is_read.is_(False)).count(),
        },
        "scheduler": {"running": True, "activeWorkers": 0, "maxConcurrentWorkers": settings.max_concurrent_fetches},
        "recentRuns": [
            {
                "id": r.id,
                "task_id": r.task_id,
                "source_id": r.source_id,
                "source_name": sname,
                "module_slug": r.module_slug,
                "status": r.status,
                "trigger_type": r.trigger_type,
                "started_at": r.started_at,
                "completed_at": r.completed_at,
                "duration_ms": r.duration_ms,
                "items_discovered": r.items_discovered,
                "items_updated": r.items_updated,
                "items_unchanged": r.items_unchanged,
                "error_category": r.error_category,
                "error_message": r.error_message,
            }
            for r, sname in recent_runs_rows
        ],
        "recentChanges": [
            {
                "id": c.id,
                "source_id": c.source_id,
                "source_name": sname,
                "item_id": c.item_id,
                "item_title": ititle,
                "module_slug": c.module_slug,
                "change_type": c.change_type,
                "summary": c.summary,
                "previous_value": c.previous_value,
                "current_value": c.current_value,
                "diff_details": _parse_json(c.diff_details, {}),
                "detected_at": c.detected_at,
            }
            for c, sname, ititle in recent_changes_rows
        ],
        "recentPriceChanges": [],
        "recentJobs": [],
        "recentArticles": [],
        "sourcesHealth": [_serialize_source(s) for s in db.query(Source).order_by(Source.updated_at.desc()).limit(10).all()],
        "upcomingTasks": [],
    }


@app.post("/api/sources/test")
async def test_source(payload: SourceTestRequest):
    syntax = validate_url_syntax(payload.url)
    if not syntax.valid:
        raise HTTPException(status_code=400, detail=syntax.reason or "Blocked URL")

    fetch_res = await safe_fetch(payload.url, respect_robots=payload.respect_robots)
    if not fetch_res.ok:
        raise HTTPException(status_code=422, detail=fetch_res.error_message or "Fetch failed")

    inspection = inspect_page_structure(
        fetch_res.body, fetch_res.content_type, fetch_res.final_url, payload.source_type, payload.extraction_config
    )
    return {
        "ok": True,
        "finalUrl": fetch_res.final_url,
        "httpStatus": fetch_res.status,
        "contentType": fetch_res.content_type,
        "elapsedMs": 0,
        "inspection": inspection,
    }


@app.get("/api/sources")
def list_sources(module: str = "", db: Session = Depends(get_db)):
    q = db.query(Source)
    if module:
        q = q.filter(Source.module_slug == module)
    rows = q.order_by(Source.created_at.desc()).all()
    return {"sources": [_serialize_source(s, db) for s in rows]}


@app.post("/api/sources", status_code=201)
async def create_source(payload: SourceCreate, db: Session = Depends(get_db)):
    check = validate_outbound_url(payload.url)
    if not check.valid or not check.normalized_url:
        raise HTTPException(status_code=400, detail=check.reason or "Blocked URL")

    now_iso = datetime.now(timezone.utc).isoformat()
    src = Source(
        name=payload.name.strip(),
        description=payload.description.strip(),
        url=check.normalized_url,
        source_type=payload.source_type,
        module_slug=payload.module_slug,
        respect_robots=payload.respect_robots,
        extraction_config=json.dumps(payload.extraction_config),
        ignored_selectors=json.dumps(payload.ignored_selectors),
        created_at=now_iso,
        updated_at=now_iso,
    )
    db.add(src)
    db.commit()
    db.refresh(src)

    task_id = None
    if payload.create_task:
        interval = max(settings.min_interval_minutes, payload.interval_minutes)
        next_run = (datetime.now(timezone.utc) + timedelta(minutes=interval)).isoformat()
        t = MonitoringTask(
            source_id=src.id,
            module_slug=src.module_slug,
            name=f"{src.name} Monitor",
            description=src.description,
            interval_minutes=interval,
            is_active=True,
            condition_config=json.dumps(payload.condition_config),
            notification_channels=json.dumps(payload.notification_channels),
            next_run_at=next_run,
            created_at=now_iso,
            updated_at=now_iso,
        )
        db.add(t)
        db.commit()
        db.refresh(t)
        task_id = t.id

    initial_run = None
    if payload.run_immediately:
        initial_run = await run_source_collection(db, src, trigger_type="manual", task_id=task_id)

    db.refresh(src)
    return {"source": _serialize_source(src, db), "taskId": task_id, "initialRun": initial_run}


@app.get("/api/sources/{source_id}")
def get_source(source_id: int, db: Session = Depends(get_db)):
    src = db.query(Source).filter(Source.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Source not found.")
    runs = db.query(CollectionRun).filter(CollectionRun.source_id == source_id).order_by(CollectionRun.started_at.desc()).limit(20).all()
    tasks = db.query(MonitoringTask).filter(MonitoringTask.source_id == source_id).all()
    return {"source": _serialize_source(src, db), "runs": runs, "tasks": tasks}


@app.patch("/api/sources/{source_id}")
def update_source(source_id: int, body: dict = Body(...), db: Session = Depends(get_db)):
    src = db.query(Source).filter(Source.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Source not found.")
    if "url" in body and body["url"] != src.url:
        check = validate_outbound_url(str(body["url"]))
        if not check.valid or not check.normalized_url:
            raise HTTPException(status_code=400, detail=check.reason or "Blocked URL")
        src.url = check.normalized_url
    for k in ("name", "description", "source_type", "module_slug"):
        if k in body and body[k] is not None:
            setattr(src, k, body[k])
    if "respect_robots" in body:
        src.respect_robots = bool(body["respect_robots"])
    if "extraction_config" in body:
        src.extraction_config = json.dumps(body["extraction_config"])
    if "ignored_selectors" in body:
        src.ignored_selectors = json.dumps(body["ignored_selectors"])
    src.updated_at = datetime.now(timezone.utc).isoformat()
    db.commit()
    db.refresh(src)
    return {"source": _serialize_source(src, db)}


@app.delete("/api/sources/{source_id}")
def delete_source(source_id: int, db: Session = Depends(get_db)):
    src = db.query(Source).filter(Source.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Source not found.")
    db.delete(src)
    db.commit()
    return {"deleted": True, "id": source_id}


@app.post("/api/sources/{source_id}/pause")
def pause_source(source_id: int, db: Session = Depends(get_db)):
    src = db.query(Source).filter(Source.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Source not found.")
    now_iso = datetime.now(timezone.utc).isoformat()
    src.status = "paused"
    src.updated_at = now_iso
    db.query(MonitoringTask).filter(MonitoringTask.source_id == source_id).update({"is_active": False, "updated_at": now_iso})
    db.commit()
    return {"status": "paused", "id": source_id}


@app.post("/api/sources/{source_id}/resume")
def resume_source(source_id: int, db: Session = Depends(get_db)):
    src = db.query(Source).filter(Source.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Source not found.")
    now_iso = datetime.now(timezone.utc).isoformat()
    src.status = "active"
    src.updated_at = now_iso
    db.query(MonitoringTask).filter(MonitoringTask.source_id == source_id).update({"is_active": True, "updated_at": now_iso})
    db.commit()
    return {"status": "active", "id": source_id}


@app.post("/api/sources/{source_id}/collect")
async def collect_source(source_id: int, db: Session = Depends(get_db)):
    src = db.query(Source).filter(Source.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Source not found")
    run = await run_source_collection(db, src, trigger_type="manual")
    return {"run": run}


@app.get("/api/tasks")
def list_tasks(db: Session = Depends(get_db)):
    rows = db.query(MonitoringTask, Source.name, Source.url, Source.health_status).join(Source, Source.id == MonitoringTask.source_id).order_by(MonitoringTask.created_at.desc()).all()
    return {
        "tasks": [
            {
                "id": t.id,
                "source_id": t.source_id,
                "source_name": sname,
                "source_url": surl,
                "source_health": shealth,
                "module_slug": t.module_slug,
                "name": t.name,
                "description": t.description,
                "interval_minutes": t.interval_minutes,
                "is_active": 1 if t.is_active else 0,
                "condition_config": _parse_json(t.condition_config, {}),
                "notification_channels": _parse_json(t.notification_channels, ["in_app"]),
                "next_run_at": t.next_run_at,
                "last_run_at": t.last_run_at,
                "last_status": t.last_status,
                "consecutive_failures": t.consecutive_failures,
            }
            for t, sname, surl, shealth in rows
        ]
    }


@app.post("/api/tasks", status_code=201)
def create_task(body: dict = Body(...), db: Session = Depends(get_db)):
    src = db.query(Source).filter(Source.id == int(body.get("source_id", 0))).first()
    if not src:
        raise HTTPException(status_code=404, detail="Selected source does not exist.")
    interval = max(settings.min_interval_minutes, int(body.get("interval_minutes") or 60))
    now = datetime.now(timezone.utc)
    task = MonitoringTask(
        source_id=src.id,
        module_slug=src.module_slug,
        name=str(body.get("name") or f"{src.name} Task"),
        description=str(body.get("description") or ""),
        interval_minutes=interval,
        is_active=True,
        condition_config=json.dumps(body.get("condition_config") or {}),
        notification_channels=json.dumps(body.get("notification_channels") or ["in_app"]),
        next_run_at=(now + timedelta(minutes=interval)).isoformat(),
        created_at=now.isoformat(),
        updated_at=now.isoformat(),
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return {"task": task}


@app.post("/api/tasks/{task_id}/pause")
def pause_task(task_id: int, db: Session = Depends(get_db)):
    db.query(MonitoringTask).filter(MonitoringTask.id == task_id).update({"is_active": False, "updated_at": datetime.now(timezone.utc).isoformat()})
    db.commit()
    return {"is_active": False, "id": task_id}


@app.post("/api/tasks/{task_id}/resume")
def resume_task(task_id: int, db: Session = Depends(get_db)):
    t = db.query(MonitoringTask).filter(MonitoringTask.id == task_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Task not found.")
    t.is_active = True
    t.next_run_at = (datetime.now(timezone.utc) + timedelta(minutes=t.interval_minutes)).isoformat()
    t.updated_at = datetime.now(timezone.utc).isoformat()
    db.commit()
    return {"is_active": True, "id": task_id}


@app.post("/api/tasks/{task_id}/run")
async def run_task(task_id: int, db: Session = Depends(get_db)):
    t = db.query(MonitoringTask).filter(MonitoringTask.id == task_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Task not found.")
    src = db.query(Source).filter(Source.id == t.source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Source not found.")
    run = await run_source_collection(db, src, trigger_type="manual", task_id=t.id)
    return {"run": run}


@app.delete("/api/tasks/{task_id}")
def delete_task(task_id: int, db: Session = Depends(get_db)):
    db.query(MonitoringTask).filter(MonitoringTask.id == task_id).delete()
    db.commit()
    return {"deleted": True, "id": task_id}


@app.get("/api/runs")
def list_runs(source_id: int | None = None, limit: int = 40, db: Session = Depends(get_db)):
    q = db.query(CollectionRun, Source.name).outerjoin(Source, Source.id == CollectionRun.source_id)
    if source_id:
        q = q.filter(CollectionRun.source_id == source_id)
    rows = q.order_by(CollectionRun.started_at.desc()).limit(min(100, limit)).all()
    return {
        "runs": [
            {
                "id": r.id,
                "task_id": r.task_id,
                "source_id": r.source_id,
                "source_name": sname,
                "module_slug": r.module_slug,
                "status": r.status,
                "trigger_type": r.trigger_type,
                "started_at": r.started_at,
                "completed_at": r.completed_at,
                "duration_ms": r.duration_ms,
                "items_discovered": r.items_discovered,
                "items_updated": r.items_updated,
                "items_unchanged": r.items_unchanged,
                "error_category": r.error_category,
                "error_message": r.error_message,
            }
            for r, sname in rows
        ]
    }


@app.get("/api/items")
def list_items(
    page: int = 1,
    page_size: int = 25,
    module: str = "",
    source_id: int | None = None,
    saved: str = "",
    unread: str = "",
    search: str = "",
    sort: str = "last_seen_desc",
    db: Session = Depends(get_db),
):
    q = db.query(CollectedItem, Source.name).outerjoin(Source, Source.id == CollectedItem.source_id)
    if module:
        q = q.filter(CollectedItem.module_slug == module)
    if source_id:
        q = q.filter(CollectedItem.source_id == source_id)
    if saved == "true":
        q = q.filter(CollectedItem.is_saved.is_(True))
    if unread == "true":
        q = q.filter(CollectedItem.is_read.is_(False))
    if search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(
            (CollectedItem.title.ilike(like))
            | (CollectedItem.summary.ilike(like))
            | (CollectedItem.author.ilike(like))
            | (CollectedItem.location.ilike(like))
        )

    sort_col = {
        "first_seen_desc": CollectedItem.first_seen_at.desc(),
        "price_asc": CollectedItem.price_numeric.asc(),
        "price_desc": CollectedItem.price_numeric.desc(),
        "title_asc": CollectedItem.title.asc(),
    }.get(sort, CollectedItem.last_seen_at.desc())

    total = q.count()
    offset = max(0, (page - 1) * page_size)
    rows = q.order_by(sort_col).offset(offset).limit(min(100, page_size)).all()
    return {
        "items": [_serialize_item(item, sname) for item, sname in rows],
        "pagination": {
            "page": page,
            "pageSize": page_size,
            "total": total,
            "totalPages": max(1, math.ceil(total / page_size)),
        },
    }


@app.patch("/api/items/{item_id}")
def update_item(item_id: int, body: dict = Body(...), db: Session = Depends(get_db)):
    item = db.query(CollectedItem).filter(CollectedItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found.")
    if "is_saved" in body:
        item.is_saved = bool(body["is_saved"])
    if "is_read" in body:
        item.is_read = bool(body["is_read"])
    db.commit()
    db.refresh(item)
    return {"item": _serialize_item(item)}


@app.get("/api/items/{item_id}/history")
def item_history(item_id: int, db: Session = Depends(get_db)):
    row = db.query(CollectedItem, Source.name).outerjoin(Source, Source.id == CollectedItem.source_id).filter(CollectedItem.id == item_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Item not found.")
    item, sname = row
    observations = db.query(ItemObservation).filter(ItemObservation.item_id == item_id).order_by(ItemObservation.observed_at.desc()).limit(50).all()
    price_history = db.query(PriceHistory).filter(PriceHistory.item_id == item_id).order_by(PriceHistory.observed_at.asc()).limit(200).all()
    changes = db.query(ChangeEvent).filter(ChangeEvent.item_id == item_id).order_by(ChangeEvent.detected_at.desc()).limit(50).all()
    return {"item": _serialize_item(item, sname), "observations": observations, "priceHistory": price_history, "changes": changes}


@app.get("/api/price-tracker")
def price_tracker(db: Session = Depends(get_db)):
    rows = db.query(CollectedItem, Source.name).join(Source, Source.id == CollectedItem.source_id).filter(
        (CollectedItem.module_slug.in_(["price_tracker", "competitor_monitor"])) | (CollectedItem.price_numeric.isnot(None))
    ).order_by(CollectedItem.last_seen_at.desc()).all()
    products = []
    for item, sname in rows:
        d = _serialize_item(item, sname)
        last_ph = db.query(PriceHistory).filter(PriceHistory.item_id == item.id).order_by(PriceHistory.observed_at.desc()).first()
        d["previous_price"] = last_ph.previous_price if last_ph else None
        d["pct_change"] = last_ph.pct_change if last_ph else None
        products.append(d)

    series = db.query(PriceHistory, CollectedItem.title).join(CollectedItem, CollectedItem.id == PriceHistory.item_id).order_by(PriceHistory.observed_at.asc()).limit(500).all()
    return {
        "products": products,
        "priceHistory": [
            {
                "id": ph.id,
                "item_id": ph.item_id,
                "item_title": title,
                "price_numeric": ph.price_numeric,
                "observed_at": ph.observed_at,
            }
            for ph, title in series
        ],
    }


@app.get("/api/changes")
def list_changes(module: str = "", db: Session = Depends(get_db)):
    q = db.query(ChangeEvent, Source.name, CollectedItem.title, CollectedItem.canonical_url).outerjoin(Source, Source.id == ChangeEvent.source_id).outerjoin(CollectedItem, CollectedItem.id == ChangeEvent.item_id)
    if module:
        q = q.filter(ChangeEvent.module_slug == module)
    rows = q.order_by(ChangeEvent.detected_at.desc()).limit(100).all()
    return {
        "changes": [
            {
                "id": c.id,
                "source_id": c.source_id,
                "source_name": sname,
                "item_id": c.item_id,
                "item_title": ititle,
                "item_url": iurl,
                "module_slug": c.module_slug,
                "change_type": c.change_type,
                "summary": c.summary,
                "previous_value": c.previous_value,
                "current_value": c.current_value,
                "diff_details": _parse_json(c.diff_details, {}),
                "detected_at": c.detected_at,
            }
            for c, sname, ititle, iurl in rows
        ]
    }


@app.get("/api/notifications")
def list_notifications(db: Session = Depends(get_db)):
    rows = db.query(Notification, Source.name).outerjoin(Source, Source.id == Notification.source_id).order_by(Notification.created_at.desc()).limit(100).all()
    deliveries = db.query(NotificationDelivery).order_by(NotificationDelivery.attempted_at.desc()).limit(300).all()
    by_notif: dict[int, list] = {}
    for d in deliveries:
        by_notif.setdefault(d.notification_id, []).append(d)
    return {
        "notifications": [
            {
                "id": n.id,
                "source_id": n.source_id,
                "source_name": sname,
                "module_slug": n.module_slug,
                "severity": n.severity,
                "title": n.title,
                "message": n.message,
                "is_read": 1 if n.is_read else 0,
                "created_at": n.created_at,
                "deliveries": by_notif.get(n.id, []),
            }
            for n, sname in rows
        ]
    }


@app.post("/api/notifications/{notif_id}/read")
def read_notification(notif_id: int, db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.id == notif_id).update({"is_read": True})
    db.commit()
    return {"ok": True}


@app.post("/api/notifications/read-all")
def read_all_notifications(db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.is_read.is_(False)).update({"is_read": True})
    db.commit()
    return {"ok": True}


@app.get("/api/integrations")
def list_integrations(db: Session = Depends(get_db)):
    return {
        "integrations": get_integration_statuses(db),
        "preferences": get_notification_preferences(db),
    }


@app.post("/api/integrations/test/{provider}")
async def test_integration(provider: str, db: Session = Depends(get_db)):
    if provider not in ("in_app", "telegram", "discord", "ntfy", "slack", "email"):
        raise HTTPException(status_code=400, detail=f"Unknown notification provider '{provider}'.")
    res = await test_notification_provider(db, provider)
    return {"provider": provider, **res}


@app.get("/api/settings")
def get_app_settings(db: Session = Depends(get_db)):
    logs = db.query(SecurityLog).order_by(SecurityLog.created_at.desc()).limit(30).all()
    return {
        "authMode": settings.auth_mode,
        "userAgent": settings.omniradar_user_agent,
        "minIntervalMinutes": settings.min_interval_minutes,
        "maxConcurrentFetches": settings.max_concurrent_fetches,
        "dataDir": settings.data_dir,
        "dbPath": settings.resolved_database_url,
        "notificationPreferences": get_notification_preferences(db),
        "securityLogs": logs,
    }


@app.put("/api/settings/notifications")
def update_notification_settings(body: dict = Body(...), db: Session = Depends(get_db)):
    ntfy_url = str(body.get("ntfy_topic_url") or "").strip()
    if ntfy_url:
        syntax = validate_url_syntax(ntfy_url)
        if not syntax.valid:
            raise HTTPException(status_code=400, detail=f"Invalid ntfy URL: {syntax.reason}")
    prefs = get_notification_preferences(db)
    payload = {
        "enabled_channels": body.get("enabled_channels") or prefs["enabled_channels"],
        "ntfy_topic_url": ntfy_url,
        "dedup_window_minutes": max(1, int(body.get("dedup_window_minutes") or 30)),
    }
    now_iso = datetime.now(timezone.utc).isoformat()
    existing = db.query(AppSetting).filter(AppSetting.key == "notification_preferences").first()
    if existing:
        existing.value_json = json.dumps(payload)
        existing.updated_at = now_iso
    else:
        db.add(AppSetting(key="notification_preferences", value_json=json.dumps(payload), updated_at=now_iso))
    db.commit()
    return {"preferences": payload}


@app.get("/api/reports/summary")
def reports_summary(days: int = 7, module: str = "", db: Session = Depends(get_db)):
    cutoff = (datetime.now(timezone.utc) - timedelta(days=min(90, max(1, days)))).isoformat()
    q_runs = db.query(CollectionRun).filter(CollectionRun.started_at >= cutoff)
    q_changes = db.query(ChangeEvent).filter(ChangeEvent.detected_at >= cutoff)
    q_items = db.query(CollectedItem).filter(CollectedItem.first_seen_at >= cutoff)
    if module:
        q_runs = q_runs.filter(CollectionRun.module_slug == module)
        q_changes = q_changes.filter(ChangeEvent.module_slug == module)
        q_items = q_items.filter(CollectedItem.module_slug == module)

    runs_list = q_runs.all()
    discovered = sum(r.items_discovered for r in runs_list)
    updated = sum(r.items_updated for r in runs_list)
    failed = [r for r in runs_list if r.status == "failed"]
    changes_rows = db.query(ChangeEvent.change_type, func.count(ChangeEvent.id)).filter(ChangeEvent.detected_at >= cutoff).group_by(ChangeEvent.change_type).all()
    ai_rt = asdict(resolve_ai_runtime())

    return {
        "periodDays": days,
        "moduleSlug": module or "all",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "aiSummaryConfigured": ai_rt["configured"],
        "aiRuntime": ai_rt,
        "deterministicSummary": f"Over the past {days} day(s), OMNIRADAR discovered {discovered} new item(s), recorded {updated} update(s), and logged {len(failed)} failed run(s).",
        "runsBreakdown": [],
        "changesByType": [{"change_type": ct, "count": cnt} for ct, cnt in changes_rows],
        "newDiscoveries": [_serialize_item(i) for i in q_items.order_by(CollectedItem.first_seen_at.desc()).limit(25).all()],
        "failedRuns": failed[:15],
    }


@app.get("/api/ai/status")
def ai_status():
    return asdict(resolve_ai_runtime())


@app.post("/api/ai/suggest-rules")
async def ai_suggest_rules(body: dict = Body(...)):
    res = await suggest_extraction_rules_with_ai(body)
    if not res["ok"]:
        raise HTTPException(status_code=503 if res["provider"] == "none" else 502, detail=res.get("error", "AI unavailable"))
    return res


@app.post("/api/ai/analyze")
async def ai_analyze(body: dict = Body(...), db: Session = Depends(get_db)):
    module_slug = str(body.get("module_slug") or "").strip()
    question = str(body.get("question") or "Highlight top patterns, notable deals/opportunities, and anomalies.")
    q = db.query(CollectedItem)
    if module_slug:
        q = q.filter(CollectedItem.module_slug == module_slug)
    items = q.order_by(CollectedItem.last_seen_at.desc()).limit(25).all()
    if not items:
        raise HTTPException(status_code=400, detail="No collected items exist in this module yet to analyze.")
    records = [_serialize_item(i) for i in items]
    res = await generate_ai_text(
        "You are OMNIRADAR Intelligence Analyst. Reference only facts present in the supplied records.",
        f"Module: {module_slug or 'all'}\nUser focus: {question}\n\nRecords JSON:\n{json.dumps(records)}",
    )
    if not res["ok"]:
        raise HTTPException(status_code=503 if res["provider"] == "none" else 502, detail=res.get("error", "AI unavailable"))
    return res


@app.post("/api/reports/ai-digest")
async def ai_report_digest(body: dict = Body(...), db: Session = Depends(get_db)):
    days = min(90, max(1, int(body.get("days") or 7)))
    module_slug = str(body.get("moduleSlug") or "").strip()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    q_items = db.query(CollectedItem).filter(CollectedItem.first_seen_at >= cutoff)
    q_changes = db.query(ChangeEvent).filter(ChangeEvent.detected_at >= cutoff)
    if module_slug:
        q_items = q_items.filter(CollectedItem.module_slug == module_slug)
        q_changes = q_changes.filter(ChangeEvent.module_slug == module_slug)
    discoveries = [{"title": i.title, "price": i.price_numeric, "summary": i.summary} for i in q_items.order_by(CollectedItem.first_seen_at.desc()).limit(20).all()]
    changes = [{"change_type": c.change_type, "summary": c.summary} for c in q_changes.order_by(ChangeEvent.detected_at.desc()).limit(20).all()]
    res = await generate_ai_text(
        "You are OMNIRADAR Executive Intelligence Synthesizer. Produce a crisp executive brief strictly grounded in the database records.",
        f"Window: {days} days (module: {module_slug or 'all'})\nDiscoveries: {json.dumps(discoveries)}\nChanges: {json.dumps(changes)}",
    )
    if not res["ok"]:
        raise HTTPException(status_code=503 if res["provider"] == "none" else 502, detail=res.get("error", "AI unavailable"))
    return res


@app.get("/api/analytics")
def analytics(db: Session = Depends(get_db)):
    runs = db.query(CollectionRun).order_by(CollectionRun.started_at.asc()).all()
    daily_map: dict[str, dict] = {}
    for r in runs:
        day = (r.started_at or "")[:10]
        if not day:
            continue
        entry = daily_map.setdefault(day, {"day": day, "success": 0, "failed": 0, "discovered": 0})
        if r.status in ("completed", "partially_completed"):
            entry["success"] += 1
        elif r.status == "failed":
            entry["failed"] += 1
        entry["discovered"] += r.items_discovered or 0

    mods = db.query(Module).all()
    mod_dist = []
    for m in mods:
        mod_dist.append(
            {
                "module_name": m.name,
                "module_slug": m.slug,
                "items_count": db.query(CollectedItem).filter(CollectedItem.module_slug == m.slug).count(),
                "sources_count": db.query(Source).filter(Source.module_slug == m.slug).count(),
            }
        )
    return {"dailyRuns": list(daily_map.values())[-30:], "moduleDistribution": mod_dist}


@app.get("/api/exports/history")
def export_history(db: Session = Depends(get_db)):
    rows = db.query(DatasetExport).order_by(DatasetExport.created_at.desc()).limit(50).all()
    return {"exports": rows}


@app.post("/api/exports/generate")
def generate_export(body: dict = Body(...), db: Session = Depends(get_db)):
    fmt = str(body.get("format") or "csv")
    if fmt not in ("csv", "json", "excel_xml"):
        raise HTTPException(status_code=400, detail="Format must be csv, json, or excel_xml.")
    result = build_dataset_export(db, fmt, str(body.get("name") or "omniradar-dataset"), body.get("filters") or {})
    return Response(
        content=result["content"],
        media_type=result["mimeType"],
        headers={
            "Content-Disposition": f'attachment; filename="{result["filename"]}"',
            "X-Total-Rows": str(result["totalRows"]),
            "X-Skipped-Rows": str(result["skippedRows"]),
        },
    )


@app.get("/api/backups/download")
def download_backup():
    db_file = Path(settings.data_dir) / "omniradar.db"
    if not db_file.exists():
        raise HTTPException(status_code=404, detail="SQLite database file not found.")
    return Response(
        content=db_file.read_bytes(),
        media_type="application/x-sqlite3",
        headers={"Content-Disposition": f'attachment; filename="omniradar-backup-{datetime.now(timezone.utc).strftime("%Y-%m-%d")}.db"'},
    )


@app.post("/api/backups/restore")
async def restore_backup(request: Request):
    raw = await request.body()
    ok, msg = validate_sqlite_backup_bytes(raw)
    if not ok:
        raise HTTPException(status_code=400, detail=msg)
    db_file = Path(settings.data_dir) / "omniradar.db"
    db_file.write_bytes(raw)
    return {"restored": True, "message": "SQLite backup validated and restored successfully."}
