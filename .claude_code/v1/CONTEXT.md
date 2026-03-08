# CONTEXT.md — Architecture & Technical Context

> Single source of truth. Reflects actual built state after Phases 1–4 (v1) + Phases 5–7 (v2).
> Read this before writing any code.

---

## 1. Folder Structure

### Backend (`./backend`)

```
backend/
  app/
    main.py              # FastAPI app factory + CORS + lifespan validation
    config.py            # Pydantic BaseSettings
    db.py                # SQLAlchemy async engine (asyncpg) + get_db
    celery_app.py        # Celery instance (RabbitMQ broker, Redis backend)
    middleware/
      logging.py         # structlog request middleware (method, path, status, duration_ms)
      errors.py          # Global exception handler → JSON {error, detail, path}
    models/
      document.py        # Document ORM model (+ role column)
      session.py         # Session ORM model  ← import as SessionModel to avoid collision
      message.py         # Message ORM model
      analysis.py        # Analysis ORM model (analyses table)
    routers/
      documents.py       # /documents routes (Cache-Control: private, max-age=10 on GET list)
      sessions.py        # /sessions routes (Cache-Control: private, max-age=10 on GET list)
      chat.py            # /sessions/{id}/messages route
      analyses.py        # /sessions/{id}/analyses and /analyses/{id} routes
      health.py          # /health route
    services/
      document_service.py
      session_service.py
      chat_service.py
      analysis_service.py  # validates docs + creates analysis + queues task
    tasks/
      ingest.py          # Celery ingest_document task (fully sync)
      analysis.py        # Celery run_analysis task (fully sync)
    clients/
      agentset.py        # Agentset HTTP client (async httpx)
  alembic/               # DB migrations (sync psycopg2 engine)
  Dockerfile
  requirements.txt
```

### Frontend (`./frontend`)

```
frontend/
  src/
    app/
      layout.tsx               # root layout — KaTeX CSS import
      page.tsx                 # redirect → /documents
      documents/page.tsx       # SWR-cached document list + upload
      chat/page.tsx            # SWR-cached session list
      chat/[id]/page.tsx       # chat session: messages + analyses merged timeline
      chat/[id]/analysis/[aid]/page.tsx  # analysis result viewer
    components/
      ui/
        Button.tsx  Badge.tsx  Card.tsx
        Input.tsx   Spinner.tsx  Table.tsx
        Modal.tsx   Toast.tsx   Skeleton.tsx  ErrorBoundary.tsx
      layout/
        PageLayout.tsx   Sidebar.tsx
      documents/
        DocumentUploadCard.tsx  # role toggle, dupe check, spinner
        DocumentTable.tsx       # role badge, animated indexing state
        StatusBadge.tsx
      chat/
        ChatWindow.tsx          # renders TimelineItem[] (messages + analysis cards)
        MessageBubble.tsx       # ReactMarkdown for assistant messages
        CitationList.tsx        # click → CitationModal with full markdown+math render
        QuestionInput.tsx
        DocumentSelector.tsx    # role-grouped sections (Templates / Sources)
      analysis/
        RunAnalysisModal.tsx
        FitAnalysisResult.tsx
        DocGenerationResult.tsx   # professional document preview, custom md components
        AnalysisTimelineCard.tsx  # inline analysis card in chat timeline
    hooks/
      useAnalysis.ts   # POST create → return immediately; page polls listAnalyses
    lib/
      api.ts
    types/
      index.ts
  package.json
  Dockerfile           # RUN npm run build + CMD ["npm", "run", "start"] (production)
  next.config.js
```

---

## 2. Database Driver Split — CRITICAL

**Never use the same engine for FastAPI and Alembic/Celery.**

| Layer | Driver | Engine | Pool |
|---|---|---|---|
| FastAPI (`db.py`) | `asyncpg` | `create_async_engine` | `pool_size=10, max_overflow=20` |
| Alembic (`env.py`) | `psycopg2` | `create_engine` sync | `NullPool` |
| Celery tasks | `psycopg2` | `create_engine` sync | `NullPool` |

URL swap pattern used in both Alembic and Celery:
```python
sync_url = settings.DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")
engine = create_engine(sync_url, poolclass=NullPool)
```

`requirements.txt` must include **both** `asyncpg` and `psycopg2-binary`.

---

## 3. Celery Task Execution Model — CRITICAL

