import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.schemas.message import AskRequest, AskResponse, CitationOut, MessageOut
from app.services import chat_service

router = APIRouter()


@router.post("/{session_id}/messages", response_model=AskResponse)
async def send_message(
    session_id: uuid.UUID,
    body: AskRequest,
    db: AsyncSession = Depends(get_db),
) -> AskResponse:
    message = await chat_service.ask(db, session_id, body.question)
    citations = (
        [CitationOut(**c) for c in message.citations] if message.citations else None
    )
    return AskResponse(
        message=MessageOut(
            id=message.id,
            session_id=message.session_id,
            role=message.role,
            content=message.content,
            citations=citations,
            created_at=message.created_at,
        )
    )
