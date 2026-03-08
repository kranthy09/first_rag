from celery import Celery

from app.config import settings

celery_app = Celery(
    "rag_worker",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
    include=["app.tasks.ingest", "app.tasks.analysis"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_queues={
        "rag_tasks": {"exchange": "rag_tasks", "routing_key": "rag_tasks"},
    },
    task_default_queue="rag_tasks",
    task_default_exchange="rag_tasks",
    task_default_routing_key="rag_tasks",
    task_acks_late=True,
    worker_prefetch_multiplier=1,
)
