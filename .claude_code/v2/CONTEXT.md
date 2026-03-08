# CONTEXT.md — v2 (Analysis & Business Logic)

> Extends v1/CONTEXT.md. Read v1/CONTEXT.md first for base architecture.
> This file covers v2-specific additions: document roles, analysis workflows, performance, and key bug fixes.

---

## 1. Project Summary

RAG portal that lets users upload documents with roles, chat with them, and run structured AI analyses. Templates define reference patterns; sources are evaluated or used as input content.

v2 adds: document roles, MIME normalization, analysis workflows (fit + doc_generation), analysis timeline in chat, SWR caching, production build, generic LLM prompts.

---

## 2. Tech Stack (unchanged from v1)

| Layer | Technology |
|---|---|
| API | FastAPI, asyncpg, SQLAlchemy async |
| Tasks | Celery + RabbitMQ, psycopg2 + NullPool (sync only) |
| Vector | Agentset API |
| LLM | OpenAI gpt-4o-mini |
| Frontend | Next.js 14, Tailwind, TypeScript, SWR |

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
| `template` | Reference / pattern / requirements document | Requirements doc, FRD template, rubric, policy |
| `source` | Working / raw document to be evaluated or used | Meeting notes, raw info, candidate documents |

Default: `source`. User selects role at upload time via toggle.

---

## 5. Analysis Types

Both analysis types are **generic** — they work for any document domain, not just HR.

### 5.1 `fit_analysis`
- **Templates**: Define requirements, criteria, standards, or reference patterns
- **Sources**: Documents to be evaluated against the template requirements
- **LLM prompt**: Generic "document analyst" — evaluates fit based on requirements
- **Result shape**:
```json
{
  "candidates": [
    {
      "name": "report.pdf",
      "doc_id": 3,
      "verdict": "fit",
      "score": 82,
      "reasoning": "Covers all required sections. Missing risk assessment."
    }
  ]
}
```

### 5.2 `doc_generation`
- **Templates**: Provide structure, format, headings, outline
- **Sources**: Provide raw content, details, information to fill in
- **LLM prompt**: Technical writer — generates document matching template structure
- **Result shape**:
```json
{
  "content": "# Project Brief\n\n## 1. Overview\n..."
}
```

---

## 6. API Endpoints (v2 additions)

```
GET    /documents/check?name={filename}  # dupe check — MUST be before /{doc_id}
POST   /documents?role=source|template   # role param added

POST   /sessions/{id}/analyses           # create + queue analysis
  body: { type: "fit_analysis"|"doc_generation" }
  validation: ≥1 indexed template + ≥1 indexed source (4 error cases)

GET    /sessions/{id}/analyses           # list analyses for session
GET    /analyses/{id}                    # get single analysis (poll for result)
```

**Cache headers on list endpoints:**
- `GET /documents` → `Cache-Control: private, max-age=10`
- `GET /sessions` → `Cache-Control: private, max-age=10`

---

## 7. Analysis Pre-flight Validation (4 error cases)

```python
all_templates = [d for d in docs if d.role == "template"]
all_sources   = [d for d in docs if d.role == "source"]
templates     = [d for d in all_templates if d.status == "indexed"]
sources       = [d for d in all_sources if d.status == "indexed"]

if not all_templates: raise HTTPException(422, "This session has no template documents...")
if not templates:     raise HTTPException(422, f"Template documents not indexed yet: {[d.name...]}")
if not all_sources:   raise HTTPException(422, "This session has no source documents...")
if not sources:       raise HTTPException(422, f"Source documents not indexed yet: {[d.name...]}")
```

---

## 8. Celery Analysis Task — Critical Patterns

### Task Registration
```python
# celery_app.py — BOTH modules required
include=["app.tasks.ingest", "app.tasks.analysis"]
```
Missing → "Received unregistered task of type 'app.tasks.analysis.run_analysis'" — task silently discarded.

### JSONB Updates — Use ORM, Not text()
```python
# WRONG — causes "syntax error at ':'" from SQLAlchemy bind-param parser:
db.execute(text("UPDATE analyses SET result=:r::jsonb WHERE id=:id"), ...)

# CORRECT — ORM handles JSONB serialization from Python dict:
from sqlalchemy import update
db.execute(
    update(AnalysisModel)
    .where(AnalysisModel.id == analysis_id)
    .values(status="done", result=result_dict)
)
db.commit()
```

---

## 9. Pydantic Schema — UUID Field

```python
# WRONG — Pydantic v2 rejects UUID object with "Input should be a valid string":
class AnalysisOut(BaseModel):
    session_id: str

# CORRECT:
import uuid
class AnalysisOut(BaseModel):
    session_id: uuid.UUID
```
Frontend receives it as string via JSON serialization — TypeScript type stays `string`.

---

## 10. Frontend Architecture (v2)

### Timeline Merge Pattern
```typescript
// chat/[id]/page.tsx
type TimelineItem =
  | { kind: "message"; data: Message }
  | { kind: "analysis"; data: Analysis };

function buildTimeline(messages: Message[], analyses: Analysis[]): TimelineItem[] {
  return [
    ...messages.map(m => ({ kind: "message" as const, data: m })),
    ...analyses.map(a => ({ kind: "analysis" as const, data: a })),
  ].sort((a, b) =>
    new Date(a.data.created_at).getTime() - new Date(b.data.created_at).getTime()
  );
}
```

### SWR Pattern
```typescript
// Conditional poll: active only when data has pending/processing items
const { data, mutate } = useSWR("documents", listDocuments, {
  refreshInterval: (data) =>
    data?.some(d => d.status === "pending" || d.status === "processing") ? 5000 : 0,
  dedupingInterval: 2000,
});

// Optimistic update after mutation:
mutate((prev = []) => [newDoc, ...prev], false); // false = don't revalidate yet
setTimeout(() => mutate(), 2000);               // revalidate after short delay
```

### useAnalysis Hook (simplified in v2)
```typescript
// Returns created analysis immediately (status=pending).
// Page's own listAnalyses polling handles status updates.
const run = async (sessionId, type): Promise<Analysis> => {
  const created = await createAnalysis(sessionId, type);
  return created;  // caller adds to analyses state; polling picks up from there
};
```

---

## 11. Frontend Routes (v2)

| Route | Component | Purpose |
|---|---|---|
| `/documents` | `DocumentsPage` | Upload (role + dupe check), SWR list |
| `/chat` | `ChatPage` | SWR session list with template+source counts |
| `/chat/[id]` | `ChatSessionPage` | Chat + analyses merged timeline |
| `/chat/[id]/analysis/[aid]` | `AnalysisResultPage` | Full analysis result, auto-polls pending/running |

---

## 12. Naming Collision Blacklist (inherited from v1)

- Never import `Session` ORM model without aliasing: `from app.models.session import Session as SessionModel`
- Never use `timeout=` in `aio_pika.connect_robust`; use `connection_timeout=`
- Celery tasks: no `asyncio.run()`, no `AsyncSession`
- Alembic env.py: use psycopg2 URL, not asyncpg
- Never use `text()` DML for JSONB updates; use ORM `update().values()`
