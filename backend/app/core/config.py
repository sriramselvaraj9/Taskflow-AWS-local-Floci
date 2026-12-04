"""Centralized application settings using Pydantic Settings."""

from pathlib import Path
from typing import List, Literal, Optional, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
_ENV_FILE_PATH = _BACKEND_DIR / ".env"


class Settings(BaseSettings):
    """Application configuration and environment variable validator."""

    model_config = SettingsConfigDict(
        env_file=(str(_ENV_FILE_PATH), ".env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # Core Application Telemetry
    APP_NAME: str = "TaskFlow"
    APP_VERSION: str = "0.1.1"
    ENVIRONMENT: Literal["development", "staging", "production", "testing"] = "development"
    DEBUG: bool = False
    PORT: int = 8000
    HOST: str = "0.0.0.0"
    API_V1_STR: str = "/task_management/api/v1"

    # Frontend Canonical URL & CORS
    FRONTEND_URL: str = "http://localhost:3000"
    CORS_ORIGINS: Union[str, List[str]] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://localhost:3002",
    ]
    CORS_ALLOWED_METHODS: List[str] = [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS",
        "HEAD",
    ]
    CORS_ALLOWED_HEADERS: List[str] = [
        "Content-Type",
        "Authorization",
        "X-Request-ID",
        "Accept",
        "Origin",
        "x-user-id",
        "x-user-name",
        "x-user-role",
        "x-user-email",
    ]

    # Database Configuration (PostgreSQL Async via asyncpg)
    POSTGRES_SERVER: str
    POSTGRES_PORT: int
    POSTGRES_USER: str
    POSTGRES_PASSWORD: str
    POSTGRES_DB: str
    DATABASE_URL: Optional[str] = None

    # Connection Pool Settings
    DB_POOL_SIZE: int = 20
    DB_MAX_OVERFLOW: int = 10
    DB_POOL_TIMEOUT: int = 30
    DB_POOL_PRE_PING: bool = True
    DB_ECHO: bool = False
    DB_EXPIRE_ON_COMMIT: bool = False

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def assemble_db_connection(cls, v: Optional[str], info) -> str:
        """Assembles postgresql+asyncpg URL if not explicitly supplied, normalizing cloud prefixes."""
        if isinstance(v, str) and v.strip():
            url = v.strip()
            # Normalize cloud provider URL schemes (e.g. Render, Heroku, Neon) to asyncpg
            if url.startswith("postgres://"):
                url = url.replace("postgres://", "postgresql+asyncpg://", 1)
            elif url.startswith("postgresql://") and not url.startswith("postgresql+asyncpg://"):
                url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
            return url
        data = info.data
        user = data.get("POSTGRES_USER")
        password = data.get("POSTGRES_PASSWORD")
        server = data.get("POSTGRES_SERVER")
        port = data.get("POSTGRES_PORT")
        db_name = data.get("POSTGRES_DB")
        if not (user and password and server and port and db_name):
            raise ValueError("DATABASE_URL or (POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_SERVER, POSTGRES_PORT, POSTGRES_DB) must be provided in environment.")
        return f"postgresql+asyncpg://{user}:{password}@{server}:{port}/{db_name}"

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        """Parses comma-separated string, JSON string, or list of CORS origins."""
        if isinstance(v, str):
            v_trimmed = v.strip()
            if v_trimmed.startswith("[") and v_trimmed.endswith("]"):
                import json
                try:
                    parsed = json.loads(v_trimmed)
                    if isinstance(parsed, list):
                        return [str(item).strip() for item in parsed if str(item).strip()]
                except Exception:
                    pass
            return [origin.strip() for origin in v_trimmed.split(",") if origin.strip()]
        if isinstance(v, list):
            return v
        return []

    # Security & Tokens (Loaded strictly from environment / .env, never hardcoded)
    JWT_SECRET: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    REFRESH_TOKEN_GRACE_SECONDS: int = 30
    INVITE_TOKEN_EXPIRE_DAYS: int = 7
    OTP_EXPIRE_MINUTES: int = 10
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = 5
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 300

    @field_validator("JWT_SECRET")
    @classmethod
    def validate_jwt_secret(cls, v: str) -> str:
        """Ensures secure JWT secret with minimum length requirements."""
        if not v or len(v.strip()) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters long.")
        return v.strip()

    # Redis Cache & Sessions
    REDIS_HOST: str
    REDIS_PORT: int
    REDIS_PASSWORD: Optional[str] = None
    REDIS_DB: int = 0
    REDIS_URL: Optional[str] = None
    REDIS_TIMEOUT_MS: int = 1500

    # Cache & Performance Configuration (Phase F)
    CACHE_ENABLED: bool = True
    CACHE_KEY_PREFIX: str = "taskflow:cache"
    CACHE_TTL_DASHBOARD: int = 60
    CACHE_TTL_ANALYTICS: int = 180
    CACHE_TTL_TASKS: int = 30
    CACHE_TTL_PROJECTS: int = 60
    CACHE_TTL_COLUMNS: int = 300
    CACHE_TTL_ACTIVITIES: int = 60
    CACHE_TTL_USERS: int = 60

    @field_validator("REDIS_URL", mode="before")
    @classmethod
    def assemble_redis_connection(cls, v: Optional[str], info) -> str:
        if isinstance(v, str) and v.strip():
            return v.strip()
        data = info.data
        host = data.get("REDIS_HOST")
        port = data.get("REDIS_PORT")
        db = data.get("REDIS_DB") or 0
        password = data.get("REDIS_PASSWORD")
        if not (host and port):
            raise ValueError("REDIS_URL or (REDIS_HOST, REDIS_PORT) must be provided in environment.")
        auth = f":{password}@" if password else ""
        return f"redis://{auth}{host}:{port}/{db}"

    # Email Dispatcher Settings
    BREVO_API_KEY: str
    BREVO_USER: str
    BREVO_FROM: str

    @field_validator("BREVO_API_KEY", mode="before")
    @classmethod
    def clean_brevo_api_key(cls, v: str) -> str:
        if not v or not isinstance(v, str):
            return v
        cleaned = v.strip().strip('"\'')
        while cleaned.startswith("xkeysib-xkeysib-"):
            cleaned = "xkeysib-" + cleaned[len("xkeysib-xkeysib-") :]
        return cleaned

    # AWS / Floci Cloud Services & Secrets Configuration
    AWS_DEFAULT_REGION: str
    AWS_REGION: Optional[str] = None
    AWS_ACCESS_KEY_ID: str
    AWS_SECRET_ACCESS_KEY: str
    AWS_ENDPOINT_URL: Optional[str] = None
    FLOCI_ENDPOINT_URL: Optional[str] = None
    LOCALSTACK_ENDPOINT_URL: Optional[str] = None
    BACKEND_SECRET_ID: str

    # S3 Object Storage Configuration
    S3_AVATAR_BUCKET: str
    S3_PUBLIC_ENDPOINT_URL: Optional[str] = None
    S3_AVATAR_PREFIX: str = "avatars"
    ALLOWED_AVATAR_TYPES: str = "image/png,image/jpeg,image/jpg,image/webp"
    MAX_AVATAR_SIZE_BYTES: int = 2097152
    PRESIGNED_EXPIRATION_SECONDS: int = 300

    # SQS Queue Configuration
    SQS_ACTIVITY_QUEUE_NAME: str
    SQS_ACTIVITY_QUEUE_URL: Optional[str] = None
    SQS_ACTIVITY_DLQ_NAME: str

    @property
    def effective_aws_region(self) -> str:
        return self.AWS_DEFAULT_REGION or self.AWS_REGION or ""

    @property
    def effective_aws_endpoint_url(self) -> Optional[str]:
        return self.AWS_ENDPOINT_URL or self.FLOCI_ENDPOINT_URL or self.LOCALSTACK_ENDPOINT_URL

    @property
    def effective_s3_public_endpoint_url(self) -> Optional[str]:
        return self.S3_PUBLIC_ENDPOINT_URL or self.effective_aws_endpoint_url


# Global singleton settings instance
settings = Settings()
