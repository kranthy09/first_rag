# Feedback.md — Error Retrospective & Specification Gap Analysis

> Purpose: Reverse-engineer every error encountered during Phases 1–3 to identify
> where the specification documents (CONTEXT.md, FEATURES.md, REQUEST.md, CHECKLIST.md)
> were incomplete, incorrect, or ambiguous. Use this to write better specs next time.

---

## Error Index

| # | Error | File(s) Affected | Severity |
|---|-------|-----------------|----------|
| 1 | Frontend build context missing at `make up` | `docker-compose.yml` | High — blocks startup |
| 2 | Alembic migration fails — asyncpg incompatible | `alembic/env.py` | High — blocks migrations |
| 3 | Celery task crashes — asyncpg event loop isolation | `tasks/ingest.py` | Critical — blocks ingestion |
| 4 | Agentset API 405 — all endpoints wrong | `clients/agentset.py`, `tasks/ingest.py` | Critical — blocks core feature |
| 5 | Celery retry — namespace slug 409 collision | `tasks/ingest.py` | High — breaks retry safety |
| 6 | `Session` model shadows SQLAlchemy `Session` class | `services/chat_service.py` | Medium — silent wrong behavior |
| 7 | `aio_pika` wrong kwarg — `timeout` vs `connection_timeout` | `routers/health.py` | Low — health check misleading |

---

## Error 1 — Frontend Build Context Missing at `make up`

### What was given (spec)?
```
# REQUEST.md Phase 1:
web (placeholder node:20-alpine — just keep container running)
```

### What was built?
`docker-compose.yml` had:
```yaml
web:
  build: ./frontend
  ports: ["3000:3000"]
```
No `./frontend` directory existed. Docker failed with:
```
unable to prepare context: path "frontend" not found
```

### Issue and Solution
`build: ./frontend` requires a real directory with a `Dockerfile`. The spec said
"placeholder node:20-alpine" which implies a pre-built image, not a custom build.
Either the compose should have used `image: node:20-alpine` with a `command: sleep infinity`,
OR a real frontend scaffold should have been generated in Phase 1.

Since Phase 3 requires a full Next.js frontend, the better fix was to scaffold the
full frontend directory immediately with a working Dockerfile, package.json, and
Next.js app structure.

### Where is the gap?
The spec was internally inconsistent:
- Phase 1 says "placeholder" (implies `image:`)
- Phase 3 says full Next.js app (implies `build: ./frontend`)
- `CONTEXT.md` Section 8 lists `web: build: ./frontend` in the services map

**The spec defined the compose service as a build context but asked for a placeholder
image in Phase 1. These two directives cannot both be satisfied simultaneously.**

### How to close the gap
Add to REQUEST.md Phase 1:
```
IMPORTANT: The 'web' service uses build: ./frontend. Generate a minimal
Next.js scaffold (package.json, Dockerfile, next.config.js, src/app/page.tsx)
so the compose build context exists from Phase 1, even if pages are placeholders.
```

---

## Error 2 — Alembic Migration Fails: asyncpg Not Compatible

### What was given (spec)?
```
# CONTEXT.md Section 4:
DATABASE_URL: postgresql+asyncpg://user:pass@postgres:5432/ragdb

# REQUEST.md Phase 1:
backend/alembic/ (init + first migration)
SQLAlchemy async engine + session factory
```

### What was built?
`alembic/env.py` was generated using the async engine with the asyncpg URL directly:
```python
connectable = engine  # the same async engine from db.py
with connectable.connect() as connection:
    context.configure(connection=connection, ...)
```

This produced:
```
sqlalchemy.exc.InvalidRequestError: The asyncio extension requires an async driver
to be used. Use the asyncio.run() function or an asyncio event loop to run
migrations.
```

### Issue and Solution
Alembic's `run_migrations_online()` is synchronous. It cannot use an asyncpg
(async-only) connection. Two separate drivers are needed:
- **App layer (FastAPI):** `postgresql+asyncpg://` (async, for `await db.execute()`)
- **Migration layer (Alembic):** `postgresql://` with `psycopg2` (sync)

Fix: Replace URL scheme in `env.py` and use `create_engine` (sync):
```python
sync_url = settings.DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")
connectable = create_engine(sync_url, poolclass=NullPool)
```
Also requires `psycopg2-binary` in `requirements.txt`.

### Where is the gap?
The spec specified only ONE `DATABASE_URL` with scheme `postgresql+asyncpg://`.
It never mentioned that Alembic requires a DIFFERENT driver. Any code generator
that faithfully implements "use DATABASE_URL for everything" will reproduce this bug.

