import json
from datetime import datetime, timezone
import httpx
from sqlalchemy.orm import Session
from app.config import get_settings
from app.db.models import AppSetting
from app.engine.ai import resolve_ai_runtime


def get_notification_preferences(db: Session) -> dict:
    row = db.query(AppSetting).filter(AppSetting.key == "notification_preferences").first()
    defaults = {
        "enabled_channels": {"in_app": True, "telegram": True, "discord": True, "ntfy": True, "slack": True, "email": True},
        "ntfy_topic_url": get_settings().ntfy_topic_url,
        "dedup_window_minutes": 30,
    }
    if not row:
        return defaults
    try:
        parsed = json.loads(row.value_json)
        return {**defaults, **parsed}
    except Exception:
        return defaults


def get_integration_statuses(db: Session) -> list[dict]:
    s = get_settings()
    prefs = get_notification_preferences(db)
    ntfy_url = prefs.get("ntfy_topic_url") or s.ntfy_topic_url
    ai = resolve_ai_runtime()

    return [
        {
            "id": "in_app",
            "name": "In-App Notification Center",
            "category": "notification",
            "status": "connected",
            "description": "Zero-configuration built-in alerts stored in SQLite.",
            "requiredEnvVars": [],
            "details": "Always active in local and server deployments.",
        },
        {
            "id": "ntfy",
            "name": "ntfy.sh Push Alerts",
            "category": "notification",
            "status": "configured" if ntfy_url else "not_configured",
            "description": "Free open-source push notifications without mandatory accounts.",
            "requiredEnvVars": ["NTFY_TOPIC_URL"],
            "details": f"Target topic: {ntfy_url}" if ntfy_url else "Set any public ntfy.sh topic URL below or via NTFY_TOPIC_URL.",
        },
        {
            "id": "telegram",
            "name": "Telegram Bot API",
            "category": "notification",
            "status": "configured" if (s.telegram_bot_token and s.telegram_chat_id) else "not_configured",
            "description": "Direct Telegram alerts via Bot API.",
            "requiredEnvVars": ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"],
            "details": "Bot token and chat ID configured." if (s.telegram_bot_token and s.telegram_chat_id) else "Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env to enable.",
        },
        {
            "id": "discord",
            "name": "Discord Webhook API",
            "category": "notification",
            "status": "configured" if s.discord_webhook_url else "not_configured",
            "description": "Structured embeds posted directly to your Discord channel.",
            "requiredEnvVars": ["DISCORD_WEBHOOK_URL"],
            "details": "Webhook URL configured." if s.discord_webhook_url else "Add DISCORD_WEBHOOK_URL in .env to enable.",
        },
        {
            "id": "slack",
            "name": "Slack Incoming Webhook",
            "category": "notification",
            "status": "configured" if s.slack_webhook_url else "not_configured",
            "description": "Operational notifications routed to Slack channels.",
            "requiredEnvVars": ["SLACK_WEBHOOK_URL"],
            "details": "Webhook URL configured." if s.slack_webhook_url else "Add SLACK_WEBHOOK_URL in .env to enable.",
        },
        {
            "id": "email",
            "name": "Email (SMTP)",
            "category": "notification",
            "status": "configured" if (s.smtp_host and s.smtp_username and s.smtp_password) else "not_configured",
            "description": "Direct SMTP email delivery for digests and high-priority alerts.",
            "requiredEnvVars": ["SMTP_HOST", "SMTP_PORT", "SMTP_USERNAME", "SMTP_PASSWORD", "EMAIL_FROM"],
            "details": f"SMTP relay {s.smtp_host}:{s.smtp_port}" if (s.smtp_host and s.smtp_username) else "Optional SMTP credentials not configured.",
        },
        {
            "id": "ai_provider",
            "name": "AI Synthesis (Gemini / OpenAI / Anthropic / Local Ollama)",
            "category": "ai",
            "status": "configured" if ai.configured else "not_configured",
            "description": "Optional AI rule suggestion, item analysis, and executive briefs. All core scraping and change detection work without AI.",
            "requiredEnvVars": ["GEMINI_API_KEY", "AI_PROVIDER", "AI_API_KEY", "AI_BASE_URL", "AI_MODEL"],
            "details": f"{ai.description} · Model: {ai.model}" if ai.configured else ai.description,
        },
        {
            "id": "sqlite",
            "name": "Local SQLite Persistence",
            "category": "storage",
            "status": "connected",
            "description": "Zero-cost local relational storage.",
            "requiredEnvVars": ["DATABASE_URL"],
            "details": f"Active database: {s.resolved_database_url}",
        },
    ]


async def test_notification_provider(db: Session, provider: str) -> dict:
    s = get_settings()
    prefs = get_notification_preferences(db)

    if provider == "in_app":
        return {"status": "sent", "detail": "In-app notification channel is operational."}

    if provider == "ntfy":
        topic = prefs.get("ntfy_topic_url") or s.ntfy_topic_url
        if not topic:
            return {"status": "not_configured", "detail": "No ntfy.sh topic URL saved."}
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.post(topic, content="OMNIRADAR test alert", headers={"Title": "OMNIRADAR Connectivity Test"})
            return {"status": "sent" if r.status_code < 400 else "failed", "detail": f"HTTP {r.status_code}"}

    if provider == "telegram":
        if not (s.telegram_bot_token and s.telegram_chat_id):
            return {"status": "not_configured", "detail": "TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID not configured."}
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.post(
                f"https://api.telegram.org/bot{s.telegram_bot_token}/sendMessage",
                json={"chat_id": s.telegram_chat_id, "text": "OMNIRADAR test alert"},
            )
            return {"status": "sent" if r.status_code < 400 else "failed", "detail": f"HTTP {r.status_code}"}

    if provider == "discord":
        if not s.discord_webhook_url:
            return {"status": "not_configured", "detail": "DISCORD_WEBHOOK_URL not configured."}
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.post(s.discord_webhook_url, json={"content": "OMNIRADAR test alert"})
            return {"status": "sent" if r.status_code < 400 else "failed", "detail": f"HTTP {r.status_code}"}

    if provider == "slack":
        if not s.slack_webhook_url:
            return {"status": "not_configured", "detail": "SLACK_WEBHOOK_URL not configured."}
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.post(s.slack_webhook_url, json={"text": "OMNIRADAR test alert"})
            return {"status": "sent" if r.status_code < 400 else "failed", "detail": f"HTTP {r.status_code}"}

    return {"status": "not_configured", "detail": f"{provider} configuration incomplete."}
