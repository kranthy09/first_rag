# REQUEST.md — v2 Implementation Prompt

## Context
Continuing from v1 (Phases 1–4 complete). Tech stack unchanged. Implement Phase 5 and Phase 6 as described below. Follow all constraints from CONTEXT.md.

---

## PHASE 5 — Upload UX + Document Roles

### 5.1 Backend changes

**File: `backend/app/models/document.py`**
Add `role` column after `file_data`:
```python
role: Mapped[str] = mapped_column(String(16), nullable=False, default="source")
```

**File: `backend/app/schemas/document.py`**
Add `role: str` to `DocumentOut`.

**File: `backend/app/routers/documents.py`**
```python
# Modify upload_document:
@router.post("", response_model=DocumentOut, status_code=201)
async def upload_document(
    file: UploadFile,
    role: str = Query(default="source", pattern="^(source|template)$"),
    db: AsyncSession = Depends(get_db),
) -> DocumentOut:
    data = await file.read()
    doc = await document_service.save_document(
        db=db, name=file.filename or "unknown",
        mime_type=file.content_type or "application/octet-stream",
        size_bytes=len(data), file_data=data, role=role,
    )
    return DocumentOut.model_validate(doc)

# NEW endpoint:
@router.get("/check")
async def check_duplicate(name: str = Query(...), db: AsyncSession = Depends(get_db)):
    doc = await document_service.check_duplicate(db, name)
    if doc:
        return JSONResponse(status_code=409, content={"duplicate": True, "doc_id": doc.id})
    return {"duplicate": False}
```

**IMPORTANT**: Register `/check` route BEFORE `/{doc_id}` in the router, otherwise FastAPI matches `check` as a doc_id.

**File: `backend/app/services/document_service.py`**
```python
async def check_duplicate(db: AsyncSession, name: str) -> Document | None:
    result = await db.execute(select(Document).where(Document.name == name))
    return result.scalar_one_or_none()

# Modify save_document signature to accept role:
async def save_document(..., role: str = "source") -> Document:
    doc = Document(..., role=role)
```

**Alembic migration** — create file `backend/alembic/versions/<hash>_add_document_role.py`:
```python
def upgrade():
    op.add_column("documents", sa.Column("role", sa.String(16), nullable=False, server_default="source"))

def downgrade():
    op.drop_column("documents", "role")
```

---

### 5.2 Frontend changes

**File: `frontend/src/lib/api.ts`**
```typescript
// Add role param to uploadDocument:
export async function uploadDocument(file: File, role: string = "source"): Promise<Document> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/documents?role=${role}`, { method: "POST", body: form });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// NEW:
export async function checkDuplicate(name: string): Promise<{ duplicate: boolean; doc_id?: number }> {
  const res = await fetch(`${API_BASE}/documents/check?name=${encodeURIComponent(name)}`);
  return res.json();
}
```

**File: `frontend/src/components/documents/DocumentUploadCard.tsx`**

Full rewrite. Key changes:
- `role` state: `"source" | "template"`, default `"source"`
- On file select/drop: immediately call `checkDuplicate(file.name)` → set `duplicateWarning: string | null`
- Show inline warning below drop zone when `duplicateWarning` is set
- Pass `role` to `uploadDocument(file, role)`
- Spinner is already on Button via `loading={uploading}` — keep
- Add role toggle UI (two buttons: Template / Source)

```tsx
// Role toggle example:
<div className="flex gap-2 mb-3">
  {(["source", "template"] as const).map((r) => (
    <button
      key={r}
      onClick={() => setRole(r)}
      className={`px-3 py-1 text-xs font-mono rounded border ${
        role === r ? "bg-gray-900 text-white border-gray-900" : "border-gray-300 text-gray-600"
      }`}
    >
      {r === "source" ? "Source" : "Template"}
    </button>
  ))}
</div>

{duplicateWarning && (
  <p className="text-xs font-mono text-amber-600 mt-2">
    A file named &quot;{duplicateWarning}&quot; is already uploaded.
  </p>
)}
```

**File: `frontend/src/components/documents/DocumentTable.tsx`**
- Add `role` column: badge — grey pill "template" or blue pill "source"
- Status column: when `status === "pending" || status === "processing"`, show `<span className="animate-pulse text-xs font-mono text-amber-500">Indexing…</span>` instead of current static text

**File: `frontend/src/types/index.ts`**
Add `role: string` to `Document` type.

---

## PHASE 6 — Analysis Workflows

### 6.1 Backend

**File: `backend/app/models/analysis.py`** — NEW
```python
from datetime import datetime
from sqlalchemy import DateTime, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base
import uuid as uuid_lib

