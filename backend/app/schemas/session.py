import uuid
from datetime import datetime

from pydantic import BaseModel

from app.schemas.message import MessageOut


class SessionCreate(BaseModel):
    name: str
    doc_ids: list[int]


class SessionOut(BaseModel):
    id: uuid.UUID
    name: str
    doc_ids: list[int]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SessionWithMessages(SessionOut):
    messages: list[MessageOut]
