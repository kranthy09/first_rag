import uuid

import structlog
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.message import Message
from app.models.session import Session

logger = structlog.get_logger()


async def create_session(db: AsyncSession, name: str, doc_ids: list[int]) -> Session:
    session = Session(name=name, doc_ids=doc_ids)
    db.add(session)
    await db.commit()
    await db.refresh(session)
    logger.info("session_created", session_id=str(session.id), name=name)
    return session


async def list_sessions(db: AsyncSession) -> list[Session]:
    result = await db.execute(select(Session).order_by(Session.created_at.desc()))
    return list(result.scalars().all())


async def get_session(db: AsyncSession, session_id: uuid.UUID) -> Session:
    result = await db.execute(select(Session).where(Session.id == session_id))
    session = result.scalar_one_or_none()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


async def get_session_with_messages(
    db: AsyncSession, session_id: uuid.UUID
) -> tuple[Session, list[Message]]:
    session = await get_session(db, session_id)
    result = await db.execute(
        select(Message)
        .where(Message.session_id == session_id)
        .order_by(Message.created_at.asc())
    )
    messages = list(result.scalars().all())
    return session, messages


async def delete_session(db: AsyncSession, session_id: uuid.UUID) -> None:
    session = await get_session(db, session_id)
    await db.delete(session)
    await db.commit()
    logger.info("session_deleted", session_id=str(session_id))
