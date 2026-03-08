# CONTEXT.md — v2 (Analysis & Business Logic)

## 1. Project Summary

RAG portal that lets users upload documents, chat with them, and run structured AI analyses.
v2 adds: document roles, file deduplication, upload progress UX, and two analysis workflows.

---

## 2. Tech Stack (unchanged from v1)

| Layer | Technology |
|---|---|
| API | FastAPI, asyncpg, SQLAlchemy async |
| Tasks | Celery + Redis, psycopg2 + NullPool (sync only) |
| Vector | Agentset API |
| LLM | OpenAI gpt-4o-mini |
| Frontend | Next.js 14, Tailwind, TypeScript |

---

## 3. Database Schema (v2 additions)

### `documents` table — add `role` column
```sql
ALTER TABLE documents ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'source';
-- allowed values: 'template' | 'source'
```

### `analyses` table — new
```sql
CREATE TABLE analyses (
  id         SERIAL PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  type       VARCHAR(32) NOT NULL,   -- 'fit_analysis' | 'doc_generation'
  status     VARCHAR(16) NOT NULL DEFAULT 'pending',  -- pending|running|done|error
  result     JSONB,
  error_msg  TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 4. Document Roles

Every document has a `role`:

| Role | Description | Examples |
|---|---|---|
| `template` | Reference / pattern document | Job description, FRD template, rubric |
| `source` | Working / raw document | Resumes, meeting notes, raw info files |

Default: `source`. User selects role at upload time via a toggle in the UI.

---

## 5. Analysis Types

### 5.1 `fit_analysis` (HR Use Case)
- **Templates**: Job description(s)
- **Sources**: Candidate resumes
- **Process**:
  1. For each source doc (resume), retrieve chunks
  2. Retrieve template chunks (JD requirements)
  3. LLM prompt: compare candidate against JD → verdict + score + reasoning
- **Result shape**:
```json
{
  "candidates": [
    {
      "name": "Jane Doe",
      "doc_id": 3,
      "verdict": "fit",
      "score": 82,
      "reasoning": "Strong Python, 4 yrs backend. Missing Kubernetes experience."
    }
  ]
}
```

### 5.2 `doc_generation` (Developer Use Case)
- **Templates**: FRD template, established pattern doc
- **Sources**: Raw info files, meeting notes, discussion docs
- **Process**:
  1. Retrieve all template chunks (structure, headings, format)
  2. Retrieve all source chunks (raw content to fill in)
  3. LLM prompt: generate document matching template structure using source content
- **Result shape**:
```json
{
  "content": "# Functional Requirement Document\n\n## 1. Overview\n..."
}
```

---

## 6. API Endpoints (v2 additions)

```
POST   /documents                        # unchanged, now accepts ?role=source|template
GET    /documents                        # unchanged, returns role field
GET    /documents/check?name={filename}  # NEW: 409 if name exists, 200 if free

POST   /sessions/{id}/analyses           # create + queue analysis
  body: { type: "fit_analysis"|"doc_generation" }
  response: { id, status: "pending", ... }

GET    /sessions/{id}/analyses           # list analyses for session
GET    /analyses/{id}                    # get single analysis (poll for result)
```

---

## 7. Upload UX Rules

1. **Duplicate check**: Before upload, `GET /documents/check?name=<filename>`. If 409 → show inline warning "File already uploaded" — do not block user but warn.
2. **Spinner during upload**: Button shows spinner while HTTP POST is in flight.
3. **Background processing indicator**: After upload succeeds, show a pulsing "Indexing…" chip on the document row until `status` becomes `indexed` or `error`.

---

## 8. Celery Task: `run_analysis`

```python
# app/tasks/analysis.py
@celery_app.task(bind=True, base=AnalysisTask, max_retries=2)
def run_analysis(self, analysis_id: int): ...
```

- Uses sync SQLAlchemy + psycopg2 (same pattern as `ingest_document`)
- Updates `analyses.status` → `running` on start, `done`/`error` on finish
- `on_failure`: sets `status=error`, writes `error_msg`

---

## 9. LLM Prompts

### fit_analysis system prompt
```
You are a recruitment analyst. Given a job description and a candidate resume,
evaluate fit strictly against the JD requirements.
Return JSON only: {"verdict":"fit"|"unfit","score":0-100,"reasoning":"<2-3 sentences>"}
```

### doc_generation system prompt
```
You are a technical writer. Given template documents (showing structure and format)
and source documents (raw content), produce a complete document that follows the
template structure exactly, populated with content from the source documents.
Return the full document as markdown.
```

---

## 10. Frontend Routes (v2)

| Route | Component | Purpose |
|---|---|---|
| `/documents` | `DocumentsPage` | Upload (with role + dupe check), list |
| `/sessions/[id]` | `SessionPage` | Chat + "Run Analysis" panel |
| `/sessions/[id]/analysis/[aid]` | `AnalysisPage` | View analysis result |

---

## 11. Naming Collision Blacklist (inherited from v1)

- Never import `Session` ORM model without aliasing: `from app.models.session import Session as SessionModel`
- Never use `timeout=` in `aio_pika.connect_robust`; use `connection_timeout=`
- Celery tasks: no `asyncio.run()`, no `AsyncSession`
- Alembic env.py: use psycopg2 URL, not asyncpg