**All Celery task code must be fully synchronous. No exceptions.**

- `asyncpg` connections are bound to the event loop they were created on.
- Each `asyncio.run()` in a Celery thread creates a new event loop → pool connections become stale → crash.
- **Rule:** No `async def`, no `await`, no `asyncio.run()` inside any Celery task.
- Use `httpx.post/get/put` (sync), not `httpx.AsyncClient`.
- Use `sqlalchemy.orm.Session` (sync), not `AsyncSession`.
- Use `NullPool` to prevent connection reuse across task invocations.
- Do NOT import or reuse `db.py`'s async engine in any task.

### Celery Task Registration — CRITICAL

Both task modules MUST be listed in `celery_app.py`:
```python
celery_app = Celery(
    "rag_worker",
    include=["app.tasks.ingest", "app.tasks.analysis"],  # both required
)
```
Missing a module → "Received unregistered task" error discards the task silently.

---

## 4. Celery Retry Idempotency

Tasks must be safe to replay from the beginning on retry.

- **Namespace creation is NOT idempotent** (slug collision → 409 on retry).
  - After creating a namespace, **immediately** persist `namespace_id` to DB before upload.
  - On task entry, read `existing_namespace_id` from the document row; if set, skip creation.
- **File upload IS re-runnable** (new presigned URL each time).
- **Ingest job creation IS re-runnable** (old job may still run — acceptable).

---

## 5. Agentset API — Verified Endpoints

Base URL: `https://api.agentset.ai/v1`
Auth: `Authorization: Bearer {AGENTSET_API_KEY}` on all calls **except** the S3 PUT.

### Create Namespace
```
POST /v1/namespace
Body: { "name": "doc_{id}", "slug": "doc-{id}" }   ← BOTH fields required; slug = lowercase alphanumeric + hyphens
Response: { "data": { "id": "<namespace_id>" } }
```

### 3-Step File Ingest
```
Step 1 — Get presigned URL
  POST /v1/namespace/{id}/uploads
  Body: { "fileName": str, "contentType": str, "fileSize": int }
  Response: { "data": { "url": "<s3_presigned_url>", "key": "<file_key>" } }

Step 2 — Upload to S3 (NO auth header)
  PUT <presigned_url>
  Body: raw file bytes
  Headers: { "Content-Type": <mime_type> }

Step 3 — Create ingest job
  POST /v1/namespace/{id}/ingest-jobs
  Body: { "payload": { "type": "MANAGED_FILE", "key": "<file_key>", "fileName": str } }
         ↑ field is "key", NOT "fileKey"
  Response: { "data": { "id": "<job_id>" } }
```

### Poll Ingest Job Status
```
GET /v1/namespace/{id}/ingest-jobs/{job_id}
Response: { "data": { "status": "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | "CANCELLED" } }
Terminal statuses: COMPLETED, FAILED, CANCELLED
Poll every 5s, max 300s total.
```

### Search / Retrieve
```
POST /v1/namespace/{id}/search
Body: { "query": str, "topK": int }
Response: { "data": [ { "text": str, "score": float, "metadata": {} } ] }
```

### Delete Namespace
```
DELETE /v1/namespace/{id}
```

---

## 6. MIME Type Normalization — CRITICAL

Browsers send unreliable MIME types (`application/octet-stream`, `text/plain;charset=UTF-8`).
**Always derive MIME from file extension, not browser value.**

```python
_EXT_TO_MIME = {
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/plain",           # agentset accepts text/plain for markdown
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".doc": "application/msword",
    ".csv": "text/csv",
    # etc.
}

def _normalize_mime(file_name: str, browser_mime: str) -> str:
    ext = os.path.splitext(file_name.lower())[1]
    if ext in _EXT_TO_MIME:
        return _EXT_TO_MIME[ext]
    clean = browser_mime.split(";")[0].strip().lower()
    if clean in {"application/octet-stream", "binary/octet-stream", ""}:
        return "text/plain"
    return clean
```

---

## 7. JSONB Updates in Celery (Sync) — CRITICAL

Do NOT use `text()` DML with `::jsonb` casts in Celery tasks — the `:` character conflicts with SQLAlchemy bind-parameter parsing.

**Always use ORM `update().values()` for JSONB columns:**
```python
from sqlalchemy import update
from app.models.analysis import Analysis as AnalysisModel

db.execute(
    update(AnalysisModel)
    .where(AnalysisModel.id == analysis_id)
    .values(status="done", result=result)   # result = Python dict, ORM handles JSONB
)
db.commit()
```

