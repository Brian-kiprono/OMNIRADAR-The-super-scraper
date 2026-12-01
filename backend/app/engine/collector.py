import json
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from app.db.models import (
    ChangeEvent,
    CollectedItem,
    CollectionRun,
    ItemObservation,
    Notification,
    PriceHistory,
    Source,
)
from app.engine.extractor import extract_records
from app.engine.fetcher import safe_fetch
from app.engine.normalizer import compute_content_hash, compute_stable_key, normalize_url


async def run_source_collection(
    db: Session,
    source: Source,
    trigger_type: str = "manual",
    task_id: int | None = None,
) -> CollectionRun:
    started = datetime.now(timezone.utc)
    run = CollectionRun(
        task_id=task_id,
        source_id=source.id,
        module_slug=source.module_slug,
        status="running",
        trigger_type=trigger_type,
        started_at=started.isoformat(),
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    fetch_res = await safe_fetch(source.url, respect_robots=bool(source.respect_robots))
    if not fetch_res.ok:
        completed = datetime.now(timezone.utc)
        run.status = "failed"
        run.completed_at = completed.isoformat()
        run.duration_ms = int((completed - started).total_seconds() * 1000)
        run.error_category = fetch_res.error_category
        run.error_message = fetch_res.error_message
        source.health_status = "blocked" if fetch_res.error_category in ("ssrf_blocked", "http_error", "robots_disallowed") else "error"
        source.last_collected_at = completed.isoformat()
        source.last_error = fetch_res.error_message
        db.commit()
        return run

    cfg = json.loads(source.extraction_config or "{}")
    records = extract_records(fetch_res.body, fetch_res.content_type, fetch_res.final_url, source.source_type, cfg)
    now_iso = datetime.now(timezone.utc).isoformat()

    discovered = 0
    updated = 0
    unchanged = 0

    for rec in records:
        canonical = normalize_url(rec["url"]) or fetch_res.final_url
        stable_key = compute_stable_key(source.id, canonical, rec["title"], rec.get("guid"))
        content_hash = compute_content_hash(
            {"title": rec["title"], "summary": rec["summary"], "price": rec["price_numeric"], "fields": rec["fields"]}
        )

        existing = (
            db.query(CollectedItem)
            .filter(CollectedItem.source_id == source.id, CollectedItem.stable_key == stable_key)
            .first()
        )

        if not existing:
            item = CollectedItem(
                source_id=source.id,
                task_id=task_id,
                module_slug=source.module_slug,
                stable_key=stable_key,
                canonical_url=canonical,
                title=rec["title"],
                summary=rec["summary"],
                content_hash=content_hash,
                normalized_data=json.dumps(rec["fields"]),
                price_numeric=rec["price_numeric"],
                currency=rec["currency"],
                availability=rec["availability"],
                author=rec["author"],
                location=rec.get("location"),
                published_at=rec["published_at"],
                first_seen_at=now_iso,
                last_seen_at=now_iso,
            )
            db.add(item)
            db.flush()
            discovered += 1
            db.add(
                ItemObservation(
                    item_id=item.id,
                    run_id=run.id,
                    content_hash=content_hash,
                    price_numeric=rec["price_numeric"],
                    normalized_data=json.dumps(rec["fields"]),
                    observed_at=now_iso,
                )
            )
            if rec["price_numeric"] is not None:
                db.add(
                    PriceHistory(
                        item_id=item.id,
                        source_id=source.id,
                        run_id=run.id,
                        price_numeric=rec["price_numeric"],
                        currency=rec["currency"] or "USD",
                        availability=rec["availability"],
                        source_url=canonical,
                        observed_at=now_iso,
                    )
                )
        elif existing.content_hash != content_hash:
            prev_price = existing.price_numeric
            existing.title = rec["title"]
            existing.summary = rec["summary"]
            existing.content_hash = content_hash
            existing.normalized_data = json.dumps(rec["fields"])
            existing.price_numeric = rec["price_numeric"]
            existing.availability = rec["availability"]
            existing.last_seen_at = now_iso
            existing.observation_count += 1
            updated += 1

            db.add(
                ItemObservation(
                    item_id=existing.id,
                    run_id=run.id,
                    content_hash=content_hash,
                    price_numeric=rec["price_numeric"],
                    normalized_data=json.dumps(rec["fields"]),
                    observed_at=now_iso,
                )
            )

            if prev_price is not None and rec["price_numeric"] is not None and prev_price != rec["price_numeric"]:
                diff = round(rec["price_numeric"] - prev_price, 2)
                pct = round((diff / prev_price) * 100, 2) if prev_price else 0.0
                change_type = "price_drop" if diff < 0 else "price_increase"
                db.add(
                    PriceHistory(
                        item_id=existing.id,
                        source_id=source.id,
                        run_id=run.id,
                        price_numeric=rec["price_numeric"],
                        previous_price=prev_price,
                        price_diff=diff,
                        pct_change=pct,
                        currency=rec["currency"] or "USD",
                        source_url=canonical,
                        observed_at=now_iso,
                    )
                )
                db.add(
                    ChangeEvent(
                        source_id=source.id,
                        task_id=task_id,
                        item_id=existing.id,
                        run_id=run.id,
                        module_slug=source.module_slug,
                        change_type=change_type,
                        summary=f"{rec['title']} price changed from {prev_price} to {rec['price_numeric']} ({pct}%)",
                        previous_value=str(prev_price),
                        current_value=str(rec["price_numeric"]),
                        detected_at=now_iso,
                    )
                )
                db.add(
                    Notification(
                        source_id=source.id,
                        task_id=task_id,
                        module_slug=source.module_slug,
                        severity="alert" if diff < 0 else "info",
                        title=f"{source.name}: {change_type.replace('_', ' ')}",
                        message=f"{rec['title']} moved from {prev_price} to {rec['price_numeric']}",
                        dedup_key=f"{source.id}:{existing.id}:{rec['price_numeric']}",
                        created_at=now_iso,
                    )
                )
        else:
            existing.last_seen_at = now_iso
            existing.observation_count += 1
            unchanged += 1

    completed = datetime.now(timezone.utc)
    run.status = "completed"
    run.completed_at = completed.isoformat()
    run.duration_ms = int((completed - started).total_seconds() * 1000)
    run.items_discovered = discovered
    run.items_updated = updated
    run.items_unchanged = unchanged
    source.health_status = "healthy"
    source.last_collected_at = completed.isoformat()
    source.last_success_at = completed.isoformat()
    source.last_error = None
    db.commit()
    return run
