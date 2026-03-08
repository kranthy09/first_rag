from datetime import datetime

from pydantic import BaseModel


class DocumentOut(BaseModel):
    id: int
    name: str
    mime_type: str
    size_bytes: int
    role: str
    agentset_namespace_id: str | None
    status: str
    created_at: datetime
    indexed_at: datetime | None

    model_config = {"from_attributes": True}


class DocumentStatusOut(BaseModel):
    status: str
