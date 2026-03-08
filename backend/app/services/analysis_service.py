import uuid

import structlog
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.analysis import Analysis
from app.models.document import Document
from app.models.session import Session as SessionModel

logger = structlog.get_logger()

VALID_TYPES = {"fit_analysis", "doc_generation"}


async def create_analysis(
    db: AsyncSession,
    session_id: uuid.UUID,
    type_: str,
) -> Analysis:
    if type_ not in VALID_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid type. Must be one of: {sorted(VALID_TYPES)}",
        )

    sess = await db.get(SessionModel, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")

    docs_result = await db.execute(
        select(Document).where(Document.id.in_(sess.doc_ids))
    )
    docs = list(docs_result.scalars().all())

    all_templates = [d for d in docs if d.role == "template"]
    all_sources = [d for d in docs if d.role == "source"]
    templates = [d for d in all_templates if d.status == "indexed"]
    sources = [d for d in all_sources if d.status == "indexed"]

    if not all_templates:
        raise HTTPException(
            status_code=422,
            detail=(
                "This session has no template documents. "
                "Add at least 1 template document to the session."
            ),
        )
    if not templates:
        unready = [d.name for d in all_templates if d.status != "indexed"]
        raise HTTPException(
            status_code=422,
            detail=(
                f"Template documents are not indexed yet: {unready}. "
                "Wait for indexing to complete and try again."
            ),
        )
    if not all_sources:
        raise HTTPException(
            status_code=422,
            detail=(
                "This session has no source documents. "
                "Add at least 1 source document to the session."
            ),
        )
    if not sources:
        unready = [d.name for d in all_sources if d.status != "indexed"]
        raise HTTPException(
            status_code=422,
            detail=(
                f"Source documents are not indexed yet: {unready}. "
                "Wait for indexing to complete and try again."
            ),
        )

    analysis = Analysis(session_id=session_id, type=type_)
    db.add(analysis)
    await db.commit()
    await db.refresh(analysis)

    from app.tasks.analysis import run_analysis

    run_analysis.delay(analysis.id)
    logger.info(
        "analysis_created",
        analysis_id=analysis.id,
        type=type_,
        session_id=str(session_id),
    )
    return analysis


async def get_analysis(db: AsyncSession, analysis_id: int) -> Analysis:
    a = await db.get(Analysis, analysis_id)
    if not a:
        raise HTTPException(
            status_code=404, detail="Analysis not found"
        )
    return a


async def list_analyses(
    db: AsyncSession, session_id: uuid.UUID
) -> list[Analysis]:
    result = await db.execute(
        select(Analysis)
        .where(Analysis.session_id == session_id)
        .order_by(Analysis.created_at.desc())
    )
    return list(result.scalars().all())