class Analysis(Base):
    __tablename__ = "analyses"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    session_id: Mapped[uuid_lib.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    result: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    error_msg: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
```

**File: `backend/app/schemas/analysis.py`** — NEW
```python
from pydantic import BaseModel
from datetime import datetime
from typing import Any

class AnalysisOut(BaseModel):
    id: int
    session_id: str
    type: str
    status: str
    result: Any | None = None
    error_msg: str | None = None
    created_at: datetime
    model_config = {"from_attributes": True}

class AnalysisCreate(BaseModel):
    type: str  # 'fit_analysis' | 'doc_generation'
```

**File: `backend/app/services/analysis_service.py`** — NEW
```python
import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from fastapi import HTTPException
from app.models.analysis import Analysis
from app.models.session import Session as SessionModel
from app.models.document import Document

VALID_TYPES = {"fit_analysis", "doc_generation"}

async def create_analysis(db: AsyncSession, session_id: uuid.UUID, type_: str) -> Analysis:
    if type_ not in VALID_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid type. Must be one of {VALID_TYPES}")

    # Validate session exists
    sess = await db.get(SessionModel, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")

    # Validate docs: need at least 1 template + 1 source, all indexed
    docs_result = await db.execute(select(Document).where(Document.id.in_(sess.doc_ids)))
    docs = list(docs_result.scalars().all())
    templates = [d for d in docs if d.role == "template" and d.status == "indexed"]
    sources = [d for d in docs if d.role == "source" and d.status == "indexed"]
    if not templates:
        raise HTTPException(status_code=422, detail="Need at least 1 indexed template document")
    if not sources:
        raise HTTPException(status_code=422, detail="Need at least 1 indexed source document")

    analysis = Analysis(session_id=session_id, type=type_)
    db.add(analysis)
    await db.commit()
    await db.refresh(analysis)

    from app.tasks.analysis import run_analysis
    run_analysis.delay(analysis.id)
    return analysis

async def get_analysis(db: AsyncSession, analysis_id: int) -> Analysis:
    a = await db.get(Analysis, analysis_id)
    if not a:
        raise HTTPException(status_code=404, detail="Analysis not found")
    return a

async def list_analyses(db: AsyncSession, session_id: uuid.UUID) -> list[Analysis]:
    result = await db.execute(
        select(Analysis).where(Analysis.session_id == session_id).order_by(Analysis.created_at.desc())
    )
    return list(result.scalars().all())
```

**File: `backend/app/routers/analyses.py`** — NEW
```python
import uuid
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.db import get_db
from app.schemas.analysis import AnalysisOut, AnalysisCreate
from app.services import analysis_service

router = APIRouter()

@router.post("/sessions/{session_id}/analyses", response_model=AnalysisOut, status_code=201)
async def create_analysis(session_id: uuid.UUID, body: AnalysisCreate, db: AsyncSession = Depends(get_db)):
    return AnalysisOut.model_validate(await analysis_service.create_analysis(db, session_id, body.type))

@router.get("/sessions/{session_id}/analyses", response_model=list[AnalysisOut])
async def list_analyses(session_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    return [AnalysisOut.model_validate(a) for a in await analysis_service.list_analyses(db, session_id)]

@router.get("/analyses/{analysis_id}", response_model=AnalysisOut)
async def get_analysis(analysis_id: int, db: AsyncSession = Depends(get_db)):
    return AnalysisOut.model_validate(await analysis_service.get_analysis(db, analysis_id))
```

Register both prefix-less routes in `main.py`:
```python
app.include_router(analyses.router, tags=["analyses"])
```

**File: `backend/app/tasks/analysis.py`** — NEW (sync, psycopg2)
```python
import json
import structlog
from celery import Task
from openai import OpenAI
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.celery_app import celery_app
from app.config import settings
from app.clients.agentset import AgentsetClient  # sync version or use httpx.Client

logger = structlog.get_logger()

FIT_SYSTEM = (
    "You are a recruitment analyst. Given a job description and a candidate resume, "
    "evaluate fit strictly against the JD requirements. "
    'Return JSON only: {"verdict":"fit"|"unfit","score":0-100,"reasoning":"<2-3 sentences>"}'
)

DOC_GEN_SYSTEM = (
    "You are a technical writer. Given template documents (showing structure and format) "
    "and source documents (raw content), produce a complete document that follows the "
    "template structure exactly, populated with content from the source documents. "
    "Return the full document as markdown."
)

def _sync_engine():
    url = settings.DATABASE_URL.replace("postgresql+asyncpg://", "postgresql+psycopg2://")
    return create_engine(url, poolclass=NullPool)

class AnalysisTask(Task):
    def on_failure(self, exc, task_id, args, kwargs, einfo):
        analysis_id = args[0] if args else kwargs.get("analysis_id")
        engine = _sync_engine()
        with Session(engine) as s:
            s.execute(
                text("UPDATE analyses SET status='error', error_msg=:msg WHERE id=:id"),
                {"msg": str(exc), "id": analysis_id},
            )
            s.commit()
        logger.error("analysis_failed", analysis_id=analysis_id, error=str(exc))

@celery_app.task(bind=True, base=AnalysisTask, max_retries=2, default_retry_delay=5)
def run_analysis(self, analysis_id: int):
    from sqlalchemy.pool import NullPool
    engine = _sync_engine()
    client = OpenAI(api_key=settings.OPENAI_API_KEY)
    # Use httpx.Client for Agentset sync calls

    with Session(engine) as db:
        row = db.execute(
            text("SELECT id, session_id, type FROM analyses WHERE id=:id"), {"id": analysis_id}
        ).fetchone()
        if not row:
            return
        db.execute(text("UPDATE analyses SET status='running' WHERE id=:id"), {"id": analysis_id})
        db.commit()

        # Load session doc_ids
        sess = db.execute(
            text("SELECT doc_ids FROM sessions WHERE id=:id"), {"id": str(row.session_id)}
        ).fetchone()
        doc_ids = sess.doc_ids if sess else []

        # Load docs with role and agentset_namespace_id
        docs = db.execute(
            text("SELECT id, name, role, agentset_namespace_id FROM documents "
                 "WHERE id = ANY(:ids) AND status='indexed' AND agentset_namespace_id IS NOT NULL"),
            {"ids": doc_ids},
        ).fetchall()

        templates = [d for d in docs if d.role == "template"]
        sources = [d for d in docs if d.role == "source"]

    # --- Agentset retrieval (use httpx.Client sync) ---
    import httpx
    headers = {"Authorization": f"Bearer {settings.AGENTSET_API_KEY}"}

    def retrieve_chunks(namespace_id: str, query: str, top_k: int = 8) -> list[str]:
        r = httpx.post(
            "https://api.agentset.ai/v1/search",
            headers=headers,
            json={"namespaceId": namespace_id, "query": query, "topK": top_k},
            timeout=30,
        )
        r.raise_for_status()
        return [c["text"] for c in r.json().get("results", [])]

    try:
        if row.type == "fit_analysis":
            # Get JD text from templates
            jd_chunks = []
            for t in templates:
                jd_chunks += retrieve_chunks(t.agentset_namespace_id, "job requirements skills responsibilities", top_k=10)
            jd_context = "\n".join(jd_chunks)

            candidates = []
            for src in sources:
                resume_chunks = retrieve_chunks(src.agentset_namespace_id, "candidate skills experience education", top_k=10)
                resume_context = "\n".join(resume_chunks)

                resp = client.chat.completions.create(
                    model="gpt-4o-mini",
                    messages=[
                        {"role": "system", "content": FIT_SYSTEM},
                        {"role": "user", "content": f"JOB DESCRIPTION:\n{jd_context}\n\nRESUME:\n{resume_context}"},
                    ],
                    temperature=0.1,
                    response_format={"type": "json_object"},
                )
                parsed = json.loads(resp.choices[0].message.content)
                candidates.append({"name": src.name, "doc_id": src.id, **parsed})

            result = {"candidates": sorted(candidates, key=lambda c: (-int(c.get("verdict") == "fit"), -c.get("score", 0)))}

        else:  # doc_generation
            template_chunks = []
            for t in templates:
                template_chunks += retrieve_chunks(t.agentset_namespace_id, "structure format headings sections template", top_k=12)
            source_chunks = []
            for s in sources:
                source_chunks += retrieve_chunks(s.agentset_namespace_id, "requirements information details content", top_k=10)

            template_context = "\n".join(template_chunks)
            source_context = "\n".join(source_chunks)

            resp = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {"role": "system", "content": DOC_GEN_SYSTEM},
                    {"role": "user", "content": f"TEMPLATE:\n{template_context}\n\nSOURCE CONTENT:\n{source_context}"},
                ],
                temperature=0.2,
                max_tokens=4000,
            )
            result = {"content": resp.choices[0].message.content}

        with Session(engine) as db:
            db.execute(
                text("UPDATE analyses SET status='done', result=:r::jsonb WHERE id=:id"),
                {"r": json.dumps(result), "id": analysis_id},
            )
            db.commit()
        logger.info("analysis_done", analysis_id=analysis_id, type=row.type)

    except Exception as exc:
        logger.warning("analysis_attempt_failed", analysis_id=analysis_id, error=str(exc))
        raise self.retry(exc=exc)
```

**Alembic migration** — `create_analyses_table`:
```python
def upgrade():
    op.create_table(
        "analyses",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), nullable=False, index=True),
        sa.Column("type", sa.String(32), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="pending"),
        sa.Column("result", postgresql.JSONB, nullable=True),
        sa.Column("error_msg", sa.Text, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
```

---

### 6.2 Frontend

**File: `frontend/src/lib/api.ts`** — add:
```typescript
export async function createAnalysis(sessionId: string, type: string): Promise<Analysis> {
  const res = await fetch(`${API_BASE}/sessions/${sessionId}/analyses`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
export async function getAnalysis(id: number): Promise<Analysis> {
  const res = await fetch(`${API_BASE}/analyses/${id}`);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
export async function listAnalyses(sessionId: string): Promise<Analysis[]> {
  const res = await fetch(`${API_BASE}/sessions/${sessionId}/analyses`);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
```

**File: `frontend/src/types/index.ts`** — add:
```typescript
export interface Analysis {
  id: number;
  session_id: string;
  type: string;
  status: string;
  result: FitAnalysisResult | DocGenerationResult | null;
  error_msg: string | null;
  created_at: string;
}
export interface FitAnalysisResult {
  candidates: { name: string; doc_id: number; verdict: "fit" | "unfit"; score: number; reasoning: string }[];
}
export interface DocGenerationResult {
  content: string;
}
```

**File: `frontend/src/hooks/useAnalysis.ts`** — NEW
```typescript
export function useAnalysis(initialId?: number) {
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(false);
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  async function run(sessionId: string, type: string) {
    setLoading(true);
    const a = await createAnalysis(sessionId, type);
    setAnalysis(a);
    pollRef.current = setInterval(async () => {
      const updated = await getAnalysis(a.id);
      setAnalysis(updated);
      if (updated.status === "done" || updated.status === "error") {
        clearInterval(pollRef.current!);
        setLoading(false);
      }
    }, 4000);
  }

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);
  return { analysis, loading, run };
}
```

**File: `frontend/src/app/sessions/[id]/analysis/[aid]/page.tsx`** — NEW
- Server or client component that fetches analysis by `aid`
- If `type === "fit_analysis"`: renders `<FitAnalysisResult result={analysis.result} />`
- If `type === "doc_generation"`: renders `<DocGenerationResult result={analysis.result} />`

**File: `frontend/src/components/analysis/FitAnalysisResult.tsx`** — NEW
```tsx
// Table: Name | Verdict chip | Score bar | Reasoning
// Fit = green chip, Unfit = red chip
// Sort: fit first, then by score desc (already sorted by backend)
```

**File: `frontend/src/components/analysis/DocGenerationResult.tsx`** — NEW
```tsx
// ReactMarkdown with remark-gfm, remark-math, rehype-raw, rehype-katex
// "Copy" button: navigator.clipboard.writeText(result.content)
// "Download" button: create Blob, trigger <a> download with .md extension
```

**Session page (`/sessions/[id]/page.tsx`)** — add:
- "Run Analysis" button in header
- `RunAnalysisModal`: two cards (Fit Analysis | Document Generation), each with description + confirm button
- On confirm: calls `useAnalysis().run(sessionId, type)` → redirects to `/sessions/[id]/analysis/[aid]`

---

## Constraints Reminder
- Celery task uses sync psycopg2 engine, NullPool, no asyncio
- Import `Session as SessionModel` always (never plain `Session`)
- `/documents/check` route must be defined BEFORE `/{doc_id}` route
- Analysis result JSON must be valid before writing — wrap LLM parse in try/except
- `response_format={"type": "json_object"}` only for fit_analysis (not doc_generation)
