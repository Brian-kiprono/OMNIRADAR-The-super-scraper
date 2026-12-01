from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    frontend_origin: str = "http://localhost:5173"
    data_dir: str = str(Path(__file__).resolve().parents[2] / "data")
    database_url: str = ""
    secret_key: str = "change-me-for-production-deployments"
    auth_mode: str = "single_user"
    omniradar_user_agent: str = "OMNIRADAR/1.0 (+https://github.com/omniradar/omniradar; local-first web intelligence)"
    max_response_bytes: int = 5 * 1024 * 1024
    request_timeout_seconds: float = 15.0
    min_interval_minutes: int = 5
    max_concurrent_fetches: int = 3

    # Optional external integrations & Universal AI API
    telegram_bot_token: str = ""
    telegram_chat_id: str = ""
    discord_webhook_url: str = ""
    ntfy_topic_url: str = ""
    slack_webhook_url: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    email_from: str = ""
    redis_url: str = ""
    gemini_api_key: str = ""
    ai_provider: str = ""
    ai_api_key: str = ""
    ai_base_url: str = ""
    ai_model: str = ""

    @property
    def resolved_database_url(self) -> str:
        if self.database_url:
            return self.database_url
        data_path = Path(self.data_dir)
        data_path.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{(data_path / 'omniradar.db').as_posix()}"


@lru_cache
def get_settings() -> Settings:
    return Settings()
