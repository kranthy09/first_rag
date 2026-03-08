from fastapi import APIRouter, Depends, Query, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.schemas.document import DocumentOut, DocumentStatusOut
from app.services import document_service

router = APIRouter()


# /check MUST be defined before /{doc_id} to avoid path conflict
@router.get("/check")
async def check_duplicate(
    name: str = Query(...),
    db: AsyncSession = Depends(get_db),
) -> dict:
    doc = await document_service.check_duplicate(db, name)
    if doc:
        return {"duplicate": True, "doc_id": doc.id}
    return {"duplicate": False}


@router.post("", response_model=DocumentOut, status_code=201)
async def upload_document(
    file: UploadFile,
    role: str = Query(
        default="source", pattern="^(source|template)$"
    ),
    db: AsyncSession = Depends(get_db),
) -> DocumentOut:
    data = await file.read()
    doc = await document_service.save_document(
        db=db,
        name=file.filename or "unknown",
        mime_type=file.content_type or "application/octet-stream",
        size_bytes=len(data),
        file_data=data,
        role=role,
    )
    return DocumentOut.model_validate(doc)


@router.get("", response_model=list[DocumentOut])
async def list_documents(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> list[DocumentOut]:
    response.headers["Cache-Control"] = "private, max-age=10"
    docs = await document_service.list_documents(db)
    return [DocumentOut.model_validate(d) for d in docs]


@router.get("/{doc_id}", response_model=DocumentOut)
async def get_document(
    doc_id: int, db: AsyncSession = Depends(get_db)
) -> DocumentOut:
    doc = await document_service.get_document(db, doc_id)
    return DocumentOut.model_validate(doc)


@router.get("/{doc_id}/status", response_model=DocumentStatusOut)
async def get_document_status(
    doc_id: int, db: AsyncSession = Depends(get_db)
) -> DocumentStatusOut:
    status = await document_service.get_status(db, doc_id)
    return DocumentStatusOut(status=status)


@router.delete("/{doc_id}", status_code=204)
async def delete_document(
    doc_id: int, db: AsyncSession = Depends(get_db)
) -> None:
    await document_service.delete_document(db, doc_id)