**The spec silently assumed the reader knows that Alembic needs psycopg2.
This is implicit tribal knowledge, not documented behavior.**

### How to close the gap
Add to CONTEXT.md or REQUEST.md Phase 1:
```
DATABASE DRIVER SPLIT (critical):
  FastAPI / SQLAlchemy async layer: postgresql+asyncpg://  (async)
  Alembic migrations:               postgresql://          (sync, psycopg2)

alembic/env.py MUST NOT reuse the async engine. It must create a fresh sync
engine by replacing the URL scheme and using poolclass=NullPool.
requirements.txt must include BOTH asyncpg AND psycopg2-binary.
```

---

## Error 3 — Celery Task Crashes: asyncpg Event Loop Isolation

### What was given (spec)?
```
# REQUEST.md Phase 1 (Celery task):
1. Load document from DB (sync SQLAlchemy session for Celery)
```

### What was built?
Despite the phrase "sync SQLAlchemy session", the generated `ingest.py` used
`asyncio.run()` wrapping the same async engine from `db.py`:
```python
async def _ingest(doc_id):
    async with AsyncSession(engine) as db:
        ...
asyncio.run(_ingest(doc_id))
```

This produced:
```
asyncpg.exceptions._base.InterfaceError: cannot perform operation:
another operation is in progress
```
or pool/event-loop mismatch errors on every invocation.

### Root Cause
asyncpg connections are bound to the event loop they were created on.
The SQLAlchemy async engine creates connections during pool initialization.
Celery tasks run in a thread pool without a persistent event loop.
Each `asyncio.run()` creates a NEW event loop, making pooled connections stale
and incompatible. The engine cannot be safely shared across event loops.

### Issue and Solution
The Celery task must be **entirely synchronous** — no `asyncio.run()`, no async engine:
- Use `create_engine(sync_url, poolclass=NullPool)` with psycopg2 (same URL swap as Alembic)
- Use `sqlalchemy.orm.Session` (sync), not `AsyncSession`
- Use `httpx` sync client (not `async with httpx.AsyncClient`)
- Use `NullPool` to prevent connection pooling across task invocations

### Where is the gap?
The spec said "sync SQLAlchemy session for Celery" but:
1. Did not say "do NOT use asyncio.run() under any circumstances"
2. Did not say "create a separate sync engine with psycopg2, NOT the app's async engine"
3. Did not mention that httpx must also be used in sync mode
4. Did not explain WHY async fails in Celery (event loop isolation)

The single phrase "sync SQLAlchemy session" is insufficient. It suggests the session
type but not the entire execution model. Code generators default to the dominant
pattern in the codebase (async), then wrap it in `asyncio.run()` — which breaks.

### How to close the gap
Add a dedicated section in CONTEXT.md:
```
CELERY TASK EXECUTION MODEL (critical — do not deviate):
  Celery workers run in threads without a persistent asyncio event loop.
  asyncpg connections cannot be shared across asyncio.run() calls.

  ALL Celery task code MUST be:
  - Fully synchronous (no async def, no await, no asyncio.run())
  - Use its own sync engine: create_engine(SYNC_URL, poolclass=NullPool)
    where SYNC_URL = DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")
  - Use httpx sync client (httpx.get / httpx.post), NOT httpx.AsyncClient
  - Use sqlalchemy.orm.Session (sync), NOT AsyncSession
  - NullPool required: prevents connection reuse across task invocations

  Do NOT import or reuse db.py's async engine in any Celery task.
```

---

## Error 4 — Agentset API: All Endpoints Wrong (405 Method Not Allowed)

### What was given (spec)?
```
# CONTEXT.md Section 5 — Agentset Client Contract:
POST /namespaces          body: { name: f"doc_{doc_id}" }
POST /namespaces/{id}/ingest   multipart: { file: (filename, bytes) }
GET  /namespaces/{id}          returns: status ("processing"|"indexed"|"error")
POST /namespaces/{id}/retrieve body: { query, topK }
DELETE /namespaces/{id}

# FEATURES.md Section 5:
POST /namespaces
POST /namespaces/{id}/ingest
GET  /namespaces/{id}/status
POST /namespaces/{id}/retrieve
DELETE /namespaces/{id}
```

### What was built?
The generated `agentset.py` used the spec endpoints verbatim.
First API call in production returned:
```
httpx.HTTPStatusError: Client error '405 Method Not Allowed'
for url: https://api.agentset.ai/v1/namespaces
```

