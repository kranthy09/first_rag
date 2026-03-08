import os
import re
import time
from datetime import datetime, timezone

import httpx
import structlog
from celery import Task
from sqlalchemy import create_engine, update
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from app.celery_app import celery_app
from app.config import settings

logger = structlog.get_logger()

BASE = "https://api.agentset.ai/v1"
POLL_INTERVAL = 5
POLL_TIMEOUT = 300

DONE_STATUSES = {"COMPLETED", "FAILED", "CANCELLED"}

# Map file extensions to MIME types Agentset accepts.
# Using extension (not browser-supplied Content-Type) is reliable because
# browsers often send "application/octet-stream" or add "; charset=UTF-8".
_EXT_TO_MIME: dict[str, str] = {
    ".pdf":      "application/pdf",
    ".txt":      "text/plain",
    ".md":       "text/markdown",
    ".markdown": "text/markdown",
    ".docx": (
        "application/vnd.openxmlformats-officedocument"
        ".wordprocessingml.document"
    ),
    ".doc":  "application/msword",
    ".pptx": (
        "application/vnd.openxmlformats-officedocument"
        ".presentationml.presentation"
    ),
    ".xlsx": (
        "application/vnd.openxmlformats-officedocument"
        ".spreadsheetml.sheet"
    ),
    ".xls":      "application/vnd.ms-excel",
    ".csv":      "text/csv",
    ".html":     "text/html",
    ".htm":      "text/html",
    ".json":     "application/json",
    ".xml":      "text/xml",
    ".rtf":      "application/rtf",
    ".epub":     "application/epub+zip",
}

# MIME types browsers emit that are too generic for Agentset validation.
_GENERIC_MIME = {"application/octet-stream", "binary/octet-stream", ""}


def _normalize_mime(file_name: str, browser_mime: str) -> str:
    """Return a clean MIME type Agentset can validate.

    Priority:
    1. Extension-derived type (most reliable).
    2. Browser-supplied type with charset/params stripped.
    3. Fallback to text/plain for unrecognised generic types.
    """
    ext = os.path.splitext(file_name.lower())[1]
    if ext in _EXT_TO_MIME:
        return _EXT_TO_MIME[ext]

    # Strip "; charset=UTF-8" and similar parameters browsers append.
    clean = browser_mime.split(";")[0].strip().lower()
    if clean in _GENERIC_MIME:
        return "text/plain"
    return clean


def _raise_for_status(resp: httpx.Response, step: str) -> None:
    """Raise HTTPStatusError with full Agentset response body logged."""
    if resp.is_error:
        logger.error(
            "agentset_api_error",
            step=step,
            status_code=resp.status_code,
            url=str(resp.url),
            body=resp.text,
        )
        resp.raise_for_status()


def _sync_engine():
    sync_url = settings.DATABASE_URL.replace(
        "postgresql+asyncpg://", "postgresql://"
    )
    return create_engine(sync_url, poolclass=NullPool)


def _slug(doc_id: int) -> str:
    return re.sub(r"[^a-z0-9-]", "-", f"doc-{doc_id}").strip("-")


class IngestTask(Task):
    """Custom Task base that marks document status=error on final failure."""

    def on_failure(self, exc, task_id, args, kwargs, einfo):
        doc_id = args[0] if args else kwargs.get("doc_id")
        log = logger.bind(doc_id=doc_id, task_id=task_id)
        log.error(
            "ingest_document permanently failed",
            exc_type=type(exc).__name__,
            error=str(exc),
        )
        if doc_id is None:
            return
        engine = _sync_engine()
        try:
            from app.models.document import Document

            with Session(engine) as db:
                db.execute(
                    update(Document)
                    .where(Document.id == doc_id)
                    .values(status="error")
                )
                db.commit()
        except Exception:
            pass
        finally:
            engine.dispose()


