"""Pytest configuration and fixtures for testing."""

import asyncio
from contextlib import asynccontextmanager
from typing import AsyncGenerator
import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import StaticPool

from httpx import ASGITransport, AsyncClient

from app.core.config import settings
from app.core.cache import cache_service
from app.core.database import Base, get_db
from app.core.rate_limiter import rate_limiter
from app.core.redis import set_redis_client
from app.core.redis_session import redis_session_service
from app.main import app
from app.services.sqs_producer import sqs_producer
from tests.fake_redis import FakeRedis

# Force testing environment for isolated, non-blocking test execution
settings.ENVIRONMENT = "testing"


@pytest.fixture(scope="session", autouse=True)
def disable_app_lifespan():
    """Replaces FastAPI lifespan with a no-op during tests to avoid real Redis/DB/SQS connections."""
    original_lifespan = app.router.lifespan_context

    @asynccontextmanager
    async def noop_lifespan(_app):
        yield

    app.router.lifespan_context = noop_lifespan
    yield
    app.router.lifespan_context = original_lifespan


@pytest.fixture(autouse=True)
def auto_mock_redis():
    """Provides an isolated FakeRedis client for tests so test execution is self-contained."""
    fake_redis = FakeRedis()
    set_redis_client(fake_redis)
    redis_session_service._redis = fake_redis
    rate_limiter._redis = fake_redis
    cache_service._redis = fake_redis
    yield fake_redis
    set_redis_client(None)
    redis_session_service._redis = None
    rate_limiter._redis = None
    cache_service._redis = None


@pytest.fixture(autouse=True)
def auto_mock_sqs(monkeypatch):
    """Prevents tests from attempting real network calls to SQS/Floci during activity logging."""
    def _mock_send_activity_event(*args, **kwargs):
        return {"success": False, "event_id": kwargs.get("event_id", "test_evt"), "error": "mocked"}

    monkeypatch.setattr(sqs_producer, "send_activity_event", _mock_send_activity_event)



@pytest_asyncio.fixture(scope="function")
async def test_engine() -> AsyncGenerator[AsyncEngine, None]:
    """Provides an isolated in-memory SQLite async engine for tests."""
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        echo=False,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    yield engine

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture(scope="function")
async def db_session(test_engine: AsyncEngine) -> AsyncGenerator[AsyncSession, None]:
    """Provides a transactional async database session."""
    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
        autocommit=False,
    )
    async with session_factory() as session:
        yield session
        await session.rollback()


@pytest_asyncio.fixture(scope="function")
async def async_client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Provides an authenticated HTTP test client with database dependency override."""
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
    app.dependency_overrides.clear()
