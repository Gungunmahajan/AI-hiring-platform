"""Typed settings, read from environment variables or interview-service/.env.

Secrets are SecretStr so they never show up in logs, reprs or error pages.
"""

from functools import lru_cache

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # LiveKit (Cloud: wss://<project>.livekit.cloud, local dev: ws://localhost:7880)
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: SecretStr
    livekit_public_url: str | None = None  # what browsers use, if it differs from livekit_url

    # Shared secret for server-to-server calls from the Next.js app.
    internal_api_key: SecretStr = Field(min_length=32)

    # Access tokens are only needed to *join*; LiveKit refreshes the session afterwards.
    token_ttl_seconds: int = Field(default=600, ge=60, le=3600)
    observer_token_ttl_seconds: int = Field(default=600, ge=60, le=3600)

    # Rooms
    room_prefix: str = Field(default="interview", pattern=r"^[a-z][a-z0-9-]{0,30}$")
    room_empty_timeout_seconds: int = Field(default=300, ge=30)  # close if nobody joins
    room_departure_timeout_seconds: int = Field(default=120, ge=10)  # close after the last person leaves
    room_max_participants: int = Field(default=6, ge=2, le=50)  # candidate, AI agent, observers

    cors_origins: list[str] = []
    log_level: str = "INFO"

    # ---------- scheduling, email, reminders ----------
    app_env: str = Field(default="development", pattern=r"^(development|test|production)$")
    # postgresql+psycopg://user:pass@host:5432/db (SQLite is accepted for local tests only).
    database_url: str = "postgresql+psycopg://interview:interview@127.0.0.1:5433/interview"
    redis_url: str = "redis://127.0.0.1:6379/0"

    # Public URL of the Next.js app; join links in emails point here.
    public_app_url: str = "http://localhost:3000"
    # Public URL of the HR website, when HR runs on a different site; HR mail links (applicants, reports) point here. Empty = same as public_app_url.
    hr_app_url: str | None = None
    # Signs join tokens (HMAC). Only a hash of each token is stored. Min 32 chars.
    join_token_secret: SecretStr = Field(min_length=32)

    # Join window around the booked start time (must match RULES in the Next.js app).
    join_early_minutes: int = Field(default=10, ge=0, le=60)
    join_late_minutes: int = Field(default=30, ge=5, le=240)
    # Booking rules
    booking_lead_minutes: int = Field(default=120, ge=0)  # earliest bookable start = now + lead
    booking_horizon_days: int = Field(default=30, ge=1, le=180)
    default_slot_minutes: int = Field(default=30, ge=10, le=180)

    resume_storage_dir: str = "storage/resumes"
    resume_max_bytes: int = 5 * 1024 * 1024

    # Email. backend=smtp sends real mail (SendGrid, SES, Mailgun, Gmail... over SMTP);
    # backend=console only logs it and is refused when APP_ENV=production.
    email_backend: str = Field(default="smtp", pattern=r"^(smtp|console)$")
    smtp_host: str = "localhost"
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    smtp_security: str = Field(default="starttls", pattern=r"^(starttls|ssl|none)$")
    smtp_timeout_seconds: int = Field(default=15, ge=1, le=120)
    email_from: str = "AI Interviews <interviews@example.com>"
    email_reply_to: str | None = None
    support_email: str = "support@example.com"
    company_name: str = ""  # optional; shown in emails when set
    email_max_attempts: int = Field(default=5, ge=1, le=20)

    # Reminders (minutes before the start). Defaults: 24 h and 30 min.
    reminder_offsets_minutes: list[int] = [24 * 60, 30]

    @field_validator("email_backend")
    @classmethod
    def _no_console_mail_in_prod(cls, v: str, info) -> str:
        if v == "console" and info.data.get("app_env") == "production":
            raise ValueError("EMAIL_BACKEND=console is not allowed when APP_ENV=production")
        return v

    @field_validator("database_url")
    @classmethod
    def _no_sqlite_in_prod(cls, v: str, info) -> str:
        if v.startswith("sqlite") and info.data.get("app_env") == "production":
            raise ValueError("use PostgreSQL in production")
        return v

    @field_validator("public_app_url", "hr_app_url")
    @classmethod
    def _strip_slash(cls, v: str | None) -> str | None:
        return v.rstrip("/") if v else None

    @field_validator("livekit_url", "livekit_public_url")
    @classmethod
    def _ws_scheme(cls, v: str | None) -> str | None:
        if v and not v.startswith(("ws://", "wss://", "http://", "https://")):
            raise ValueError("must start with wss://, ws://, https:// or http://")
        return v.rstrip("/") if v else v

    @property
    def browser_url(self) -> str:
        """URL handed to browsers (always a ws/wss URL)."""
        url = self.livekit_public_url or self.livekit_url
        return url.replace("https://", "wss://", 1).replace("http://", "ws://", 1)


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]  # values come from the environment
