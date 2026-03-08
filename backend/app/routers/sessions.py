import uuid

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.schemas.message import MessageOut
from app.schemas.session import SessionCreate, SessionOut, SessionWithMessages
from app.services import session_service

router = APIRouter()


@router.post("", response_model=SessionOut, status_code=201)
async def create_session(
    body: SessionCreate,
    db: AsyncSession = Depends(get_db),
) -> SessionOut:
    session = await session_service.create_session(db, body.name, body.doc_ids)
    return SessionOut.model_validate(session)


@router.get("", response_model=list[SessionOut])
async def list_sessions(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> list[SessionOut]:
    response.headers["Cache-Control"] = "private, max-age=10"
    sessions = await session_service.list_sessions(db)
    return [SessionOut.model_validate(s) for s in sessions]


@router.get("/{session_id}", response_model=SessionWithMessages)
async def get_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> SessionWithMessages:
    session, messages = await session_service.get_session_with_messages(db, session_id)
    return SessionWithMessages(
        **SessionOut.model_validate(session).model_dump(),
        messages=[MessageOut.model_validate(m) for m in messages],
    )


@router.delete("/{session_id}", status_code=204)
async def delete_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> None:
    await session_service.delete_session(db, session_id)
