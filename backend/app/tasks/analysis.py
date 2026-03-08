import json
import time

import httpx
import structlog
from celery import Task
from openai import OpenAI
from sqlalchemy import create_engine, text, update
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from app.celery_app import celery_app
from app.config import settings

logger = structlog.get_logger()

BASE = "https://api.agentset.ai/v1"

FIT_SYSTEM = (
    "You are a document analyst. Given template documents (defining requirements, "
    "criteria, standards, or reference patterns) and a source document, evaluate "
    "how well the source document satisfies the template requirements. "
    "Return JSON only (no extra text): "
    '{"verdict":"fit"|"unfit","score":0-100,'
    '"reasoning":"<2-3 sentences>"}'
)

DOC_GEN_SYSTEM = (
    "You are a technical writer. Given template documents (showing structure "
    "and format) and source documents (raw content), produce a complete "
    "document that follows the template structure exactly, populated with "
    "content from the source documents. Return the full document as markdown."
)


def _sync_engine():
    sync_url = settings.DATABASE_URL.replace(
        "postgresql+asyncpg://", "postgresql://"
    )
    return create_engine(sync_url, poolclass=NullPool)


class AnalysisTask(Task):
    """Custom Task base: marks analysis status=error on final failure."""

    def on_failure(self, exc, task_id, args, kwargs, einfo):
        analysis_id = args[0] if args else kwargs.get("analysis_id")
        log = logger.bind(analysis_id=analysis_id, task_id=task_id)
        log.error(
            "analysis permanently failed",
            exc_type=type(exc).__name__,
            error=str(exc),
        )
        if analysis_id is None:
            return
        engine = _sync_engine()
        try:
            from app.models.analysis import Analysis as AnalysisModel

            with Session(engine) as db:
                db.execute(
                    update(AnalysisModel)
                    .where(AnalysisModel.id == analysis_id)
                    .values(status="error", error_msg=str(exc)[:1000])
                )
                db.commit()
        except Exception:
            pass
        finally:
            engine.dispose()