@celery_app.task(
    bind=True,
    base=IngestTask,
    name="app.tasks.ingest.ingest_document",
    max_retries=3,
    default_retry_delay=5,
    queue="rag_tasks",
)
def ingest_document(self, doc_id: int) -> dict:
    from app.models.document import Document

    log = logger.bind(doc_id=doc_id, task_id=self.request.id)
    log.info("ingest_document started")

    engine = _sync_engine()
    headers = {"Authorization": f"Bearer {settings.AGENTSET_API_KEY}"}

    # Session 1: load doc and mark processing
    with Session(engine) as db:
        doc = db.get(Document, doc_id)
        if doc is None:
            log.error("document not found")
            engine.dispose()
            return {"status": "error", "detail": "document not found"}

        file_data: bytes = bytes(doc.file_data)
        file_name: str = doc.name
        existing_namespace_id: str | None = doc.agentset_namespace_id

        # Normalize MIME here so we store/log the resolved type.
        mime_type: str = _normalize_mime(file_name, doc.mime_type)

        db.execute(
            update(Document)
            .where(Document.id == doc_id)
            .values(status="processing")
        )
        db.commit()

    log.info(
        "step_load_doc",
        mime_type=mime_type,
        existing_namespace_id=existing_namespace_id,
    )

    try:
        # Step 1 — create namespace (skip on retry if already created)
        if existing_namespace_id:
            namespace_id = existing_namespace_id
            log.info("step_namespace_reused", namespace_id=namespace_id)
        else:
            resp = httpx.post(
                f"{BASE}/namespace",
                headers=headers,
                json={
                    "name": f"doc_{doc_id}",
                    "slug": _slug(doc_id),
                },
                timeout=30,
            )
            _raise_for_status(resp, "create_namespace")
            namespace_id = resp.json()["data"]["id"]
            log.info("step_namespace_created", namespace_id=namespace_id)

            with Session(engine) as db:
                db.execute(
                    update(Document)
                    .where(Document.id == doc_id)
                    .values(agentset_namespace_id=namespace_id)
                )
                db.commit()

        # Step 2 — get presigned upload URL
        resp = httpx.post(
            f"{BASE}/namespace/{namespace_id}/uploads",
            headers=headers,
            json={
                "fileName": file_name,
                "contentType": mime_type,
                "fileSize": len(file_data),
            },
            timeout=30,
        )
        _raise_for_status(resp, "create_presigned_url")
        upload_resp = resp.json()["data"]
        presigned_url: str = upload_resp["url"]
        file_key: str = upload_resp["key"]
        log.info("step_presigned_url_obtained")

        # Step 3 — PUT file to presigned URL (no auth header)
        put_resp = httpx.put(
            presigned_url,
            content=file_data,
            headers={"Content-Type": mime_type},
            timeout=120,
        )
        _raise_for_status(put_resp, "upload_file")
        log.info("step_file_uploaded")

        # Step 4 — create ingest job
        resp = httpx.post(
            f"{BASE}/namespace/{namespace_id}/ingest-jobs",
            headers=headers,
            json={
                "payload": {
                    "type": "MANAGED_FILE",
                    "key": file_key,
                    "fileName": file_name,
                }
            },
            timeout=30,
        )
        _raise_for_status(resp, "create_ingest_job")
        job_id: str = resp.json()["data"]["id"]
        log.info("step_ingest_job_created", job_id=job_id)

        # Step 5 — poll ingest job until terminal status
        deadline = time.monotonic() + POLL_TIMEOUT
        job_status = "QUEUED"
        while (
            job_status not in DONE_STATUSES
            and time.monotonic() < deadline
        ):
            time.sleep(POLL_INTERVAL)
            resp = httpx.get(
                f"{BASE}/namespace/{namespace_id}"
                f"/ingest-jobs/{job_id}",
                headers=headers,
                timeout=30,
            )
            _raise_for_status(resp, "poll_ingest_job")
            job_status = resp.json()["data"]["status"]
            log.info("step_poll_ingest_job", status=job_status)

        if job_status != "COMPLETED":
            raise RuntimeError(
                f"Ingest job ended with status: {job_status}"
            )

        # Session 2: mark indexed
        with Session(engine) as db:
            db.execute(
                update(Document)
                .where(Document.id == doc_id)
                .values(
                    status="indexed",
                    indexed_at=datetime.now(timezone.utc),
                )
            )
            db.commit()

        log.info("ingest_document completed")
        return {"status": "indexed", "namespace_id": namespace_id}

    except Exception as exc:
        log.warning(
            "ingest_document attempt failed — retrying",
            error=str(exc),
            retries=self.request.retries,
        )
        raise self.retry(exc=exc, countdown=5)

    finally:
        engine.dispose()