---

## 8. Data Flow — Upload & Ingest

```
User selects file + role in UI
  └─> POST /documents?role=source|template (multipart/form-data)
        └─> document_service.save_document()
              └─> INSERT documents (status=pending, file_data=bytea, role=role)
              └─> ingest_document.delay(doc_id)  [Celery via RabbitMQ]
                    └─> Sync Session: load doc, read existing_namespace_id, set status=processing
                    └─> _normalize_mime(name, browser_mime) — ext-based MIME
                    └─> If no namespace yet: POST /v1/namespace → save namespace_id to DB
                    └─> POST /v1/namespace/{id}/uploads → presigned URL + key
                    └─> PUT presigned URL (raw bytes, no auth)
                    └─> POST /v1/namespace/{id}/ingest-jobs
                    └─> Poll ingest-jobs/{job_id} every 5s until COMPLETED
                    └─> Sync Session: set status=indexed, indexed_at=now
UI (SWR): GET /documents polls every 5s while any doc is pending/processing
```

---

## 9. Data Flow — Q&A

```
User types question
  └─> POST /sessions/{id}/messages { "question": str }
        └─> chat_service.ask(db, session_id, question)
              └─> Load SessionModel, verify doc_ids
              └─> Load last 10 messages (conversation history)
              └─> For each indexed doc: POST /v1/namespace/{id}/search
              └─> Build prompt: system + context chunks + history + question
              └─> OpenAI gpt-4o-mini (temperature=0.2)
              └─> Parse [N] citations from response
              └─> Save user + assistant messages to DB (citations stored as JSONB)
              └─> Return assistant Message ORM object
```

---

## 10. Data Flow — Analysis

```
User clicks "Run Analysis" → selects type → confirm
  └─> POST /sessions/{id}/analyses { "type": "fit_analysis"|"doc_generation" }
        └─> analysis_service.create_analysis()
              └─> Validate: ≥1 indexed template + ≥1 indexed source (4 distinct error cases)
              └─> INSERT analyses (status=pending)
              └─> run_analysis.delay(analysis_id)  [Celery]
                    └─> Sync Session: set status=running
                    └─> Retrieve chunks from template + source namespaces
                    └─> fit_analysis: per-source LLM eval vs template chunks → verdict+score+reasoning
                    └─> doc_generation: merge template structure + source content → markdown
                    └─> ORM update: status=done, result=python_dict (JSONB auto-serialized)
UI: GET /sessions/{id}/analyses polls every 4s while any analysis is pending/running
Analysis cards appear inline in chat timeline (sorted by created_at)
```

---

## 11. LLM Prompt Strategy — Q&A

```
SYSTEM:
  You are a knowledgeable document assistant.
  When context contains the answer → use it and cite [N].
  When context is incomplete but question is domain-related → answer from
  general knowledge, clearly note it's not from the document.
  Only decline if question is completely unrelated to the documents' domain.

USER:
  CONTEXT:
    [1] {chunk.text}  (source: {doc_name}, page {page})
    [2] ...

  CONVERSATION HISTORY:
    user: ...
    assistant: ...

  QUESTION:
    {question}
```

---

## 12. LLM Prompt Strategy — Analysis

### fit_analysis (generic — works for any doc type)
```
SYSTEM:
  You are a document analyst. Given template documents (defining requirements,
  criteria, standards, or reference patterns) and a source document, evaluate
  how well the source document satisfies the template requirements.
  Return JSON only: {"verdict":"fit"|"unfit","score":0-100,"reasoning":"<2-3 sentences>"}

USER:
  TEMPLATE REQUIREMENTS:
    {template_chunks joined}

  SOURCE DOCUMENT ({src.name}):
    {source_chunks joined}
```

### doc_generation
```
SYSTEM:
  You are a technical writer. Given template documents (showing structure and format)
  and source documents (raw content), produce a complete document that follows the
  template structure exactly. Return the full document as markdown.

USER:
  TEMPLATE STRUCTURE:
    {template_chunks joined}

  SOURCE CONTENT:
    {source_chunks joined}
```

---

## 13. Data Models

