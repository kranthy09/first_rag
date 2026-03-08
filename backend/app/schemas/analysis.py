import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel


class AnalysisCreate(BaseModel):
    type: str  # 'fit_analysis' | 'doc_generation'


class AnalysisOut(BaseModel):
    id: int
    session_id: uuid.UUID
    type: str
    status: str
    result: Any | None = None
    error_msg: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}
