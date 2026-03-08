# CONTEXT.md — Architecture & Technical Context

> Single source of truth. Reflects actual built state after Phases 1–3.
> Read this before writing any code.

---

## 1. Folder Structure

### Backend (`./backend`)

```
backend/
  app/
    main.py              # FastAPI app factory + CORS
    config.py            # Pydantic BaseSettings
    db.py                # SQLAlchemy async engine (asyncpg) + get_db
    celery_app.py        # Celery instance (RabbitMQ broker, Redis backend)
    models/
      document.py        # Document ORM model
      session.py         # Session ORM model  ← import as SessionModel to avoid collision
      message.py         # Message ORM model
    routers/
      documents.py       # /documents routes
      sessions.py        # /sessions routes
      chat.py            # /sessions/{id}/messages route
      health.py          # /health route
    services/
      document_service.py
      session_service.py
      chat_service.py
    tasks/
      ingest.py          # Celery ingest_document task (fully sync)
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
      layout.tsx               # root layout — add KaTeX CSS here
      page.tsx                 # redirect → /documents
      documents/page.tsx
      chat/page.tsx
      chat/[id]/page.tsx
    components/
      ui/
        Button.tsx  Badge.tsx  Card.tsx
        Input.tsx   Spinner.tsx  Table.tsx
        Modal.tsx   Toast.tsx
      layout/
        PageLayout.tsx   Sidebar.tsx
      documents/
        DocumentUploadCard.tsx
        DocumentTable.tsx
        StatusBadge.tsx
      chat/
        ChatWindow.tsx
        MessageBubble.tsx
        CitationList.tsx      ← click → CitationModal with full markdown+math render
        QuestionInput.tsx
        DocumentSelector.tsx
    lib/
      api.ts
    types/
      index.ts
  package.json
  Dockerfile
  next.config.js
```

---

## 2. Database Driver Split — CRITICAL

**Never use the same engine for FastAPI and Alembic/Celery.**

| Layer | Driver | Engine | Pool |
|---|---|---|---|
| FastAPI (`db.py`) | `asyncpg` | `create_async_engine` | `pool_size=10, max_overflow=20` |
| Alembic (`env.py`) | `psycopg2` | `create_engine` sync | `NullPool` |
| Celery tasks (`ingest.py`) | `psycopg2` | `create_engine` sync | `NullPool` |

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

## 6. Data Flow — Upload & Ingest

```
User selects file in UI
  └─> POST /documents (multipart/form-data)
        └─> document_service.save_document()
              └─> INSERT documents (status=pending, file_data=bytea)
              └─> ingest_document.delay(doc_id)  [Celery via RabbitMQ]
                    └─> Sync Session: load doc, read existing_namespace_id, set status=processing
                    └─> If no namespace yet: POST /v1/namespace → save namespace_id to DB
                    └─> POST /v1/namespace/{id}/uploads → presigned URL + key
                    └─> PUT presigned URL (raw bytes, no auth)
                    └─> POST /v1/namespace/{id}/ingest-jobs
                    └─> Poll ingest-jobs/{job_id} every 5s until COMPLETED
                    └─> Sync Session: set status=indexed, indexed_at=now
UI polls GET /documents/{id}/status every 5s
```

---

## 7. Data Flow — Q&A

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

## 8. LLM Prompt Strategy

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

## 9. Data Models

```
documents
  id (int PK), name (str), mime_type (str), size_bytes (int),
  file_data (LargeBinary/bytea), agentset_namespace_id (str nullable),
  status (str: pending|processing|indexed|error),
  created_at (timestamptz), indexed_at (timestamptz nullable)

sessions
  id (uuid PK), name (str), doc_ids (ARRAY int),
  created_at (timestamptz), updated_at (timestamptz)

messages
  id (int PK), session_id (uuid FK), role (str: user|assistant),
  content (Text), citations (JSONB nullable), created_at (timestamptz)
```

---

## 10. Environment Variables

| Variable | Used By | Example |
|---|---|---|
| `DATABASE_URL` | FastAPI + Alembic + Celery | `postgresql+asyncpg://user:pass@postgres:5432/ragdb` |
| `AGENTSET_API_KEY` | FastAPI + Worker | `as-...` |
| `OPENAI_API_KEY` | `chat_service.py` | `sk-...` |
| `CELERY_BROKER_URL` | Celery | `amqp://guest:guest@rabbitmq:5672//` |
| `CELERY_RESULT_BACKEND` | Celery | `redis://redis:6379/0` |
| `REDIS_URL` | FastAPI health check | `redis://redis:6379/0` |
| `CORS_ORIGINS` | FastAPI | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` | Next.js | `http://localhost:8000` |

---

## 11. Docker Services

| Service | Image / Build | Ports |
|---|---|---|
| `postgres` | `postgres:16-alpine` | `5432` |
| `redis` | `redis:7-alpine` | `6379` |
| `rabbitmq` | `rabbitmq:3-management` | `5672`, `15672` |
| `api` | `build: ./backend` | `8000` |
| `worker` | `build: ./backend` | — (celery worker -Q rag_tasks -c 2) |
| `flower` | `build: ./backend` | `5555` |
| `web` | `build: ./frontend` | `3000` |

---

## 12. Frontend Dependencies (actual)

```json
"dependencies": {
  "next": "14.2.3",
  "react": "^18",
  "react-dom": "^18",
  "react-markdown": "^9.0.1",
  "remark-gfm": "^4.0.0",
  "rehype-raw": "^7.0.0",
  "remark-math": "^6.0.0",     ← Phase 4: add for LaTeX math rendering
  "rehype-katex": "^7.0.0"     ← Phase 4: add for KaTeX math rendering
}
```
KaTeX CSS must be imported globally in `app/layout.tsx`:
```tsx
import "katex/dist/katex.min.css";
```

---

## 13. Naming Conventions — Avoid Framework Collisions

- Do NOT name ORM models: `Session`, `Request`, `Response`, `Query`, `Base`, `Model`
- `app/models/session.py` exports `Session` → **always import as `SessionModel`**:
  ```python
  from app.models.session import Session as SessionModel
  ```
- `aio_pika.connect_robust()` timeout kwarg is `connection_timeout` (not `timeout`)

---

## 14. Coding Conventions

- **Routes:** thin — call service, return schema, no logic.
- **Services:** pure async. Accept `AsyncSession`, return ORM models or raise `HTTPException`.
- **Celery tasks:** fully sync. Own their engine. No imports from `db.py`.
- **React:** functional components only. Props typed. No `any`. Tailwind only, no inline styles.
- **API client (`api.ts`):** all backend calls go through here. Every method typed. Throw on non-2xx.
- **Secrets:** never hardcoded. Backend via `Settings`, frontend via `.env.local`.
