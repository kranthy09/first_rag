# REQUEST.md — Incremental Build Requests (4 Phases)

> Phases 1–3 are complete and verified. This document is the reference for what was built
> and the authoritative request for Phase 4.
> Read CONTEXT.md before executing any phase.

---

## Phase Dependency Map

| Phase | Status | Can Start When |
|---|---|---|
| Phase 1 | ✓ Complete | — |
| Phase 2 | ✓ Complete | Phase 1 done |
| Phase 3 | ✓ Complete | Phase 2 done |
| Phase 4 | Ready | Phases 1–3 working end-to-end |

---

## PHASE 1 — Infrastructure & Backend Foundation ✓ (Reference)

**What was built:** All Docker services, FastAPI app, DB models, Alembic migrations,
Agentset async client, Celery sync ingest task, health endpoint.

**Critical implementation notes (learned from bugs):**

```
DATABASE DRIVER SPLIT:
  FastAPI (db.py):          postgresql+asyncpg://  →  create_async_engine
  Alembic (env.py):         postgresql://          →  create_engine(NullPool)  [psycopg2]
  Celery (tasks/ingest.py): postgresql://          →  create_engine(NullPool)  [psycopg2]
  Swap: sync_url = DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")
  requirements.txt: include BOTH asyncpg AND psycopg2-binary

CELERY SYNC-ONLY MANDATE:
  No async def. No await. No asyncio.run(). Use httpx sync. Use sqlalchemy.orm.Session.
  NullPool prevents connection reuse across task invocations.

RETRY IDEMPOTENCY:
  On task entry: load existing_namespace_id from DB. If set, skip namespace creation.
  After namespace creation: immediately save namespace_id to DB (before upload starts).

AGENTSET API (verified):
  POST   /v1/namespace                              body: {name, slug}  ← both required
  POST   /v1/namespace/{id}/uploads                body: {fileName, contentType, fileSize}
  PUT    <presigned_url>                            raw bytes, Content-Type header, NO auth
  POST   /v1/namespace/{id}/ingest-jobs             body: {payload: {type:"MANAGED_FILE", key, fileName}}
  GET    /v1/namespace/{id}/ingest-jobs/{job_id}    → {data:{status}}
  POST   /v1/namespace/{id}/search                  body: {query, topK}
  DELETE /v1/namespace/{id}

NAMING: import Session ORM model as SessionModel to avoid sqlalchemy.orm.Session collision.
HEALTH: aio_pika.connect_robust(url, connection_timeout=3)  ← NOT timeout=3
```

---

## PHASE 2 — Document & Chat API ✓ (Reference)

**What was built:** All API routes, services, schemas.
Document, Session, Chat routes. chat_service with full RAG pipeline.

**Key implementation notes:**
```
chat_service.py:
  - from app.models.session import Session as SessionModel
  - Citation text: full chunk (no [:500] truncation)
  - System prompt: cite from context when available;
    fall back to domain knowledge (labeled) for related questions;
    decline only for completely unrelated questions.
```

---

## PHASE 3 — Frontend Portal ✓ (Reference)

**What was built:** Full Next.js 14 portal. All pages, components, API client.
Citation modal with markdown rendering (react-markdown, remark-gfm, rehype-raw).

**Key implementation notes:**
```
package.json dependencies added:
  react-markdown@^9.0.1, remark-gfm@^4.0.0, rehype-raw@^7.0.0

CitationList.tsx:
  - Citation rows are clickable buttons → open CitationModal
  - CitationModal renders full chunk text via ReactMarkdown
  - Plugins: remarkGfm + rehypeRaw (handles <sup>, tables, etc.)
  - NOTE: remark-math + rehype-katex pending (Phase 4) for LaTeX rendering
```

---

## PHASE 4 — Hardening & Developer Experience

**Goal:** Production-ready observability, error handling, math rendering, DX tooling.
Phases 1–3 are complete and working end-to-end.

### Deliverables

1. `backend/app/middleware/logging.py`
2. `backend/app/middleware/errors.py`
3. `backend/app/main.py` — lifespan startup validation
4. `backend/app/tasks/ingest.py` — on_failure handler
5. `frontend/src/components/ui/ErrorBoundary.tsx`
6. `frontend/src/hooks/useToast.ts` + `ToastContainer` wired in `layout.tsx`
7. `frontend/src/components/ui/Skeleton.tsx`
8. KaTeX: `package.json` + `layout.tsx` + `CitationList.tsx`
9. `Makefile`
10. `README.md`

### Smoke Test
```
# Math renders in citation modal (no raw $...$)
# Force task failure → document shows status=error in UI
# Invalid API request → JSON {error, detail, path}, not HTML 500
# Missing env var on startup → server refuses to start with clear log
# make migrate → runs cleanly
# make logs → tails api + worker
```

### Request

