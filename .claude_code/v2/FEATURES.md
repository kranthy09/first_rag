# FEATURES.md — v2

## Phases 1–3 (v1 — COMPLETE)
- Document upload, Agentset ingest, status polling
- Sessions grouping documents
- Chat with RAG + citations + full chunk preview
- Markdown + KaTeX rendering in citation modal
- Phase 4 hardening: logging middleware, error handlers, lifespan validation, Celery on_failure, ErrorBoundary, Skeleton, useToast

---

## Phase 5 — Upload UX + Document Roles

### 5.1 Upload Spinner & Processing State
- Button enters loading state (spinner) during HTTP POST
- After upload resolves: document row shows pulsing "Indexing…" badge
- Badge clears when status → `indexed` or `error` (5s poll)
- No regression: existing Skeleton loading for initial list fetch

### 5.2 File Deduplication
- On file select/drop, call `GET /documents/check?name=<filename>`
- If duplicate: show inline warning chip below upload zone — "A file named '...' is already uploaded"
- User can still proceed (warning, not block)
- Backend: new `GET /documents/check` endpoint — 409 with `{duplicate: true, doc_id}` if name exists, 200 if free

### 5.3 Document Role Selection
- Upload form adds a two-option toggle: **Template** | **Source** (default: Source)
- Role is sent as query param: `POST /documents?role=source`
- Document list shows role badge: grey "Template" or blue "Source"
- Backend: `documents.role` VARCHAR(16) column; migration required

---

## Phase 6 — Analysis Workflows

### 6.1 Analysis Trigger
- Session page gains "Run Analysis" button
- Modal: select analysis type + confirm
  - **Fit Analysis** — requires ≥1 template + ≥1 source in session
  - **Document Generation** — requires ≥1 template + ≥1 source in session
- Creates `Analysis` record (status=pending), queues Celery task
- UI polls GET /analyses/{id} every 4s until done/error

### 6.2 Fit Analysis Result View (`/sessions/[id]/analysis/[aid]`)
- Header: analysis type, created timestamp
- Table: one row per source document (candidate/resume)
  - Columns: Name | Verdict (Fit / Unfit chip) | Score (0-100) | Reasoning
  - Sorted: Fit first, then by score desc
- Template docs used shown as reference list

### 6.3 Document Generation Result View
- Rendered markdown output (uses existing ReactMarkdown + KaTeX stack)
- "Copy to clipboard" button
- "Download as .md" button
- Template used shown as reference

---

## Data Model Summary (v2)

```
Document  +role: 'template'|'source'

Analysis
  id, session_id (FK), type, status, result (JSONB), error_msg, created_at
```

---

## Non-Goals (out of scope for v2)
- Multi-user auth / tenancy
- Real-time streaming analysis progress
- Export to PDF/DOCX
- Custom rubrics or scoring weights via UI
