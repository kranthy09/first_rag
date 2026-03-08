# FEATURES.md — RAG Portal Feature Specification

> **Stack:** Python 3.12 · FastAPI · Celery · RabbitMQ · Redis · PostgreSQL 16 · Next.js 14 · Agentset API · Docker
> **Status:** Phases 1–4 complete. v2 extends with document roles + analysis workflows.

---

## Application Overview

Users upload documents, assign roles (template or source), ask questions grounded in those documents, and run structured AI analyses (fit analysis or document generation). Agentset handles ingestion, chunking, embedding, and retrieval. FastAPI exposes the API. Next.js delivers the portal UI.

| Layer | Responsibility |
|---|---|
| Agentset | Ingest, chunk, embed, retrieve (per-document namespace) |
| FastAPI | HTTP API — documents, sessions, chat, analyses, health |
| Celery + RabbitMQ | Async ingest jobs + analysis jobs, retry logic |
| Redis | Celery result backend |
| PostgreSQL | Documents (with file blobs), sessions, chat history, analyses |
| Next.js | Portal UI — upload, roles, chat, citations, analyses |
| Docker | Full-stack container orchestration |

---

## Feature Status

### Document Management ✓ Complete

- Upload any file (PDF, DOCX, TXT, MD, CSV, XLSX, images)
- File stored as `bytea` in PostgreSQL with metadata (name, size, mime, status, role)
- Role selection at upload time: **Template** (reference/pattern) or **Source** (working document)
- Duplicate check before upload: `GET /documents/check?name=<filename>`
- Ingest dispatched to Celery worker via RabbitMQ
- Status lifecycle: `pending → processing → indexed → error`
- Per-document namespace in Agentset (one namespace per document)
- List documents with role badge, status, and timestamps
- Animated "Indexing…" indicator while status is pending/processing
- Delete document — removes DB record and Agentset namespace

### Chat & Q&A ✓ Complete

- Create chat session bound to one or more indexed documents
- Question → Agentset retrieval → LLM answer with inline citations `[1]`, `[2]`
- Conversation history: last 10 messages sent to LLM for multi-turn context
- Answer strategy: cite from context when available; fall back to domain knowledge (labeled); decline only for unrelated questions
- Citations stored in DB as JSONB with full chunk text (not truncated)
- Citation modal: click source → full chunk rendered as markdown with math (KaTeX)
- Thinking bubble: animated "Searching documents…" shown while request is in flight
- Markdown rendering for all assistant messages (tables, headings, code blocks, lists)

### Session Management ✓ Complete

- Sessions in PostgreSQL: `id (uuid)`, `name`, `doc_ids[]`, messages
- Messages: role, content, citations (JSONB), timestamp
- Session list shows template + source counts per session
- Session history browsable in UI
- Delete session removes messages cascade

### Analysis Workflows ✓ Complete

- **Fit Analysis**: templates define requirements/criteria; sources are evaluated against them. Produces verdict (fit/unfit), score (0-100), reasoning per source document.
- **Document Generation**: templates provide structure/format; sources provide raw content. Produces complete markdown document following template structure.
- Both analysis types validated before queuing: must have ≥1 indexed template + ≥1 indexed source
- 4 precise error messages distinguish: no templates, templates not indexed, no sources, sources not indexed
- Analysis results persist; past analyses visible via "View Full →" in chat timeline
- Analysis cards appear inline in the chat timeline sorted by creation time

### Async Task Pipeline ✓ Complete

- Celery worker on `rag_tasks` queue (RabbitMQ)
- `ingest_document` task: fully synchronous (psycopg2 NullPool) — no asyncpg
- `run_analysis` task: fully synchronous (psycopg2 NullPool) — no asyncpg
- Both tasks registered in `celery_app.py` include list
- 3-step Agentset upload: presigned URL → S3 PUT → ingest-job
- Poll ingest-job status every 5s, max 300s
- Retry-safe: namespace_id persisted before upload to survive retries
- MIME type normalized from file extension (overrides unreliable browser MIME)
- Failure: sets `status=error` with error message
- Flower dashboard at `:5555`

### Performance ✓ Complete

- Frontend served as pre-compiled Next.js production build (`next start`) — instant page navigation
- Backend uvicorn runs without `--reload` — no filesystem polling on every request
- SWR caching on documents and chat list pages — deduplicated fetches, instant back-navigation
- `Cache-Control: private, max-age=10` on `GET /documents` and `GET /sessions`
- Memory limits raised: api, worker, web each get 1g

### Frontend Portal ✓ Complete

- Next.js 14 App Router, TypeScript, Tailwind CSS
- Markdown + math rendering everywhere: chat, citations, document generation output
- Pages: `/documents`, `/chat`, `/chat/[id]`, `/chat/[id]/analysis/[aid]`
- Citation modal with click-to-expand full chunk text
- Analysis timeline merged into chat history (chronological order)
- DocumentSelector groups documents by role (Templates / Sources sections)
- Professional document generation preview (page chrome, custom typography)

---

## Non-Functional Requirements

| Concern | Requirement |
|---|---|
| Reliability | Celery retry max 2, countdown 5s; retry-safe idempotent namespace creation |
| Observability | structlog throughout; Flower for task monitoring |
| Portability | All services in Docker Compose |
| Data safety | Files in Postgres bytea, not disk |
| Performance | Production build, no --reload, SWR caching, HTTP cache headers |
| Auth | Public routes (no auth, current scope) |