@celery_app.task(
    bind=True,
    base=AnalysisTask,
    name="app.tasks.analysis.run_analysis",
    max_retries=2,
    default_retry_delay=5,
    queue="rag_tasks",
)
def run_analysis(self, analysis_id: int) -> dict:
    log = logger.bind(analysis_id=analysis_id, task_id=self.request.id)
    log.info("run_analysis started")

    engine = _sync_engine()
    headers = {"Authorization": f"Bearer {settings.AGENTSET_API_KEY}"}
    openai_client = OpenAI(api_key=settings.OPENAI_API_KEY)

    # --- Load analysis + session docs ---
    with Session(engine) as db:
        row = db.execute(
            text(
                "SELECT id, session_id, type FROM analyses WHERE id = :id"
            ),
            {"id": analysis_id},
        ).fetchone()
        if not row:
            log.error("analysis record not found")
            engine.dispose()
            return {"status": "error"}

        from app.models.analysis import Analysis as AnalysisModel

        db.execute(
            update(AnalysisModel)
            .where(AnalysisModel.id == analysis_id)
            .values(status="running")
        )
        db.commit()

        sess = db.execute(
            text("SELECT doc_ids FROM sessions WHERE id = :id"),
            {"id": str(row.session_id)},
        ).fetchone()
        doc_ids = list(sess.doc_ids) if sess and sess.doc_ids else []

        docs = db.execute(
            text(
                "SELECT id, name, role, agentset_namespace_id"
                " FROM documents"
                " WHERE id = ANY(:ids)"
                "   AND status = 'indexed'"
                "   AND agentset_namespace_id IS NOT NULL"
            ),
            {"ids": doc_ids},
        ).fetchall()

        templates = [d for d in docs if d.role == "template"]
        sources = [d for d in docs if d.role == "source"]

    log.info(
        "step_docs_loaded",
        templates=len(templates),
        sources=len(sources),
    )

    # --- Agentset retrieval helper (sync) ---
    def retrieve_chunks(
        namespace_id: str, query: str, top_k: int = 10
    ) -> list[str]:
        r = httpx.post(
            f"{BASE}/namespace/{namespace_id}/search",
            headers=headers,
            json={"query": query, "topK": top_k},
            timeout=30,
        )
        r.raise_for_status()
        return [item["text"] for item in r.json().get("data", [])]

    try:
        if row.type == "fit_analysis":
            # Gather JD context from all template docs
            template_fit_chunks: list[str] = []
            for t in templates:
                template_fit_chunks += retrieve_chunks(
                    t.agentset_namespace_id,
                    "requirements criteria standards patterns rules specifications",
                    top_k=10,
                )
            jd_context = "\n\n".join(template_fit_chunks)

            candidates = []
            for src in sources:
                resume_chunks = retrieve_chunks(
                    src.agentset_namespace_id,
                    "content details information specifications data",
                    top_k=10,
                )
                resume_context = "\n\n".join(resume_chunks)

                resp = openai_client.chat.completions.create(
                    model="gpt-4o-mini",
                    messages=[
                        {"role": "system", "content": FIT_SYSTEM},
                        {
                            "role": "user",
                            "content": (
                                f"TEMPLATE REQUIREMENTS:\n{jd_context}"
                                f"\n\nSOURCE DOCUMENT ({src.name}):\n{resume_context}"
                            ),
                        },
                    ],
                    temperature=0.1,
                    response_format={"type": "json_object"},
                )
                try:
                    parsed = json.loads(
                        resp.choices[0].message.content or "{}"
                    )
                except json.JSONDecodeError:
                    parsed = {
                        "verdict": "unfit",
                        "score": 0,
                        "reasoning": "Could not parse LLM response.",
                    }
                candidates.append(
                    {
                        "name": src.name,
                        "doc_id": src.id,
                        "verdict": parsed.get("verdict", "unfit"),
                        "score": int(parsed.get("score", 0)),
                        "reasoning": parsed.get("reasoning", ""),
                    }
                )
                log.info("step_candidate_evaluated", name=src.name)

            # Sort: fit first, then by score desc
            candidates.sort(
                key=lambda c: (
                    0 if c["verdict"] == "fit" else 1,
                    -c["score"],
                )
            )
            result = {"candidates": candidates}

        else:  # doc_generation
            template_chunks: list[str] = []
            for t in templates:
                template_chunks += retrieve_chunks(
                    t.agentset_namespace_id,
                    "structure format headings sections template outline",
                    top_k=12,
                )
            source_chunks: list[str] = []
            for s in sources:
                source_chunks += retrieve_chunks(
                    s.agentset_namespace_id,
                    "requirements information details content data",
                    top_k=10,
                )

            template_context = "\n\n".join(template_chunks)
            source_context = "\n\n".join(source_chunks)

            resp = openai_client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {"role": "system", "content": DOC_GEN_SYSTEM},
                    {
                        "role": "user",
                        "content": (
                            f"TEMPLATE STRUCTURE:\n{template_context}"
                            f"\n\nSOURCE CONTENT:\n{source_context}"
                        ),
                    },
                ],
                temperature=0.2,
                max_tokens=4000,
            )
            result = {"content": resp.choices[0].message.content or ""}
            log.info("step_document_generated")

        with Session(engine) as db:
            from app.models.analysis import Analysis as AnalysisModel

            db.execute(
                update(AnalysisModel)
                .where(AnalysisModel.id == analysis_id)
                .values(status="done", result=result)
            )
            db.commit()

        log.info("run_analysis completed", type=row.type)
        return {"status": "done"}

    except Exception as exc:
        log.warning(
            "run_analysis attempt failed — retrying",
            error=str(exc),
            retries=self.request.retries,
        )
        raise self.retry(exc=exc, countdown=5)

    finally:
        engine.dispose()
