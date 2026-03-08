import uuid
from datetime import datetime

from pydantic import BaseModel


class CitationOut(BaseModel):
    index: int
    text: str
    doc_name: str
    page: str | None = None


class MessageOut(BaseModel):
    id: int
    session_id: uuid.UUID
    role: str
    content: str
    citations: list[CitationOut] | None
    created_at: datetime

    model_config = {"from_attributes": True}


class AskRequest(BaseModel):
    question: str


class AskResponse(BaseModel):
    message: MessageOut
