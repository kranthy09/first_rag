import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.schemas.analysis import AnalysisCreate, AnalysisOut
from app.services import analysis_service

router = APIRouter()


@router.post(
    "/sessions/{session_id}/analyses",
    response_model=AnalysisOut,
    status_code=201,
    tags=["analyses"],
)
async def create_analysis(
    session_id: uuid.UUID,
    body: AnalysisCreate,
    db: AsyncSession = Depends(get_db),
) -> AnalysisOut:
    a = await analysis_service.create_analysis(db, session_id, body.type)
    return AnalysisOut.model_validate(a)


@router.get(
    "/sessions/{session_id}/analyses",
    response_model=list[AnalysisOut],
    tags=["analyses"],
)
async def list_analyses(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> list[AnalysisOut]:
    items = await analysis_service.list_analyses(db, session_id)
    return [AnalysisOut.model_validate(a) for a in items]


@router.get(
    "/analyses/{analysis_id}",
    response_model=AnalysisOut,
    tags=["analyses"],
)
async def get_analysis(
    analysis_id: int,
    db: AsyncSession = Depends(get_db),
) -> AnalysisOut:
    a = await analysis_service.get_analysis(db, analysis_id)
    return AnalysisOut.model_validate(a)
