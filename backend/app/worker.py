import asyncio
from datetime import datetime, timedelta, timezone
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from app.db.models import MonitoringTask, SessionLocal, Source
from app.engine.collector import run_source_collection


async def tick_due_tasks():
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        due = (
            db.query(MonitoringTask)
            .filter(MonitoringTask.is_active.is_(True))
            .all()
        )
        for task in due:
            if task.next_run_at and task.next_run_at > now.isoformat():
                continue
            source = db.query(Source).filter(Source.id == task.source_id, Source.status == "active").first()
            if not source:
                continue
            task.next_run_at = (now + timedelta(minutes=max(5, task.interval_minutes))).isoformat()
            db.commit()
            await run_source_collection(db, source, trigger_type="scheduled")
            task.last_run_at = datetime.now(timezone.utc).isoformat()
            db.commit()
    finally:
        db.close()


async def main():
    scheduler = AsyncIOScheduler()
    scheduler.add_job(tick_due_tasks, "interval", seconds=30, max_instances=1)
    scheduler.start()
    print("OMNIRADAR Python background worker started. Monitoring continues while this process runs.")
    try:
        while True:
            await asyncio.sleep(5)
    except (KeyboardInterrupt, SystemExit):
        scheduler.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
