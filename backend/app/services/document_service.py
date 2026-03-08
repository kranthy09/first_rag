import structlog
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.agentset import agentset_client
from app.models.document import Document

logger = structlog.get_logger()


async def check_duplicate(
    db: AsyncSession, name: str
) -> Document | None:
    result = await db.execute(
        select(Document).where(Document.name == name)
    )
    return result.scalar_one_or_none()


async def save_document(
    db: AsyncSession,
    name: str,
    mime_type: str,
    size_bytes: int,
    file_data: bytes,
    role: str = "source",
) -> Document:
    doc = Document(
        name=name,
        mime_type=mime_type,
        size_bytes=size_bytes,
        file_data=file_data,
        role=role,
        status="pending",
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)

    from app.tasks.ingest import ingest_document
    ingest_document.delay(doc.id)

    logger.info("document_saved", doc_id=doc.id, name=name)
    return doc


async def list_documents(db: AsyncSession) -> list[Document]:
    result = await db.execute(select(Document).order_by(Document.created_at.desc()))
    return list(result.scalars().all())


async def get_document(db: AsyncSession, doc_id: int) -> Document:
    result = await db.execute(select(Document).where(Document.id == doc_id))
    doc = result.scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


async def get_status(db: AsyncSession, doc_id: int) -> str:
    doc = await get_document(db, doc_id)
    return doc.status


async def delete_document(db: AsyncSession, doc_id: int) -> None:
    doc = await get_document(db, doc_id)

    if doc.agentset_namespace_id:
        try:
            await agentset_client.delete_namespace(doc.agentset_namespace_id)
        except Exception as exc:
            logger.warning(
                "agentset_namespace_delete_failed",
                doc_id=doc_id,
                namespace_id=doc.agentset_namespace_id,
                error=str(exc),
            )

    await db.delete(doc)
    await db.commit()
    logger.info("document_deleted", doc_id=doc_id)
