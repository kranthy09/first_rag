# CHECKLIST.md — v2

## Phase 5 — Upload UX + Document Roles

### Backend
- [ ] Add `role` column to `Document` model (`String(16)`, default `'source'`)
- [ ] Alembic migration: `add_document_role`
- [ ] `GET /documents/check?name=` endpoint in `documents.py` router
- [ ] `document_service.check_duplicate(db, name)` — returns `Document|None`
- [ ] `POST /documents` accepts `role` query param (default `source`)
- [ ] `DocumentOut` schema includes `role` field

### Frontend
- [ ] `DocumentUploadCard`: role toggle (Template / Source)
- [ ] `DocumentUploadCard`: duplicate check on file select (call `/documents/check`)
- [ ] `DocumentUploadCard`: inline duplicate warning message
- [ ] `DocumentUploadCard`: spinner visible during upload POST
- [ ] `DocumentTable`: role badge column (grey=template, blue=source)
- [ ] `DocumentTable`: "Indexing…" pulsing badge while status=pending/processing

---

## Phase 6 — Analysis Workflows

### Backend
- [ ] `Analysis` SQLAlchemy model (`analyses` table)
- [ ] Alembic migration: `create_analyses_table`
- [ ] `AnalysisOut` Pydantic schema
- [ ] `analysis_service.create_analysis(db, session_id, type)` — validates docs, creates record
- [ ] `analysis_service.get_analysis(db, analysis_id)` — fetch by id
- [ ] `analysis_service.list_analyses(db, session_id)` — list for session
- [ ] `POST /sessions/{id}/analyses` router
- [ ] `GET /sessions/{id}/analyses` router
- [ ] `GET /analyses/{id}` router (new `/analyses` router)
- [ ] `AnalysisTask` Celery base class with `on_failure`
- [ ] `run_analysis` Celery task (sync, psycopg2)
  - [ ] `fit_analysis` branch: per-source-doc LLM evaluation vs template chunks
  - [ ] `doc_generation` branch: merge template structure + source content via LLM
- [ ] LLM returns structured JSON for fit_analysis (parse + validate)
- [ ] LLM returns markdown string for doc_generation

### Frontend
- [ ] Session page: "Run Analysis" button
- [ ] `RunAnalysisModal`: type selector + confirm
- [ ] `useAnalysis` hook: POST create, poll GET until done/error
- [ ] `/sessions/[id]/analysis/[aid]` route + page
- [ ] `FitAnalysisResult` component: verdict table (Fit/Unfit chip, score, reasoning)
- [ ] `DocGenerationResult` component: rendered markdown + copy + download
- [ ] Analysis list in session sidebar/header (link to past analyses)

---

## Phase 5 + 6 Done Criteria
- File with duplicate name shows warning before upload
- Uploading file shows spinner; row shows "Indexing…" until indexed
- Role badge visible on every document row
- Running fit_analysis produces a table: each resume row has verdict, score, reasoning
- Running doc_generation produces formatted markdown document matching template structure
- Analysis results persist and are viewable by navigating to `/sessions/[id]/analysis/[aid]`
