# REQUEST.md — v2 Implementation Record

> Implementation notes for Phases 5–7. Documents what was built, divergences from original spec, and critical fixes discovered during implementation.

---

## PHASE 5 — Upload UX + Document Roles ✓ COMPLETE

### 5.1 Backend

**`backend/app/models/document.py`**: Added `role` column:
```python
role: Mapped[str] = mapped_column(String(16), nullable=False, default="source")
```

**`backend/app/routers/documents.py`**:
- `GET /documents/check` defined BEFORE `/{doc_id}` (path conflict prevention)
- `POST /documents` accepts `?role=source|template` query param
- `Cache-Control: private, max-age=10` added on `GET /documents` list

**`backend/app/tasks/ingest.py`** — Critical fixes:
- `_normalize_mime(file_name, browser_mime)`: derives MIME from file extension (not browser value) — fixes 422 from Agentset
- `_raise_for_status(resp, step)`: logs Agentset error body before raising
- `status=processing` update moved inside proper `with Session` block (was placed outside — caused reference error)

### 5.2 Frontend

- `DocumentUploadCard`: role toggle (Template/Source), duplicate check on file select, inline warning, upload spinner
- `DocumentTable`: role badge column, animated "Indexing…" for pending/processing
- `DocumentSelector`: role-grouped sections (Templates / Sources), group checkboxes, indeterminate state, real-time readiness hints

---

## PHASE 6 — Analysis Workflows ✓ COMPLETE

### 6.1 Backend — Critical Fixes Discovered During Implementation

**Celery task registration (was causing "Received unregistered task"):**
```python
# celery_app.py — app.tasks.analysis was missing from include list:
include=["app.tasks.ingest", "app.tasks.analysis"]
```

**JSONB update syntax error (psycopg2 + SQLAlchemy text() incompatibility):**
```python
# WRONG — "syntax error at ':'" from SQLAlchemy bind-param parser:
db.execute(text("UPDATE analyses SET result=:r::jsonb WHERE id=:id"), ...)

# CORRECT — ORM handles JSONB serialization from Python dict automatically:
db.execute(update(AnalysisModel).where(...).values(status="done", result=result_dict))
```

**Pydantic UUID type (was causing ValidationError):**
```python
# WRONG — Pydantic v2 rejects UUID object with "Input should be a valid string":
session_id: str

# CORRECT:
import uuid
session_id: uuid.UUID
```

**analysis_service.create_analysis — 4 precise error cases:**
```python
all_templates = [d for d in docs if d.role == "template"]
all_sources   = [d for d in docs if d.role == "source"]
templates     = [d for d in all_templates if d.status == "indexed"]
sources       = [d for d in all_sources if d.status == "indexed"]
if not all_templates: raise HTTPException(422, "This session has no template documents...")
if not templates:     raise HTTPException(422, f"Template documents not indexed yet: {[d.name...]}")
if not all_sources:   raise HTTPException(422, "This session has no source documents...")
if not sources:       raise HTTPException(422, f"Source documents not indexed yet: {[d.name...]}")
```

### 6.2 Frontend

- `RunAnalysisModal`: type selector + confirm
- `FitAnalysisResult`: verdict table with generic "Document" column label
- `DocGenerationResult`: professional page-chrome preview, custom markdown components
- `AnalysisTimelineCard`: inline card in chat timeline — status dot (animated while running), summary, "View Full →"
- `useAnalysis` hook: simplified — POST create, return immediately (pending), page handles polling via `listAnalyses`
- `chat/[id]/page.tsx`: fetches `listAnalyses` on load, merges with messages by `created_at`, polls every 4s while any analysis is pending/running

---

## PHASE 7 — Performance & Polish ✓ COMPLETE

### Infrastructure Changes
```yaml
# docker-compose.yml:
api:    command: uvicorn app.main:app --host 0.0.0.0 --port 8000  # removed --reload
        memory: 1g  # raised from 512m
worker: memory: 1g  # raised from 512m
web:    memory: 1g  # raised from 512m
```

```dockerfile
# frontend/Dockerfile:
RUN npm run build           # pre-compile all Next.js routes at build time
CMD ["npm", "run", "start"] # serve pre-compiled output (was: npm run dev)
```

### SWR Caching (package.json: swr@^2.2.5)
```typescript
// documents/page.tsx — polls only while needed
useSWR("documents", listDocuments, {
  refreshInterval: (data) =>
    data?.some(d => d.status === "pending" || d.status === "processing") ? 5000 : 0,
  dedupingInterval: 2000,
})

// chat/page.tsx — deduplicated parallel fetches
useSWR("sessions", listSessions, { dedupingInterval: 5000 })
useSWR("documents", listDocuments, { dedupingInterval: 10000 })
```

### HTTP Cache Headers
```python
# documents.py + sessions.py GET list routes:
response.headers["Cache-Control"] = "private, max-age=10"
```

### Generic Analysis Prompts
```python
# Removed recruitment-specific language; now generic for any doc domain:
FIT_SYSTEM = (
    "You are a document analyst. Given template documents (defining requirements, "
    "criteria, standards, or reference patterns) and a source document, evaluate "
    "how well the source document satisfies the template requirements. "
    'Return JSON only: {"verdict":"fit"|"unfit","score":0-100,"reasoning":"<2-3 sentences>"}'
)
# Template query: "requirements criteria standards patterns rules specifications"
# Source query:   "content details information specifications data"
# User prompt:    "TEMPLATE REQUIREMENTS:" / "SOURCE DOCUMENT ({src.name}):"
```

---

## Constraints Reminder (for future phases)

- Celery tasks: sync psycopg2 + NullPool + no asyncio — always
- Import `Session as SessionModel` everywhere
- `/documents/check` route MUST be defined before `/{doc_id}` in router
- Analysis JSONB updates: ORM `update().values()` only — never `text()` with `::jsonb`
- Pydantic UUID fields: declare as `uuid.UUID`, not `str`
- Both task modules in `celery_app.py` include list — required or tasks are silently discarded
- Frontend Dockerfile: `RUN npm run build` + `CMD ["npm", "run", "start"]` — not dev server
- MIME type: derive from file extension (`_normalize_mime`), not browser-supplied value