```
Build Phase 4 of the RAG portal. Phases 1–3 are complete.
Read CONTEXT.md for architecture. All existing code must be preserved.

BACKEND — 1. Logging middleware (app/middleware/logging.py):
  Use structlog. Log every request: method, path, status_code, duration_ms.
  Register via app.middleware() in main.py (not add_middleware for ordering).
  Log request body only for non-2xx responses.

BACKEND — 2. Global error handler (app/middleware/errors.py):
  @app.exception_handler(Exception): catch-all → JSON {error: type_name, detail: str, path: str}
  @app.exception_handler(RequestValidationError): 422 with field errors
  SQLAlchemy errors (IntegrityError, OperationalError) → 500, sanitized message (no raw SQL).
  HTTPException passes through unchanged (FastAPI default behavior).
  Register both handlers in main.py create_app().

BACKEND — 3. Startup validation (main.py lifespan):
  Required env vars: AGENTSET_API_KEY, DATABASE_URL, OPENAI_API_KEY, CELERY_BROKER_URL.
  On startup: verify all set (raise RuntimeError if missing).
  Ping DB (SELECT 1) and Redis (ping). Log "services_ready" on success or raise.
  Use @asynccontextmanager lifespan, register on FastAPI(lifespan=lifespan).

BACKEND — 4. Celery task hardening (tasks/ingest.py):
  Add on_failure method to the task class (bind=True already set).
  on_failure: UPDATE document status=error. Log task_id, doc_id, error, exc_type.
  Add structured log.info() at start of each step (namespace, upload, ingest-job, poll, done).
  This replaces the bare except block's status update (keep retry logic unchanged).

FRONTEND — 5. KaTeX math rendering:
  Add to package.json: "remark-math": "^6.0.0", "rehype-katex": "^7.0.0", "katex": "^0.16.0"
  Add to app/layout.tsx: import "katex/dist/katex.min.css"
  Update CitationList.tsx ReactMarkdown: add remarkMath to remarkPlugins, rehypeKatex to rehypePlugins.
  This renders $inline$ and $$display$$ math as proper equations in the citation modal.

FRONTEND — 6. Error boundary (src/components/ui/ErrorBoundary.tsx):
  React class component (ErrorBoundary must be a class component).
  Props: children, fallback? (optional custom fallback).
  Default fallback: white card, "Something went wrong", error message in gray mono, Retry button
    that calls window.location.reload().
  Wrap the page content div in /documents/page.tsx and /chat/[id]/page.tsx.

FRONTEND — 7. Toast system:
  src/hooks/useToast.ts: useToast() hook returning { toasts, addToast, removeToast }.
    addToast(message: string, type: "success"|"error"|"info") → auto-removes after 3000ms.
  src/components/ui/ToastContainer.tsx: renders toasts list, fixed bottom-right.
    Each toast: colored left border (green=success, red=error, gray=info), message, ✕ button.
  Wire ToastContainer into app/layout.tsx (must be client component boundary — use a wrapper).
  Use existing Toast.tsx component if compatible; otherwise replace it.
  Trigger toasts in:
    DocumentUploadCard: success on indexed, error on error status
    DocumentTable: success on delete confirm
    /chat/page.tsx: success on session created
    /chat/[id]/page.tsx: error on message send failure

FRONTEND — 8. Loading skeletons + empty states:
  src/components/ui/Skeleton.tsx: <Skeleton className?> — gray animated pulse div.
  Document table: show 3 skeleton rows while loading (replace spinner if any).
  Message list: show 2 skeleton bubbles while loading session.
  Empty states (no data, not loading):
    /documents: "No documents yet" + Upload button linking to upload card
    /chat: "No sessions yet" + "New Session" button
    /chat/[id]: "No messages yet — ask a question to get started" centered text

INFRA — 9. Makefile (project root):
  up:      docker compose up -d
  down:    docker compose down
  migrate: docker compose exec api alembic upgrade head
  logs:    docker compose logs -f api worker
  worker:  docker compose logs -f worker
  shell:   docker compose exec api bash
  .PHONY: up down migrate logs worker shell

INFRA — 10. README.md (project root):
  Sections:
    Quick Start: 5 commands from clone to running (cp .env.example .env, make up, make migrate)
    Environment Variables: table with name | service | example | required
    Architecture (ASCII):
      Browser → Next.js → FastAPI → PostgreSQL
                                  → Celery Worker → Agentset API
                                  → Redis (results)
                         RabbitMQ ↗
    API Reference: one-liner per endpoint (method path — description)
    Troubleshooting: 4–5 common errors with fixes
      (asyncpg in celery, missing env var, rabbitmq not ready, document stuck in processing)

CODING STYLE: follow CONTEXT.md conventions.
  Routes: thin. Services: async. Celery: sync-only. React: functional, typed, Tailwind only.
  No new packages beyond what is listed above.
```