### Actual Agentset API (verified from live documentation)

| Spec Endpoint | Actual Endpoint | Difference |
|---|---|---|
| `POST /namespaces` | `POST /v1/namespace` | Singular; requires `slug` field too |
| `POST /namespaces/{id}/ingest` | 3-step: `/uploads` → S3 PUT → `/ingest-jobs` | Completely different flow |
| `GET /namespaces/{id}` (status) | `GET /v1/namespace/{id}/ingest-jobs/{job_id}` | Polls job, not namespace |
| `POST /namespaces/{id}/retrieve` | `POST /v1/namespace/{id}/search` | Different path and name |
| `DELETE /namespaces/{id}` | `DELETE /v1/namespace/{id}` | Singular only |

Additional field-level errors:
- Create namespace: spec omitted required `slug` field
- Ingest job payload: spec used `"fileKey"` — actual field is `"key"`
- Response shape: `resp.json()["data"]` wrapping not mentioned anywhere in spec

### 3-Step Upload Flow (not mentioned in spec at all)
```
Step 1: POST /v1/namespace/{id}/uploads
        body: { fileName, contentType, fileSize }
        returns: { url: <presigned S3 URL>, key: <file key> }

Step 2: PUT <presigned S3 URL>
        body: raw file bytes
        headers: { Content-Type: <mime> }
        NO auth header — this goes directly to S3

Step 3: POST /v1/namespace/{id}/ingest-jobs
        body: { payload: { type: "MANAGED_FILE", key: <key>, fileName } }
        returns: { id: <job_id> }

Step 4: Poll GET /v1/namespace/{id}/ingest-jobs/{job_id}
        until status in { COMPLETED, FAILED, CANCELLED }
```

### Where is the gap?
**The spec invented API endpoints without verifying them against the actual Agentset API.**
Every single endpoint path, method, and payload field was wrong. This is the most
severe gap in the entire specification because it cannot be fixed by the code generator
— only by having accurate source documentation.

This happens when specifications are written from memory, assumptions, or generic
REST patterns ("probably /namespaces with a POST") rather than from the actual API docs.

### How to close the gap
1. **Never document third-party API contracts from memory.** Always verify against live docs.
2. Add a rule to CONTEXT.md:
```
EXTERNAL API CONTRACTS:
  All Agentset API endpoints, request bodies, response shapes, and field names
  MUST be copied verbatim from https://docs.agentset.ai before code generation.
  Do not infer or guess endpoint paths. Verify with a test call if possible.

  If the API uses presigned URLs, multi-step flows, or job-based polling,
  document every step explicitly with request/response examples.
```
3. Include an actual verified API example per method in CONTEXT.md:
```python
# Verified: POST /v1/namespace
# Required fields: name (str), slug (str, lowercase alphanumeric + hyphens)
# Response: { data: { id: str, ... } }
```

---

## Error 5 — Celery Retry: Namespace Slug Collision (409 Conflict)

### What was given (spec)?
```
# REQUEST.md Phase 1:
On any exception: UPDATE document status=error. Retry max 3 times.

# CHECKLIST.md:
Retry: max_retries=3, countdown=5
```

### What was built?
The retry logic unconditionally attempted to create a new namespace on every attempt:
```python
# Attempt 1: creates namespace doc-42
namespace_id = agentset.create_namespace(doc_id)  # succeeds
# ... upload fails ...
# Attempt 2: tries to create namespace doc-42 again
namespace_id = agentset.create_namespace(doc_id)  # 409 Conflict — slug already exists
```

### Issue and Solution
Celery retries replay the task from the beginning. Any non-idempotent operation
(like creating a uniquely-named resource) will fail on retry if it already succeeded
on a previous attempt.

Fix:
1. Save `namespace_id` to the DB immediately after namespace creation (before upload)
2. On task start, read `existing_namespace_id` from the document row
3. If already set, skip namespace creation and reuse the existing one

```python
# Session 1: load doc, read existing_namespace_id
existing_namespace_id = doc.agentset_namespace_id

if existing_namespace_id:
    namespace_id = existing_namespace_id  # reuse — skip creation
else:
    namespace_id = create_namespace(doc_id)
    # Save immediately — before any upload attempt
    save_namespace_id_to_db(doc_id, namespace_id)
```

### Where is the gap?
The spec mentioned retry but said nothing about idempotency. It did not distinguish
between operations that are safe to repeat (file upload to S3 — yes, presigned URL changes)
and operations that are NOT safe to repeat (create namespace with unique slug — no).

