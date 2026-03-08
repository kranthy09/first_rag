import redis.asyncio as aioredis
from fastapi import APIRouter
from sqlalchemy import text

from app.config import settings
from app.db import engine

router = APIRouter()


@router.get("/health")
async def health_check() -> dict:
    result = {"status": "ok", "db": "error", "redis": "error", "rabbitmq": "unknown"}

    # Check DB
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        result["db"] = "ok"
    except Exception:
        result["status"] = "degraded"

    # Check Redis
    try:
        client = aioredis.from_url(settings.REDIS_URL, socket_connect_timeout=2)
        await client.ping()
        await client.aclose()
        result["redis"] = "ok"
    except Exception:
        result["status"] = "degraded"

    # RabbitMQ — basic reachability via amqp URL parse (no blocking connect)
    try:
        import aio_pika

        connection = await aio_pika.connect_robust(
            settings.CELERY_BROKER_URL, connection_timeout=3
        )
        await connection.close()
        result["rabbitmq"] = "ok"
    except Exception:
        result["rabbitmq"] = "error"
        result["status"] = "degraded"

    return result