```
documents
  id (int PK), name (str), mime_type (str), size_bytes (int),
  file_data (LargeBinary/bytea), role (str: 'source'|'template', default 'source'),
  agentset_namespace_id (str nullable),
  status (str: pending|processing|indexed|error),
  created_at (timestamptz), indexed_at (timestamptz nullable)

sessions
  id (uuid PK), name (str), doc_ids (ARRAY int),
  created_at (timestamptz), updated_at (timestamptz)

messages
  id (int PK), session_id (uuid FK), role (str: user|assistant),
  content (Text), citations (JSONB nullable), created_at (timestamptz)

analyses
  id (int PK), session_id (uuid FK NOT NULL), type (str: fit_analysis|doc_generation),
  status (str: pending|running|done|error, default pending),
  result (JSONB nullable), error_msg (Text nullable), created_at (timestamptz)
```

---

## 14. Environment Variables

| Variable | Used By | Example |
|---|---|---|
| `DATABASE_URL` | FastAPI + Alembic + Celery | `postgresql+asyncpg://user:pass@postgres:5432/ragdb` |
| `AGENTSET_API_KEY` | FastAPI + Worker | `as-...` |
| `OPENAI_API_KEY` | `chat_service.py` + `analysis.py` | `sk-...` |
| `CELERY_BROKER_URL` | Celery | `amqp://guest:guest@rabbitmq:5672//` |
| `CELERY_RESULT_BACKEND` | Celery | `redis://redis:6379/0` |
| `REDIS_URL` | FastAPI health check | `redis://redis:6379/0` |
| `CORS_ORIGINS` | FastAPI | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` | Next.js | `http://localhost:8000` |

---

## 15. Docker Services

| Service | Image / Build | Ports | Memory |
|---|---|---|---|
| `postgres` | `postgres:16-alpine` | `5432` | 512m |
| `redis` | `redis:7-alpine` | `6379` | 256m |
| `rabbitmq` | `rabbitmq:3-management` | `5672`, `15672` | 512m |
| `api` | `build: ./backend` | `8000` | 1g |
| `worker` | `build: ./backend` | — (celery -Q rag_tasks) | 1g |
| `flower` | `build: ./backend` | `5555` | 256m |
| `web` | `build: ./frontend` | `3000` | 1g |

**api**: `uvicorn app.main:app --host 0.0.0.0 --port 8000` (no `--reload`)
**web**: Dockerfile builds with `RUN npm run build` then serves via `CMD ["npm", "run", "start"]`

---

## 16. Frontend Dependencies (actual)

```json
"dependencies": {
  "next": "14.2.3",
  "react": "^18",
  "react-dom": "^18",
  "react-markdown": "^9.0.1",
  "remark-gfm": "^4.0.0",
  "rehype-raw": "^7.0.0",
  "remark-math": "^6.0.0",
  "rehype-katex": "^7.0.0",
  "katex": "^0.16.0",
  "swr": "^2.2.5"
}
```
KaTeX CSS imported globally in `app/layout.tsx`:
```tsx
import "katex/dist/katex.min.css";
```

---

## 17. Naming Conventions — Avoid Framework Collisions

- Do NOT name ORM models: `Session`, `Request`, `Response`, `Query`, `Base`, `Model`
- `app/models/session.py` exports `Session` → **always import as `SessionModel`**:
  ```python
  from app.models.session import Session as SessionModel
  ```
- `aio_pika.connect_robust()` timeout kwarg is `connection_timeout` (not `timeout`)

---

## 18. Pydantic Schema — UUID Fields

FastAPI returns UUID objects from SQLAlchemy. Pydantic v2 strict typing:
```python
# WRONG — rejects UUID object:
session_id: str

# CORRECT:
import uuid
session_id: uuid.UUID
```
Frontend receives it as a string (JSON serialization), so TypeScript type stays `string`.

---

## 19. Coding Conventions

- **Routes:** thin — call service, return schema, no logic.
- **Services:** pure async. Accept `AsyncSession`, return ORM models or raise `HTTPException`.
- **Celery tasks:** fully sync. Own their engine. No imports from `db.py`. Use ORM `update().values()` for JSONB.
- **React:** functional components only. Props typed. No `any`. Tailwind only, no inline styles.
- **API client (`api.ts`):** all backend calls go through here. Every method typed. Throw on non-2xx.
- **SWR keys:** use plain string keys matching the resource name (`"documents"`, `"sessions"`).
- **Secrets:** never hardcoded. Backend via `Settings`, frontend via `.env.local`.
