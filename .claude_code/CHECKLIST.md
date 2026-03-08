# CHECKLIST.md — Build Checklist: RAG Portal

> Tick = implemented and verified. Phase 4 items remain.

---

## Phase 1 — Infrastructure & Backend Core ✓

### Docker & Services
- [x] `docker-compose.yml` with all 7 services
- [x] Postgres healthcheck in compose
- [x] RabbitMQ management UI at `:15672`
- [x] Flower at `:5555`
- [x] All services on `rag_network` bridge
- [x] Volume mounts: `postgres_data`, `redis_data`

### FastAPI App
- [x] `app/` folder structure: `main.py`, `config.py`, `db.py`, `models/`, `routers/`, `services/`, `tasks/`
- [x] Pydantic BaseSettings from environment
- [x] SQLAlchemy async engine (asyncpg) + session factory (`db.py`)
- [x] Alembic migrations using **sync psycopg2 engine** (not asyncpg)
- [x] `documents`, `sessions`, `messages` tables
- [x] CORS for `localhost:3000`
- [x] `GET /health` → `{status, db, redis, rabbitmq}`
- [x] `aio_pika.connect_robust(url, connection_timeout=3)` — correct kwarg

### Agentset Client (`clients/agentset.py`)
- [x] `create_namespace(doc_id)` → `POST /v1/namespace` with `name` + `slug`
- [x] `ingest_file()` — 3-step: presigned upload → S3 PUT → ingest-job
- [x] `get_ingest_job_status(namespace_id, job_id)` → polls `ingest-jobs/{id}`
- [x] `retrieve(namespace_id, query, top_k)` → `POST /v1/namespace/{id}/search`
- [x] `delete_namespace(namespace_id)` → `DELETE /v1/namespace/{id}`

### Celery
- [x] `celery_app.py` with RabbitMQ broker, Redis backend, `rag_tasks` queue
- [x] `ingest_document(doc_id)` — **fully synchronous** (psycopg2 NullPool, sync httpx)
- [x] Retry-safe: reads `existing_namespace_id`; saves it before upload
- [x] MANAGED_FILE payload uses `"key"` field (not `"fileKey"`)
- [x] On failure: sets `status=error`; retries max 3 times

---

## Phase 2 — Document & Chat API ✓

### Document Routes
- [x] `POST /documents` — multipart upload → DB → Celery
- [x] `GET /documents` — list all
- [x] `GET /documents/{id}` — single doc metadata
- [x] `GET /documents/{id}/status` — status string
- [x] `DELETE /documents/{id}` — DB + Agentset namespace

### Session Routes
- [x] `POST /sessions` — create with `name` + `doc_ids[]`
- [x] `GET /sessions` — list all
- [x] `GET /sessions/{id}` — with full message history
- [x] `DELETE /sessions/{id}` — cascades messages

### Chat Route
- [x] `POST /sessions/{id}/messages` — ask question, get answer + citations

### Services
- [x] `document_service.py`: save, list, get, get_status, delete
- [x] `session_service.py`: create, list, get_with_messages, delete
- [x] `chat_service.py`: retrieval + generation pipeline
  - [x] `from app.models.session import Session as SessionModel` (avoids name collision)
  - [x] Full chunk text in citations (no truncation)
  - [x] Domain-knowledge fallback prompt

---

## Phase 3 — Frontend Portal ✓

### Setup
- [x] Next.js 14 App Router, TypeScript, Tailwind CSS
- [x] `src/lib/api.ts` — all API methods typed
- [x] `src/types/index.ts` — Document, Session, Message, Citation, SessionWithMessages

### UI Components (`src/components/ui/`)
- [x] Button, Input, Badge, Card, Spinner, Table, Modal, Toast (8 components)

### Document Components
- [x] `DocumentUploadCard` — drag-drop, polls status post-upload
- [x] `DocumentTable` — status badge per row, delete with Modal confirmation
- [x] `StatusBadge` — maps status → Badge variant

### Chat Components
- [x] `DocumentSelector` — checkboxes, indexed-only filter
- [x] `ChatWindow` — auto-scroll to bottom
- [x] `MessageBubble` — user (right) vs assistant (left)
- [x] `CitationList` — collapsible; each citation clickable → `CitationModal`
- [x] `CitationModal` — full chunk rendered with `react-markdown` + `remark-gfm` + `rehype-raw`
- [x] `QuestionInput` — auto-resize, Enter=send, Shift+Enter=newline

### Pages
- [x] `/documents` — upload card + table, auto-refresh every 5s when pending/processing
- [x] `/chat` — sessions list, New Session modal with DocumentSelector
- [x] `/chat/[id]` — full chat UI, optimistic message append

### Packages
- [x] `react-markdown@^9.0.1`, `remark-gfm@^4.0.0`, `rehype-raw@^7.0.0`

---

## Phase 4 — Polish & Production Hardening

### Backend
- [ ] `app/middleware/logging.py` — structlog request middleware: method, path, status_code, duration_ms
- [ ] `app/middleware/errors.py` — global exception handler → JSON `{error, detail, path}`
- [ ] `main.py` lifespan — startup validation: env vars + DB/Redis ping → `services_ready` or crash
- [ ] `tasks/ingest.py` — `on_failure` Celery callback; structured log at each stage with task_id

### Frontend
- [ ] KaTeX math: `remark-math` + `rehype-katex` in `package.json`; `katex/dist/katex.min.css` in `layout.tsx`; plugins wired in `CitationList.tsx`
- [ ] Error boundary component wrapping `/documents` and `/chat/[id]`
- [ ] `useToast` hook + `ToastContainer` in `layout.tsx`; trigger: upload success/error, delete, session create, message error
- [ ] Loading skeletons: document table rows, message list
- [ ] Empty states: no documents (upload CTA), no sessions (new session CTA), no messages ("Ask a question")

### Infra
- [ ] `Makefile`: `up`, `down`, `migrate`, `logs`, `worker`, `shell`
- [ ] `README.md`: quick start (5 commands), env table, ASCII architecture, API reference, troubleshooting
