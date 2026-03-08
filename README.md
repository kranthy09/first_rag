# RAG Portal

Document intelligence portal — upload PDFs and other documents, assign roles, ask questions with inline citations, and run AI-powered analyses (fit analysis or document generation).

**Stack:** FastAPI · Celery · RabbitMQ · Redis · PostgreSQL 16 · Next.js 14 · Agentset · OpenAI · Docker

---

## Quick Start

```bash
# 1. Clone and enter project
git clone <repo-url> && cd agentset_rag

# 2. Copy environment file and fill in your keys
cp .env.example .env

# 3. Build and start all services
make build

# 4. Run database migrations
make migrate

# 5. Open the portal
open http://localhost:3000
```

---

## Environment Variables

| Variable | Service | Example | Required |
|---|---|---|---|
| `DATABASE_URL` | api, worker, alembic | `postgresql+asyncpg://raguser:ragpass@postgres:5432/ragdb` | Yes |
| `AGENTSET_API_KEY` | api, worker | `as-xxxxxxxxxxxxxxxx` | Yes |
| `OPENAI_API_KEY` | api, worker | `sk-...` | Yes |
| `CELERY_BROKER_URL` | worker, api | `amqp://guest:guest@rabbitmq:5672//` | Yes |
| `CELERY_RESULT_BACKEND` | worker, api | `redis://redis:6379/0` | Yes |
| `REDIS_URL` | api | `redis://redis:6379/0` | Yes |
| `CORS_ORIGINS` | api | `http://localhost:3000` | No |
| `NEXT_PUBLIC_API_URL` | web | `http://localhost:8000` | Yes |

Create `.env` in the project root. All containers read from it via Docker Compose `env_file`.

---

## Architecture

```
Browser
  └─> Next.js (3000)        ← production build, SWR caching
        └─> FastAPI (8000)  ← no --reload, Cache-Control headers
              ├─> PostgreSQL (5432)   ← documents, sessions, messages, analyses
              ├─> Redis (6379)        ← Celery result backend
              └─> RabbitMQ (5672)     ← task queue
                    └─> Celery Worker
                          ├─> Agentset API  ← document ingest + semantic search
                          └─> OpenAI API    ← chat + analysis generation
```

**Upload flow:**
File + role → `POST /documents?role=source|template` → DB (bytea) → Celery `ingest_document` → Agentset 3-step ingest → status=indexed

**Chat flow:**
Question → `POST /sessions/{id}/messages` → Agentset search → OpenAI gpt-4o-mini → answer + citations

**Analysis flow:**
Run Analysis → `POST /sessions/{id}/analyses` → Celery `run_analysis` → Agentset retrieval → OpenAI → result stored as JSONB → shown inline in chat timeline

---

## API Reference

### Documents
| Method | Path | Description |
|---|---|---|
| `GET` | `/documents/check?name=<filename>` | Duplicate check before upload |
| `POST` | `/documents?role=source\|template` | Upload file (multipart/form-data) |
| `GET` | `/documents` | List all documents |
| `GET` | `/documents/{id}` | Single document metadata |
| `GET` | `/documents/{id}/status` | Ingestion status |
| `DELETE` | `/documents/{id}` | Delete document + Agentset namespace |

### Sessions
| Method | Path | Description |
|---|---|---|
| `POST` | `/sessions` | Create session `{name, doc_ids[]}` |
| `GET` | `/sessions` | List all sessions |
| `GET` | `/sessions/{id}` | Session with full message history |
| `DELETE` | `/sessions/{id}` | Delete session + messages |

### Chat
| Method | Path | Description |
|---|---|---|
| `POST` | `/sessions/{id}/messages` | Send `{question}`, get answer + citations |

### Analyses
| Method | Path | Description |
|---|---|---|
| `POST` | `/sessions/{id}/analyses` | Create + queue analysis `{type}` |
| `GET` | `/sessions/{id}/analyses` | List analyses for session |
| `GET` | `/analyses/{id}` | Get single analysis (poll for result) |

### Health
| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Service health: db, redis, rabbitmq |

---

## Makefile Targets

```bash
make up                    # docker compose up -d
make down                  # docker compose down (keeps volumes)
make build                 # rebuild all images (no cache) + start
make migrate               # alembic upgrade head inside api container
make logs                  # tail all logs
make logs SERVICE=api      # tail logs for one service
make ps                    # show container status + health
make shell                 # bash inside api container
make restart SERVICE=web   # rebuild + restart one service
make worker                # tail celery worker logs
make flower                # open Flower task monitor in browser
make clean                 # remove stopped containers + dangling images
```

---

## Service URLs

| Service | URL |
|---|---|
| Portal UI | http://localhost:3000 |
| API | http://localhost:8000 |
| API Docs (Swagger) | http://localhost:8000/docs |
| Flower (task monitor) | http://localhost:5555 |
| RabbitMQ Management | http://localhost:15672 (guest/guest) |

---

## Document Roles

Every document has a **role** used by analysis workflows:

| Role | Purpose | Example |
|---|---|---|
| **Template** | Defines requirements, structure, or reference patterns | Requirements doc, FRD, rubric, policy |
| **Source** | Working document to evaluate or use as content | Meeting notes, raw info, candidate docs |

Both `fit_analysis` and `doc_generation` require ≥1 indexed template + ≥1 indexed source in the session.

---

## Analysis Types

### Fit Analysis
Evaluates each source document against template requirements. Produces verdict (fit/unfit), score (0-100), and reasoning per source. Generic — works for compliance, requirements coverage, content review, etc.

### Document Generation
Generates a new document following the template structure, populated with content from source documents. Useful for producing reports, briefs, or formal documents from raw notes.

---

## Troubleshooting

**Document stuck in `processing`**
Check Flower at `:5555` or run `make worker`. If the namespace was already created but upload failed, the retry reuses the existing namespace (retry-safe by design).

---

**"Received unregistered task" in Celery worker**
Both task modules must be in `celery_app.py` include list. If missing, rebuild: `make restart SERVICE=worker`.

---

**`Missing required environment variables` on API startup**
The API validates `AGENTSET_API_KEY`, `DATABASE_URL`, `CELERY_BROKER_URL` on startup. Check `.env`, then `make restart SERVICE=api`.

---

**"Need at least 1 indexed template" on analysis**
Session documents must have both roles (template and source) and status=indexed. Wait for indexing to complete on the Documents page before running analysis.

---

**RabbitMQ not ready on first start**
On first `make build`, RabbitMQ can take 10-15 seconds. Run `make ps` to confirm healthy, then `make restart SERVICE=worker`.

---

**Next.js build fails — missing module**
After adding npm packages: `make restart SERVICE=web`.

---

**asyncpg error in Celery worker**
> `InterfaceError: cannot perform operation: another operation is in progress`

A task is using the async engine. Celery tasks must use their own sync psycopg2 engine with NullPool. Never import `db.py`'s engine in any task file.
