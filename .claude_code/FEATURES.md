# FEATURES.md — RAG Portal Feature Specification

> **Stack:** Python 3.12 · FastAPI · Celery · RabbitMQ · Redis · PostgreSQL 16 · Next.js 14 · Agentset API · Docker
> **Status:** Phases 1–3 complete. Phase 4 in progress.

---

## Application Overview

Users upload documents and ask questions grounded in those documents.
Agentset handles ingestion, chunking, embedding, and retrieval.
FastAPI exposes the API. Next.js delivers the portal UI.

| Layer | Responsibility |
|---|---|
| Agentset | Ingest, chunk, embed, retrieve (per-document namespace) |
| FastAPI | HTTP API — documents, sessions, chat, health |
| Celery + RabbitMQ | Async ingest jobs, retry logic |
| Redis | Celery result backend |
| PostgreSQL | Documents (with file blobs), sessions, chat history |
| Next.js | Portal UI — upload, chat, citations |
| Docker | Full-stack container orchestration |

---

## Feature Status

### Document Management ✓ Complete

- Upload any file (PDF, DOCX, TXT, MD, CSV, XLSX, images)
- File stored as `bytea` in PostgreSQL with metadata (name, size, mime, status)
- Ingest dispatched to Celery worker via RabbitMQ
- Status lifecycle: `pending → processing → indexed → error`
- Per-document namespace in Agentset (one namespace per document)
- List documents with status and timestamps
- Delete document — removes DB record and Agentset namespace

### Chat & Q&A ✓ Complete

- Create chat session bound to one or more indexed documents
- Question → Agentset retrieval → LLM answer with inline citations `[1]`, `[2]`
- Conversation history: last 10 messages sent to LLM for multi-turn context
- Answer strategy: cite from context when available; fall back to domain knowledge (labeled); decline only for unrelated questions
- Citations stored in DB as JSONB with full chunk text (not truncated)
- Citation modal: click source → full chunk rendered as markdown with math

### Session Management ✓ Complete

- Sessions in PostgreSQL: `id (uuid)`, `name`, `doc_ids[]`, messages
- Messages: role, content, citations (JSONB), timestamp
- Session history browsable in UI
- Delete session removes messages cascade

### Async Task Pipeline ✓ Complete

- Celery worker on `rag_tasks` queue (RabbitMQ)
- Ingest task: fully synchronous (psycopg2 NullPool) — no asyncpg
- 3-step Agentset upload: presigned URL → S3 PUT → ingest-job
- Poll ingest-job status every 5s, max 300s
- Retry-safe: namespace_id persisted before upload to survive retries
- Failure: sets document `status=error`
- Flower dashboard at `:5555`

### Frontend Portal ✓ Complete

- Next.js 14 App Router, TypeScript, Tailwind CSS
- Markdown + HTML rendering in citation modal (`react-markdown`, `remark-gfm`, `rehype-raw`)
- Pages: `/documents`, `/chat`, `/chat/[id]`
- Citation modal with click-to-expand full chunk text
- Status polling every 5s for pending/processing documents

---

## Phase 4 — Hardening & Developer Experience

### Backend

- **Request logging middleware** — structlog: method, path, status_code, duration_ms per request
- **Global error handler** — all unhandled exceptions → JSON `{ error, detail, path }`; SQLAlchemy errors → sanitized 500
- **Startup validation** — lifespan: verify env vars set, ping DB + Redis; log `services_ready` or crash
- **Celery task hardening** — `on_failure` callback updates `status=error`; log task_id + doc_id at each stage

### Frontend

- **KaTeX math rendering** — `remark-math` + `rehype-katex` + `katex/dist/katex.min.css` in layout; renders `$...$` and `$$...$$` in citation modal
- **Error boundaries** — wrap `/documents` and `/chat/[id]` pages; show friendly error card with retry
- **Toast notifications** — `useToast` hook + `ToastContainer` in layout; triggers: upload success/error, delete confirm, session created, message error
- **Loading skeletons** — document table rows, message list
- **Empty states** — no documents (with upload CTA), no sessions (with new session CTA), no messages ("Ask a question to get started")

### Infrastructure

- **Makefile** — `up`, `down`, `migrate`, `logs`, `worker`, `shell`
- **README.md** — quick start, env table, architecture diagram (ASCII), API reference, troubleshooting

---

## Non-Functional Requirements

| Concern | Requirement |
|---|---|
| Reliability | Celery retry max 3, countdown 5s; retry-safe idempotent namespace creation |
| Observability | structlog throughout; Flower for task monitoring |
| Portability | All services in Docker Compose |
| Data safety | Files in Postgres bytea, not disk |
| Auth | Public routes (no auth, Phase 1 scope) |