**Specifying "retry 3 times" without specifying "these operations must be idempotent"
produces retry logic that can corrupt state or throw avoidable 409 errors.**

### How to close the gap
Add to REQUEST.md Phase 1 (Celery task spec):
```
RETRY IDEMPOTENCY REQUIREMENTS:
  Celery retries replay the task from the beginning. Design for this:

  - Namespace creation is NOT idempotent (slug collision on retry).
    After creating a namespace, immediately persist namespace_id to the document row.
    On task entry, check if agentset_namespace_id is already set — if yes, skip creation.

  - File upload IS re-runnable (new presigned URL each time).

  - Ingest job creation IS re-runnable (creates new job — old one may still run).

  The task must be safe to run multiple times without producing duplicate namespaces
  or 409 errors.
```

---

## Error 6 — `Session` Model Shadows SQLAlchemy's `Session` Class

### What was given (spec)?
```
# REQUEST.md Phase 1 (models):
Session: id (uuid), name, doc_ids (ARRAY Integer), created_at, updated_at

# CONTEXT.md Section 6:
sessions table: id (uuid), name, doc_ids (int[]), ...
```

### What was built?
`app/models/session.py` defines:
```python
class Session(Base):
    __tablename__ = "sessions"
    ...
```

`app/services/chat_service.py` imports:
```python
from app.models.session import Session   # ORM model
from sqlalchemy.orm import Session       # NEVER imported, but this name is used
                                         # by SQLAlchemy internally
```

The ORM model name `Session` collides with SQLAlchemy's own `sqlalchemy.orm.Session`
class. In `chat_service.py`, doing `select(Session)` queries the ORM model correctly,
but the name collision causes confusion, linter warnings, and risk of silent bugs if
`from sqlalchemy.orm import Session` is ever needed in the same file.

### Issue and Solution
Alias the import:
```python
from app.models.session import Session as SessionModel
# Use SessionModel everywhere in the service
```

### Where is the gap?
The spec named the ORM model `Session` — the same name as one of SQLAlchemy's most
frequently used classes (`sqlalchemy.orm.Session`). This is a predictable naming
collision in any SQLAlchemy project.

**Using reserved or framework-common names for domain models is a specification error.**
Common collisions in SQLAlchemy/FastAPI projects: `Session`, `Request`, `Response`,
`Query`, `Base`, `Model`.

### How to close the gap
Add to CONTEXT.md coding conventions:
```
MODEL NAMING — avoid collisions with framework internals:
  Do NOT name ORM models: Session, Request, Response, Query, Base, Model.
  These names conflict with SQLAlchemy (Session, Query), FastAPI (Request, Response),
  or SQLAlchemy's declarative base (Base, Model).

  Prefer: ChatSession, UserSession, AppSession for the sessions model.
  Or: always alias conflicting imports → `from app.models.session import Session as SessionModel`
  Document the alias convention in this file so all generators follow it.
```

---

## Error 7 — aio_pika Wrong Kwarg: `timeout` vs `connection_timeout`

### What was given (spec)?
```
# REQUEST.md Phase 1:
HEALTH ROUTE: GET /health returning {status, db, redis, rabbitmq} async checks.
```
No specific implementation detail about RabbitMQ health check method was given.

### What was built?
```python
connection = await aio_pika.connect_robust(
    settings.CELERY_BROKER_URL, timeout=3
)
```

The `timeout` parameter in `aio_pika.connect_robust()` controls the **reconnect interval**,
not the initial connection timeout. The connection timeout kwarg is `connection_timeout`.
With `timeout=3`, a failed RabbitMQ check would hang for the default connection timeout
(often 30s+) rather than failing fast at 3 seconds.

### Issue and Solution
```python
# Wrong:  timeout=3       (reconnect interval — not what we want)
# Correct: connection_timeout=3  (initial TCP connect timeout)
connection = await aio_pika.connect_robust(
    settings.CELERY_BROKER_URL, connection_timeout=3
)
```

### Where is the gap?
The spec didn't specify how to implement the RabbitMQ health check beyond "async checks."
The code generator picked a plausible-looking kwarg (`timeout`) that happens to mean
something different in this library.

**Library-specific API details are a common source of hard-to-spot bugs when specs
only describe intent ("connect with a 3-second timeout") without specifying the
exact implementation.**

### How to close the gap
Either:
1. Provide the exact implementation snippet in the spec, or
2. Reference the library documentation: "See aio_pika.connect_robust() docs for
   correct timeout kwarg (`connection_timeout`, not `timeout`)"

