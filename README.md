# RAG Portal

Document Q&A portal — upload PDFs, ask questions, get answers with inline citations.

**Stack:** FastAPI · Celery · RabbitMQ · Redis · PostgreSQL 16 · Next.js 14 · Agentset · Docker

---

## Quick Start

```bash
# 1. Clone and enter project
git clone <repo-url> && cd agentset_rag

# 2. Copy environment file and fill in your keys
cp .env.example .env

# 3. Start all services
make up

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
| `OPENAI_API_KEY` | api | `sk-...` | Yes |
| `CELERY_BROKER_URL` | worker, api | `amqp://guest:guest@rabbitmq:5672//` | Yes |
| `CELERY_RESULT_BACKEND` | worker, api | `redis://redis:6379/0` | Yes |
| `REDIS_URL` | api | `redis://redis:6379/0` | Yes |
| `CORS_ORIGINS` | api | `http://localhost:3000` | No |
| `NEXT_PUBLIC_API_URL` | web | `http://localhost:8000` | Yes |

Create `.env` in the project root. The `api`, `worker`, and `web` containers all read from it via Docker Compose.

---

## Architecture

```
Browser
  └─> Next.js (3000)
        └─> FastAPI (8000)
              ├─> PostgreSQL (5432)   ← documents, sessions, messages
              ├─> Redis (6379)        ← Celery result backend
              └─> RabbitMQ (5672)     ← task queue
                    └─> Celery Worker
                          └─> Agentset API  ← ingest + search
```

**Upload flow:** File → POST /documents → DB (bytea) → Celery task → Agentset 3-step ingest → status=indexed

**Chat flow:** Question → POST /sessions/{id}/messages → Agentset search → OpenAI gpt-4o-mini → answer + citations

---

## API Reference

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Service health: db, redis, rabbitmq |
| `POST` | `/documents` | Upload file (multipart/form-data) |
| `GET` | `/documents` | List all documents |
| `GET` | `/documents/{id}` | Single document metadata |
| `GET` | `/documents/{id}/status` | Ingestion status string |
| `DELETE` | `/documents/{id}` | Delete document + Agentset namespace |
| `POST` | `/sessions` | Create session `{name, doc_ids[]}` |
| `GET` | `/sessions` | List all sessions |
| `GET` | `/sessions/{id}` | Session with message history |
| `DELETE` | `/sessions/{id}` | Delete session + messages |
| `POST` | `/sessions/{id}/messages` | Send question `{question}`, get answer + citations |

---

## Makefile Targets

```bash
make up        # docker compose up -d
make down      # docker compose down
make migrate   # alembic upgrade head (runs inside api container)
make logs      # tail api + worker logs
make worker    # tail worker logs only
make shell     # bash shell inside api container
make build     # rebuild images without cache
make restart SERVICE=api   # rebuild + restart one service
make ps        # show running containers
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

## Troubleshooting

**`asyncpg` error in Celery worker**
> `InterfaceError: cannot perform operation: another operation is in progress`

Celery tasks must never use the async engine. The worker uses its own sync psycopg2 engine with NullPool. If you see this, a task is accidentally importing `db.py`'s async engine.

---

**Document stuck in `processing`**

The Celery ingest task may have failed silently. Check Flower at `:5555` for task errors, or run:
```bash
make logs SERVICE=worker
```
If the namespace was already created but the upload failed, the retry will reuse the existing namespace (retry-safe by design).

---

**`Missing required environment variables` on API startup**

The API validates `AGENTSET_API_KEY`, `DATABASE_URL`, and `CELERY_BROKER_URL` on startup and refuses to start if any are missing. Check your `.env` file and restart with `make build`.

---

**RabbitMQ not ready — worker fails to connect**

Docker Compose healthchecks ensure RabbitMQ is ready before the worker starts, but on the first `make up` it can take 10–15 seconds. Run `make ps` to confirm rabbitmq is healthy, then restart the worker: `make restart SERVICE=worker`.

---

**Next.js build fails — missing module**

After adding new npm packages (e.g., katex), rebuild the web image:
```bash
make restart SERVICE=web
```
