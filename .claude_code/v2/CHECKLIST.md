# CHECKLIST.md — v2

> All Phases 5–7 complete and verified.

---

## Phase 5 — Upload UX + Document Roles ✓

### Backend
- [x] Add `role` column to `Document` model (`String(16)`, default `'source'`)
- [x] Alembic migration: `add_document_role`
- [x] `GET /documents/check?name=` endpoint in `documents.py` router (defined BEFORE `/{doc_id}`)
- [x] `document_service.check_duplicate(db, name)` — returns `Document|None`
- [x] `POST /documents` accepts `role` query param (default `source`, validated `^(source|template)$`)
- [x] `DocumentOut` schema includes `role` field
- [x] `_normalize_mime(file_name, browser_mime)` — extension-based MIME normalization fixes 422 errors from Agentset
- [x] `_raise_for_status(resp, step)` — logs Agentset error body before raise

### Frontend
- [x] `DocumentUploadCard`: role toggle (Template / Source), default Source
- [x] `DocumentUploadCard`: duplicate check on file select (call `/documents/check`)
- [x] `DocumentUploadCard`: inline duplicate warning message
- [x] `DocumentUploadCard`: spinner visible during upload POST
- [x] `DocumentTable`: role badge column (grey=template, blue=source)
- [x] `DocumentTable`: animated "Indexing…" pulsing badge while status=pending/processing

---

## Phase 6 — Analysis Workflows ✓

### Backend
- [x] `Analysis` SQLAlchemy model (`analyses` table with JSONB result)
- [x] Alembic migration: `create_analyses_table`
- [x] `AnalysisOut` Pydantic schema — `session_id: uuid.UUID` (not str — avoids Pydantic v2 ValidationError)
- [x] `analysis_service.create_analysis()` — validates 4 error cases (no templates, templates not indexed, no sources, sources not indexed)
- [x] `analysis_service.get_analysis()` — fetch by id
- [x] `analysis_service.list_analyses()` — list for session, ordered by created_at desc
- [x] `POST /sessions/{id}/analyses` router
- [x] `GET /sessions/{id}/analyses` router
- [x] `GET /analyses/{id}` router
- [x] `AnalysisTask` Celery base class with `on_failure` (ORM update, not text())
- [x] `run_analysis` Celery task registered in `celery_app.py` include list
- [x] `fit_analysis` branch: per-source-doc LLM evaluation vs template chunks (generic prompts)
- [x] `doc_generation` branch: merge template structure + source content via LLM
- [x] All JSONB UPDATE statements use ORM `update().values()` — avoids `::` cast syntax error
- [x] LLM returns structured JSON for fit_analysis (parse with try/except fallback)
- [x] LLM returns markdown string for doc_generation

### Frontend
- [x] Session page: "Run Analysis" button in header
- [x] `RunAnalysisModal`: type selector (Fit Analysis / Document Generation) + confirm
- [x] `useAnalysis` hook: POST create → return immediately (page polls listAnalyses for status)
- [x] `/chat/[id]/analysis/[aid]` route + page with polling for pending/running
- [x] `FitAnalysisResult` component: verdict table (Fit/Unfit chip, score bar, reasoning) — "Document" column (generic)
- [x] `DocGenerationResult` component: professional page-chrome preview, custom markdown components, copy + download
- [x] `AnalysisTimelineCard`: inline analysis card in chat timeline with status dot, summary, "View Full →" link
- [x] Analysis cards merged into chat timeline in `chat/[id]/page.tsx` (sorted by created_at)
- [x] Chat page polls `listAnalyses` every 4s while any analysis is pending/running

---

## Phase 7 — Performance & Polish ✓

### Infrastructure
- [x] Frontend Dockerfile: `RUN npm run build` → `CMD ["npm", "run", "start"]` (production, not dev server)
- [x] `docker-compose.yml`: removed `--reload` from uvicorn command
- [x] Memory limits raised: `api`, `worker`, `web` → 1g each (was 512m)

### Backend Caching
- [x] `GET /documents`: `Cache-Control: private, max-age=10` response header
- [x] `GET /sessions`: `Cache-Control: private, max-age=10` response header

### Frontend Caching (SWR)
- [x] `swr@^2.2.5` added to `package.json`
- [x] `documents/page.tsx`: SWR with `refreshInterval` function (polls 5s only while docs are pending/processing)
- [x] `chat/page.tsx`: SWR for sessions (`dedupingInterval: 5000`) + documents (`dedupingInterval: 10000`)
- [x] Optimistic mutations: `mutate(updater, false)` on upload/delete/create for instant UI response

### Analysis Prompts
- [x] `FIT_SYSTEM` prompt made generic: "document analyst", "requirements/criteria/standards/patterns" — works for any doc type (not recruitment-specific)
- [x] Template retrieval query: `"requirements criteria standards patterns rules specifications"`
- [x] Source retrieval query: `"content details information specifications data"`
- [x] User prompt: `"TEMPLATE REQUIREMENTS:"` / `"SOURCE DOCUMENT:"` (not JD/resume)

### UI Polish
- [x] `DocumentSelector` role grouping: Templates section + Sources section with group checkboxes and indeterminate state
- [x] Session list shows `"2 templates, 3 sources · date"` per session
- [x] Assistant message markdown: ReactMarkdown with custom components (table, code, headings, lists, blockquote)
- [x] `DocGenerationResult`: professional document preview with page chrome, custom typography per element type
- [x] `FitAnalysisResult`: generic column labels ("Document" not "Candidate")
- [x] `.gitignore`: comprehensive coverage (node_modules, __pycache__, .next, venv, build artifacts)

---

## Done Criteria — All Phases

- [x] File with duplicate name shows warning before upload
- [x] Uploading file shows spinner; row shows animated "Indexing…" until indexed
- [x] Role badge visible on every document row
- [x] DocumentSelector groups by role with group-level checkboxes
- [x] Running fit_analysis produces generic table: each source doc has verdict, score, reasoning
- [x] Running doc_generation produces formatted markdown document matching template structure
- [x] Analysis results persist and viewable at `/chat/[id]/analysis/[aid]`
- [x] Analysis cards appear inline in chat timeline
- [x] Page navigation is instant (production build, no --reload)
- [x] Back-navigation reuses cached data (SWR deduplicated fetches)
