from fastapi import APIRouter, Depends, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.schemas.document import DocumentOut, DocumentStatusOut
from app.services import document_service

router = APIRouter()


@router.post("", response_model=DocumentOut, status_code=201)
async def upload_document(
    file: UploadFile,
    db: AsyncSession = Depends(get_db),
) -> DocumentOut:
    data = await file.read()
    doc = await document_service.save_document(
        db=db,
        name=file.filename or "unknown",
        mime_type=file.content_type or "application/octet-stream",
        size_bytes=len(data),
        file_data=data,
    )
    return DocumentOut.model_validate(doc)


@router.get("", response_model=list[DocumentOut])
async def list_documents(db: AsyncSession = Depends(get_db)) -> list[DocumentOut]:
    docs = await document_service.list_documents(db)
    return [DocumentOut.model_validate(d) for d in docs]


@router.get("/{doc_id}", response_model=DocumentOut)
async def get_document(doc_id: int, db: AsyncSession = Depends(get_db)) -> DocumentOut:
    doc = await document_service.get_document(db, doc_id)
    return DocumentOut.model_validate(doc)


@router.get("/{doc_id}/status", response_model=DocumentStatusOut)
async def get_document_status(
    doc_id: int, db: AsyncSession = Depends(get_db)
) -> DocumentStatusOut:
    status = await document_service.get_status(db, doc_id)
    return DocumentStatusOut(status=status)


@router.delete("/{doc_id}", status_code=204)
async def delete_document(doc_id: int, db: AsyncSession = Depends(get_db)) -> None:
    await document_service.delete_document(db, doc_id)
