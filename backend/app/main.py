"""TaskFlow FastAPI application entrypoint."""

import asyncio
from contextlib import asynccontextmanager
import logging
from typing import AsyncGenerator, Optional
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import api_router
from app.core.config import settings
from app.core.database import AsyncSessionLocal, engine
from app.core.exceptions import register_exception_handlers
from app.core.logging_config import setup_logging
from app.core.middleware import RequestTrackingMiddleware
from app.core.redis import close_redis_client, init_redis_client
from app.seed.seed_data import run_seed
from app.workers.activity_worker import ActivitySQSWorker

# Initialize centralized logging and sensitive data sanitization filter
setup_logging()
logger = logging.getLogger("taskflow.main")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application lifespan manager for startup and shutdown hooks."""
    try:
        await init_redis_client()
    except Exception as exc:
        logger.warning("Failed to initialize Redis client on startup: %s", exc)

    try:
        async with AsyncSessionLocal() as session:
            await run_seed(session)
    except Exception as exc:
        logger.warning("Database seed check failed on startup: %s", exc)

    worker: Optional[ActivitySQSWorker] = None
    worker_task: Optional[asyncio.Task[None]] = None
    try:
        worker = ActivitySQSWorker()
        worker_task = asyncio.create_task(worker.run())
    except Exception as exc:
        logger.warning("Failed to start embedded ActivitySQSWorker on startup: %s", exc)

    yield

    if worker and worker_task:
        worker.stop()
        try:
            await worker_task
        except Exception as exc:
            logger.warning("Error while stopping ActivitySQSWorker: %s", exc)

    await engine.dispose()  
    await close_redis_client()
    logger.info("Server stopped; database engine disposed and Redis connection closed")


def create_app() -> FastAPI:
    """Application factory for TaskFlow backend."""
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        debug=settings.DEBUG,
        lifespan=lifespan,
    )

    # 1. Request ID tracking, duration measurement, and sanitized logging middleware
    app.add_middleware(RequestTrackingMiddleware)

    # 2. CORS configuration for frontend interaction with explicitly defined methods and headers
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=settings.CORS_ALLOWED_METHODS,
        allow_headers=settings.CORS_ALLOWED_HEADERS,
        expose_headers=["X-Request-ID", "X-Process-Time"],
    )

    # 3. Centralized exception handlers for uniform JSON error responses
    register_exception_handlers(app)

    # 4. Register centralized API router (/task_management/api/v1)
    app.include_router(api_router)

    return app


app = create_app()

