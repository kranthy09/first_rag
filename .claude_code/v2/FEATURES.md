# FEATURES.md — v2

## Phases 1–4 (v1 — COMPLETE)
- Document upload (any file type), Agentset 3-step ingest, status polling
- Sessions grouping documents
- Chat with RAG + citations + full chunk preview
- Markdown + KaTeX rendering in citation modal
- Phase 4 hardening: structlog logging middleware, global error handlers, lifespan validation, Celery on_failure, ErrorBoundary, Skeleton, Toast notifications

---

## Phase 5 — Upload UX + Document Roles ✓

### 5.1 Upload Spinner & Processing State
- Button enters loading state (spinner) during HTTP POST
- After upload resolves: document row shows animated "Indexing…" badge
- Badge clears when status → `indexed` or `error` (SWR polls every 5s while pending/processing)
- No regression: existing Skeleton loading for initial list fetch

### 5.2 File Deduplication
- On file select/drop, call `GET /documents/check?name=<filename>`
- If duplicate: show inline warning below upload zone — "A file named '...' is already uploaded"
- User can still proceed (warning, not block)
- Backend: `GET /documents/check` endpoint — returns `{duplicate: true, doc_id}` or `{duplicate: false}`

### 5.3 Document Role Selection
- Upload form: two-option toggle: **Template** | **Source** (default: Source)
- Role sent as query param: `POST /documents?role=source`
- Document list shows role badge: grey "template" or blue "source"
- Backend: `documents.role` VARCHAR(16) column

### 5.4 MIME Type Normalization Fix
- Root cause: browsers send unreliable MIME types (`application/octet-stream`, `text/plain;charset=UTF-8`)
- Fix: `_normalize_mime(file_name, browser_mime)` — uses file extension as primary source of truth
- Extension map covers 16+ common types (PDF, DOCX, TXT, MD, CSV, XLSX, etc.)
- Eliminates 422 errors from Agentset `/uploads` endpoint

---

## Phase 6 — Analysis Workflows ✓

### 6.1 Analysis Trigger
- Session page: "Run Analysis" button in header
- Modal: select analysis type + confirm (Fit Analysis / Document Generation)
- Both types require ≥1 indexed template + ≥1 indexed source in session
- 4 precise pre-flight error messages (no templates / templates not indexed / no sources / sources not indexed)
- Creates `Analysis` record (status=pending), queues Celery `run_analysis` task
- `useAnalysis` hook: POST create → return immediately with pending analysis
- Chat page polls `GET /sessions/{id}/analyses` every 4s until all analyses are done/error

### 6.2 Fit Analysis Result (`/chat/[id]/analysis/[aid]`)
- Header: analysis type, created timestamp
- Table: one row per source document
  - Columns: Document | Verdict (Fit/Unfit chip) | Score (bar + number) | Reasoning
  - Sorted: Fit first, then by score desc
- Generic — works for any template/source pair (not recruitment-specific)
- Summary: "N fit / M unfit out of X documents"

### 6.3 Document Generation Result View
- Professional document preview with page-chrome header
- Custom ReactMarkdown components: proper typography for h1-h4, tables, code blocks, lists, blockquotes
- "Copy Markdown" button + "Download .md" button
- "Generated Document" badge in toolbar

### 6.4 Analysis Timeline
- Analysis cards appear inline in chat history, sorted chronologically with messages
- Each card shows: status dot (animated while running), type label, timestamp, summary line
- "View Full →" link to full analysis result page
- Chat page polls for active analyses automatically (4s interval)

### 6.5 Technical Fixes in Analysis Pipeline
- Celery `run_analysis` registered in `celery_app.py` include list (was missing → "unregistered task")
- All JSONB UPDATE statements use ORM `update().values()` (avoids `::jsonb` cast parse error)
- `AnalysisOut.session_id: uuid.UUID` (was `str` → Pydantic v2 ValidationError)
- `on_failure` uses ORM update (not raw SQL text)

---

## Phase 7 — Performance & Polish ✓

### Performance (Tier 1 — eliminates 2-3s navigation delay)
- Frontend Dockerfile: production build (`RUN npm run build`, `CMD ["npm", "run", "start"]`)
  - Was: `next dev` (on-demand compilation per route, 2-3s per navigation)
  - Now: `next start` (pre-compiled output, <50ms per navigation)
- Backend: removed `--reload` from uvicorn
  - Was: watchfiles polling on every request (+100-200ms)
  - Now: no polling
- Memory limits raised: `api`, `worker`, `web` → 1g each

### Performance (Tier 2 — back-navigation instant)
- `swr` library added for client-side data fetching
- `documents/page.tsx`: SWR with smart `refreshInterval` (5s only when docs are pending/processing, 0 otherwise)
- `chat/page.tsx`: SWR for sessions + documents with `dedupingInterval`
- Optimistic mutations via `mutate()` for instant UI response on upload/delete

### Performance (Tier 3 — HTTP caching)
- `GET /documents`: `Cache-Control: private, max-age=10`
- `GET /sessions`: `Cache-Control: private, max-age=10`

### Generic Fit Analysis
- Removed recruitment-specific language from `FIT_SYSTEM` prompt
- Templates = source of truth / reference patterns (any domain)
- Sources = documents being evaluated against templates (any domain)
- Generic retrieval queries (requirements/criteria/standards vs content/details/information)

---

## Data Model Summary (v2 complete)

```
Document  +role: 'template'|'source'

Analysis
  id, session_id (uuid FK), type ('fit_analysis'|'doc_generation'),
  status ('pending'|'running'|'done'|'error'),
  result (JSONB: {candidates:[...]} or {content: "..."}),
  error_msg (Text nullable), created_at (timestamptz)
```

---

## Non-Goals (out of scope)
- Multi-user auth / tenancy
- Real-time streaming analysis progress
- Export to PDF/DOCX
- Custom rubrics or scoring weights via UI
- Server-side rendering of chat/analysis pages (client components with SWR)
