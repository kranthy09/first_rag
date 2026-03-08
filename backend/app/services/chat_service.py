import re
import uuid

import structlog
from fastapi import HTTPException
from openai import AsyncOpenAI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.agentset import Chunk, agentset_client
from app.config import settings
from app.models.document import Document
from app.models.message import Message
from app.models.session import Session as SessionModel
from app.schemas.message import CitationOut

logger = structlog.get_logger()

SYSTEM_PROMPT = (
    "You are a knowledgeable document assistant.\n"
    "When the provided context contains the answer, use it and cite the source chunk "
    "index (e.g. [1], [2]).\n"
    "When the context does not fully cover the question but the question is related to "
    "the document's subject matter, answer from your general knowledge about that topic "
    "— clearly note that your answer is based on general knowledge, not the document.\n"
    "Only say you don't know if the question is completely unrelated to the documents "
    "or their subject domain."
)


def _build_context_block(chunks: list[tuple[Chunk, str]]) -> str:
    lines = []
    for idx, (chunk, doc_name) in enumerate(chunks, start=1):
        page = chunk.metadata.get("page", "")
        page_str = f", page {page}" if page else ""
        lines.append(f"[{idx}] {chunk.text}  (source: {doc_name}{page_str})")
    return "\n".join(lines)


def _build_history_block(messages: list[Message]) -> str:
    lines = []
    for msg in messages[-10:]:
        lines.append(f"{msg.role}: {msg.content}")
    return "\n".join(lines)


def _extract_citations(
    content: str, chunks: list[tuple[Chunk, str]]
) -> list[CitationOut]:
    indices = sorted({int(m) for m in re.findall(r"\[(\d+)\]", content)})
    citations = []
    for idx in indices:
        pos = idx - 1
        if 0 <= pos < len(chunks):
            chunk, doc_name = chunks[pos]
            page = chunk.metadata.get("page")
            citations.append(
                CitationOut(
                    index=idx,
                    text=chunk.text,
                    doc_name=doc_name,
                    page=str(page) if page else None,
                )
            )
    return citations


async def ask(db: AsyncSession, session_id: uuid.UUID, question: str) -> Message:
    # Load session
    result = await db.execute(select(SessionModel).where(SessionModel.id == session_id))
    session = result.scalar_one_or_none()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")

    # Load documents (only indexed ones have namespace ids)
    doc_result = await db.execute(
        select(Document).where(Document.id.in_(session.doc_ids))
    )
    docs = {d.id: d for d in doc_result.scalars().all()}

    indexed_docs = [d for d in docs.values() if d.agentset_namespace_id and d.status == "indexed"]
    if not indexed_docs:
        raise HTTPException(
            status_code=422,
            detail="No indexed documents in this session. Wait for ingestion to complete.",
        )

    # Load conversation history
    history_result = await db.execute(
        select(Message)
        .where(Message.session_id == session_id)
        .order_by(Message.created_at.asc())
    )
    history = list(history_result.scalars().all())

    # Retrieve chunks from each indexed doc
    all_chunks: list[tuple[Chunk, str]] = []
    for doc in indexed_docs:
        try:
            chunks = await agentset_client.retrieve(doc.agentset_namespace_id, question, top_k=5)
            for chunk in chunks:
                all_chunks.append((chunk, doc.name))
        except Exception as exc:
            logger.warning("retrieve_failed", doc_id=doc.id, error=str(exc))

    # Build prompt messages
    context_block = _build_context_block(all_chunks)
    history_block = _build_history_block(history)

    user_content_parts = []
    if context_block:
        user_content_parts.append(f"CONTEXT:\n{context_block}")
    if history_block:
        user_content_parts.append(f"CONVERSATION HISTORY:\n{history_block}")
    user_content_parts.append(f"QUESTION:\n{question}")

    openai_messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": "\n\n".join(user_content_parts)},
    ]

    # Call LLM
    client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=openai_messages,
        temperature=0.2,
    )
    answer = response.choices[0].message.content or ""

    # Parse citations
    citations = _extract_citations(answer, all_chunks)
    citations_data = [c.model_dump() for c in citations] if citations else None

    # Persist user message
    user_msg = Message(
        session_id=session_id,
        role="user",
        content=question,
        citations=None,
    )
    db.add(user_msg)

    # Persist assistant message
    assistant_msg = Message(
        session_id=session_id,
        role="assistant",
        content=answer,
        citations=citations_data,
    )
    db.add(assistant_msg)
    await db.commit()
    await db.refresh(assistant_msg)

    logger.info("ask_completed", session_id=str(session_id), citations_count=len(citations))
    return assistant_msg