Add to REQUEST.md Phase 1:
```
HEALTH CHECK — RabbitMQ:
  Use aio_pika.connect_robust(url, connection_timeout=3) — note: connection_timeout,
  NOT timeout. The timeout kwarg in aio_pika controls reconnect interval, not
  initial connection timeout.
```

---

## Summary: Specification Gap Taxonomy

The errors fall into four categories. Each has a fix strategy:

### Category A — Missing Runtime Environment Constraints

**Errors:** 2 (asyncpg/Alembic), 3 (asyncpg/Celery)

The spec described WHAT to build (async DB, Celery tasks) but not the constraints
imposed by the runtime environment (Alembic is synchronous, Celery threads have no
event loop). The code generator filled in details using the dominant pattern (async),
which was correct for FastAPI but wrong for Alembic and Celery.

**Fix strategy:** For every component, explicitly state its execution model:
- FastAPI handlers: async, uses asyncpg
- Alembic env.py: sync, uses psycopg2
- Celery tasks: sync, uses psycopg2 with NullPool, no asyncio

---

### Category B — Unverified Third-Party API Contract

**Error:** 4 (Agentset endpoints)

The spec documented an external API from memory/inference rather than from verified
documentation. Every path, payload field, and response shape was wrong.

**Fix strategy:** Never write third-party API contracts in spec documents without:
1. Copy-pasting from official documentation
2. Verifying with a test call
3. Including actual request/response JSON examples

---

### Category C — Missing Retry / Idempotency Semantics

**Error:** 5 (namespace 409 on retry)

The spec specified retry behavior without specifying idempotency requirements.
"Retry 3 times" implies the task body is safe to re-run, which is not always true.

**Fix strategy:** For every Celery task, document:
- Which operations are idempotent (safe to repeat)
- Which operations are NOT idempotent and must be guarded
- How intermediate state should be persisted to make retries safe

---

### Category D — Framework Naming Collisions and Library API Details

**Errors:** 6 (Session name), 7 (aio_pika kwarg)

These are small but predictable mistakes: using a name that collides with a
framework-internal name, or using a plausible-but-wrong library kwarg.

**Fix strategy:**
- Maintain a blacklist of forbidden ORM model names in CONTEXT.md
- For any library with non-obvious APIs (aio_pika, asyncpg, Celery), provide
  exact usage snippets rather than descriptions

---

## Recommended Additions to Specification Documents

### CONTEXT.md additions

1. **Driver split table** (Section 4 or new Section 10):
   ```
   Component     | DB Driver  | Engine Type | Pool
   FastAPI       | asyncpg    | AsyncEngine | pool_size=10
   Alembic       | psycopg2   | sync engine | NullPool
   Celery tasks  | psycopg2   | sync engine | NullPool
   ```

2. **Celery execution model** (new Section 11):
   Full sync-only mandate with rationale (event loop isolation).

3. **ORM model name blacklist** (Section 9):
   Do not use: Session, Request, Response, Query, Base, Model.

4. **External API verification mandate** (Section 5):
   All Agentset endpoints must be verified against live docs. Include verified
   request/response examples.

### REQUEST.md additions

1. **Phase 1 — Alembic note:** Specify dual-driver setup explicitly.
2. **Phase 1 — Celery task:** Replace "sync SQLAlchemy session" with full sync-only mandate.
3. **Phase 1 — Celery task:** Add idempotency requirements for namespace creation.
4. **Phase 1 — Health check:** Specify `connection_timeout=3` kwarg for aio_pika.
5. **Phase 1 — Frontend scaffold:** Require minimal Next.js scaffold in Phase 1 to satisfy the build context.

### FEATURES.md additions

1. **Section 5 — Agentset Integration Points:** Replace invented endpoints with verified ones.
2. **Section 4 — Async Task Pipeline:** Add note about sync-only Celery execution model.

---

## Overall Gap Principle

> **The gap between planning and practical code generation closes when specs describe
> execution environment constraints, not just functional intent.**
>
> Functional intent (what to build) is easy to specify and easy to implement.
> Execution environment constraints (how the runtime works, what is compatible with what)
> are harder to discover and are where generation fails. Every framework boundary —
> FastAPI ↔ Celery, SQLAlchemy async ↔ Alembic sync, retry ↔ idempotency —
> is a potential failure point if the spec does not explicitly address it.
>
> Third-party API contracts must be treated as ground truth, not as assumptions.
> Verify before specifying. Never document what you think the API looks like.
