from contextlib import asynccontextmanager

import redis.asyncio as aioredis
import structlog
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError

from app.config import settings
from app.db import engine
from app.middleware.errors import (
    sqlalchemy_exception_handler,
    unhandled_exception_handler,
    validation_exception_handler,
)
from app.middleware.logging import LoggingMiddleware
from app.routers import analyses, chat, documents, health, sessions

logger = structlog.get_logger()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Validate required env vars
    required = {
        "AGENTSET_API_KEY": settings.AGENTSET_API_KEY,
        "DATABASE_URL": settings.DATABASE_URL,
        "CELERY_BROKER_URL": settings.CELERY_BROKER_URL,
    }
    missing = [k for k, v in required.items() if not v]
    if missing:
        raise RuntimeError(
            f"Missing required environment variables: {missing}"
        )

    if not settings.OPENAI_API_KEY:
        logger.warning(
            "OPENAI_API_KEY not set — chat completions will fail"
        )

    # Ping DB
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except Exception as exc:
        raise RuntimeError(
            f"Database connection failed on startup: {exc}"
        ) from exc

    # Ping Redis
    try:
        r = aioredis.from_url(settings.REDIS_URL, socket_connect_timeout=3)
        await r.ping()
        await r.aclose()
    except Exception as exc:
        raise RuntimeError(
            f"Redis connection failed on startup: {exc}"
        ) from exc

    logger.info("services_ready")
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="RAG Portal API", version="1.0.0", lifespan=lifespan)

    # Middleware — order matters: LoggingMiddleware wraps everything
    app.add_middleware(LoggingMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Exception handlers — specific before generic
    app.add_exception_handler(
        RequestValidationError, validation_exception_handler
    )
    app.add_exception_handler(IntegrityError, sqlalchemy_exception_handler)
    app.add_exception_handler(OperationalError, sqlalchemy_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)

    app.include_router(health.router, tags=["health"])
    app.include_router(documents.router, prefix="/documents", tags=["documents"])
    app.include_router(sessions.router, prefix="/sessions", tags=["sessions"])
    app.include_router(chat.router, prefix="/sessions", tags=["chat"])
    # analyses router handles /sessions/{id}/analyses AND /analyses/{id}
    app.include_router(analyses.router)

    return app


app = create_app()
