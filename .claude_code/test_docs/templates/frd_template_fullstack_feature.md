# Functional Requirements Document
## Template: Full-Stack Feature (Backend + Frontend)
### Version: 3.0 | Status: APPROVED | Owner: Engineering Lead + Product

---

## Document Control

| Field | Value |
|---|---|
| Document ID | FRD-FS-[FEATURE_ID] |
| Feature Name | [Feature Name] |
| Author | [Author] |
| Backend Owner | [Name] |
| Frontend Owner | [Name] |
| QA Owner | [Name] |
| Reviewers | [List of reviewers] |
| Approver | [Engineering Lead], [Product Manager] |
| Target Sprint | Sprint [N] |
| Target Release | v[X.Y.Z] |
| Created | [Date] |
| Last Updated | [Date] |

**Revision Log**

| Version | Date | Author | Changes |
|---|---|---|---|
| 0.1 | — | — | Initial requirements capture |
| 1.0 | — | — | Full draft with DB schema and API spec |
| 2.0 | — | — | Design review pass, edge cases added |
| 3.0 | — | — | Final approval, ready for implementation |

---

## 1. Feature Overview

### 1.1 Problem Statement
**User problem:** [Describe in user-facing terms what is broken or missing today.]

**Business impact:** [Why does this matter to the business? Include quantitative data where available.]

**Evidence:**
- [User feedback / support ticket data]
- [Usage metrics showing the gap]
- [Competitive analysis if relevant]

### 1.2 Proposed Solution Summary
[1-2 paragraph summary of the full-stack solution. Describe what new capability users will have, what backend infrastructure supports it, and the overall data flow at a high level.]

### 1.3 Feature Scope

**In Scope:**
- [Capability 1]
- [Capability 2]
- [Capability 3]
- [Capability 4]

**Out of Scope (Future Consideration):**
- [Deferred item 1 — reason]
- [Deferred item 2 — reason]
- [Deferred item 3 — reason]

### 1.4 Release Strategy
| Phase | Features | Target | Notes |
|---|---|---|---|
| Phase 1 — MVP | Core functionality | Sprint [N] | [Key constraint or decision] |
| Phase 2 — Polish | Enhanced UX, performance | Sprint [N+1] | Pending Phase 1 adoption metrics |
| Phase 3 — Scale | Advanced features | TBD | Contingent on user demand |

---

## 2. User Stories

### US-01: [Story Title]
**As a** [user role]
**I want to** [action/capability]
**So that** [outcome/benefit]

**Acceptance Criteria:**
- [ ] [Criterion 1]
- [ ] [Criterion 2]
- [ ] [Criterion 3]

**Priority:** P[1/2/3] | **Points:** [N] | **Sprint:** [N]

---

### US-02: [Story Title]
**As a** [user role]
**I want to** [action/capability]
**So that** [outcome/benefit]

**Acceptance Criteria:**
- [ ] [Criterion 1]
- [ ] [Criterion 2]

**Priority:** P[1/2/3] | **Points:** [N] | **Sprint:** [N]

---

### US-03: [Story Title]
**As a** [user role]
**I want to** [action/capability]
**So that** [outcome/benefit]

**Acceptance Criteria:**
- [ ] [Criterion 1]
- [ ] [Criterion 2]

**Priority:** P[1/2/3] | **Points:** [N] | **Sprint:** [N]

---

## 3. System Architecture

### 3.1 High-Level Data Flow
```
User Browser
    │
    │  1. HTTP Request
    ▼
FastAPI (API Layer)
    │
    │  2. Validate + Authenticate
    │  3. Business Logic (Service Layer)
    │
    ├──► PostgreSQL (Persist Record)
    │
    └──► Celery Queue (Async Work)
              │
              │  4. Background Task
              ▼
          Worker Process
              │
              ├──► External API (e.g., Agentset, OpenAI)
              └──► PostgreSQL (Update Status)
                        │
                        │  5. Frontend polls status
                        ▼
                   User sees result
```

### 3.2 Component Interaction Matrix
| Component | Calls | Called By | Protocol |
|---|---|---|---|
| API Router | Service Layer | Browser | HTTP/REST |
| Service Layer | DB, Celery | Router | Function call |
| Celery Task | DB, External APIs | Service | Task queue |
| Frontend Page | API | User browser | fetch() |
| Polling Hook | API | Frontend Page | setInterval |

### 3.3 Technology Decisions
| Decision | Choice | Alternative Considered | Reason |
|---|---|---|---|
| Async task | Celery + Redis | Cron job | Reliability, retry logic |
| DB driver | asyncpg (API) / psycopg2 (Celery) | Single driver | Celery cannot use asyncio |
| State update | Polling | WebSocket | Lower complexity for MVP |
| Caching | None | Redis cache | Premature optimization for current scale |

---

## 4. Database Design

### 4.1 Entity Relationship Overview
```
[table_a] ─── (1:many) ──► [table_b]
[table_b] ─── (1:many) ──► [table_c]
[table_a] ─── (many:many via junction) ──► [table_d]
```

### 4.2 Schema Definitions

#### Table: [primary_entity]
```sql
CREATE TABLE [primary_entity] (
  id           SERIAL PRIMARY KEY,
  [parent_id]  INTEGER NOT NULL REFERENCES [parent_table](id) ON DELETE CASCADE,
  name         VARCHAR(255) NOT NULL,
  type         VARCHAR(32) NOT NULL CHECK (type IN ('type_a', 'type_b')),
  status       VARCHAR(16) NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'running', 'done', 'error')),
  config       JSONB,
  result       JSONB,
  error_msg    TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_[entity]_parent ON [primary_entity]([parent_id]);
CREATE INDEX ix_[entity]_status ON [primary_entity](status) WHERE status IN ('pending', 'running');
```

**Notes:**
- Partial index on `status` for efficient "find in-progress jobs" queries
- `config` and `result` use JSONB for flexible schema without migrations

#### Table: [secondary_entity]
```sql
CREATE TABLE [secondary_entity] (
  id              SERIAL PRIMARY KEY,
  [entity_id]     INTEGER NOT NULL REFERENCES [primary_entity](id) ON DELETE CASCADE,
  [attribute_a]   VARCHAR(128) NOT NULL,
  [attribute_b]   INTEGER,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_[secondary]_[entity] ON [secondary_entity]([entity_id]);
```

### 4.3 Migration Plan
| Migration File | Type | Risk | Notes |
|---|---|---|---|
| `0001_create_[entity].py` | Additive | Low | New table, no existing data affected |
| `0002_add_[column].py` | Additive | Low | Column with default value |
| `0003_backfill_[column].py` | Data transform | Medium | Run in off-peak hours |

---

## 5. Backend Specification

### 5.1 Service Layer: [service_name]_service.py

**Functions to implement:**

```python
async def create_[entity](
    db: AsyncSession,
    [param_a]: [type],
    [param_b]: [type],
) -> [Entity]:
    """
    Create a new [entity] record and enqueue background processing.
    Validates [rule]. Raises HTTPException 422 if [condition].
    """

async def get_[entity](db: AsyncSession, entity_id: int) -> [Entity]:
    """
    Fetch [entity] by id. Raises HTTPException 404 if not found.
    """

async def list_[entities](
    db: AsyncSession,
    [filter_param]: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
) -> tuple[list[[Entity]], int]:
    """
    Returns (items, total_count) with optional filtering and pagination.
    """

async def update_[entity](
    db: AsyncSession,
    entity_id: int,
    [field]: [type],
) -> [Entity]:
    """
    Update [field] on [entity]. Validates [business rule].
    """

async def delete_[entity](db: AsyncSession, entity_id: int) -> None:
    """
    Delete [entity]. Cascades to [related_entities].
    Also calls external cleanup if [condition].
    """
```

### 5.2 Celery Task: [task_name]

**File:** `backend/app/tasks/[module].py`

**Task signature:**
```python
@celery_app.task(
    bind=True,
    base=[TaskBase],
    name="app.tasks.[module].[task_name]",
    max_retries=3,
    default_retry_delay=5,
    queue="[queue_name]",
)
def [task_name](self, [entity_id]: int) -> dict: ...
```

**Task steps:**
1. Load record from DB (sync engine, psycopg2, NullPool)
2. Mark status → `running`, commit
3. Perform work: [describe the work steps]
4. On success: mark status → `done`, store result, commit
5. On failure: log warning, raise `self.retry(exc=exc)`
6. `on_failure` (final): mark status → `error`, store `error_msg`

**Critical constraints:**
- MUST use synchronous SQLAlchemy (psycopg2, NullPool) — no asyncpg
- MUST NOT use `asyncio.run()` inside task
- MUST NOT use `AsyncSession`
- Idempotency: check if work was already done before re-doing it (safe on retry)

### 5.3 API Router: [module]_router.py

**Base path:** `/[resource]`

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| POST | `/[resource]` | Yes | `{...body}` | 201 `[EntityOut]` |
| GET | `/[resource]` | Yes | Query params | 200 `PaginatedResponse[[EntityOut]]` |
| GET | `/[resource]/{id}` | Yes | — | 200 `[EntityOut]` |
| PATCH | `/[resource]/{id}` | Yes | `{...partial}` | 200 `[EntityOut]` |
| DELETE | `/[resource]/{id}` | Yes | — | 204 |

**Pydantic schemas:**
```python
class [Entity]Create(BaseModel):
    [field_a]: str
    [field_b]: Optional[int] = None

class [Entity]Out(BaseModel):
    id: int
    [field_a]: str
    [field_b]: Optional[int]
    status: str
    created_at: datetime
    model_config = {"from_attributes": True}
```

---

## 6. Frontend Specification

### 6.1 Routes & Pages
| Route | Page Component | Data Sources | Description |
|---|---|---|---|
| `/[feature]` | `[Feature]Page` | GET /[resource] | List view |
| `/[feature]/[id]` | `[Feature]DetailPage` | GET /[resource]/{id} | Detail/result view |

### 6.2 API Integration (lib/api.ts additions)
All API calls use the existing `apiFetch` utility (never raw `fetch`):

```typescript
export async function create[Entity](
  [param]: [type]
): Promise<[EntityType]> {
  return apiFetch<[EntityType]>('/[resource]', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ [param] }),
  });
}

export async function get[Entity](id: number): Promise<[EntityType]> {
  return apiFetch<[EntityType]>(`/[resource]/${id}`);
}

export async function list[Entities](): Promise<[EntityType][]> {
  return apiFetch<[EntityType][]>('/[resource]');
}
```

### 6.3 Custom Hooks

#### use[Feature].ts
```typescript
export function use[Feature]() {
  const [data, setData] = useState<[Type] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  async function trigger([params]): Promise<[Type]> { ... }

  useEffect(() => () => { clearInterval(pollRef.current!); }, []);
  return { data, loading, error, trigger };
}
```

### 6.4 New Components
| Component | Path | Description | Props |
|---|---|---|---|
| `[ComponentA]` | src/components/[dir]/ | [Description] | `onSuccess`, `onError` |
| `[ComponentB]` | src/components/[dir]/ | [Description] | `data`, `loading` |
| `[ComponentC]` | src/components/[dir]/ | [Description] | `isOpen`, `onClose`, `onConfirm` |

### 6.5 Type Definitions (types/index.ts additions)
```typescript
export interface [EntityType] {
  id: number;
  type: '[type_a]' | '[type_b]';
  status: 'pending' | 'running' | 'done' | 'error';
  result: [ResultType] | null;
  error_msg: string | null;
  created_at: string;
}

export interface [ResultType] {
  [field_a]: [type];
  [field_b]: [type];
}
```

---

## 7. Error Handling & Edge Cases

### 7.1 Error Matrix
| Scenario | Backend Behavior | Frontend Display |
|---|---|---|
| Validation error (missing field) | 422 with field details | Inline field error |
| Resource not found | 404 | "Not found" page or toast |
| Duplicate submission | 409 | "Already exists" message |
| External API timeout | Celery retry (up to 3x) | Status stays "processing" |
| Final task failure | status=error in DB | Error state with retry option |
| DB connection lost | 500, logged | Generic error toast |
| Concurrent modification | 409 or last-write-wins | Refresh prompt |

### 7.2 Edge Cases
| Case | Handling |
|---|---|
| User leaves page while polling | Interval cleared on unmount; task continues server-side |
| Empty result set | Empty state UI with CTA |
| Very large result | Pagination / virtual scroll |
| Network offline | Show cached state; retry on reconnect |
| Browser tab re-focused | Re-fetch stale data if >60s elapsed |
| Duplicate form submission | Button disabled during in-flight request |

---

## 8. Observability

### 8.1 Structured Log Events
| Event Key | When Logged | Required Fields |
|---|---|---|
| `[feature]_created` | On successful create | `entity_id`, `type`, `user_id` |
| `[feature]_started` | Task begins | `entity_id`, `task_id` |
| `[feature]_completed` | Task done | `entity_id`, `duration_ms` |
| `[feature]_failed` | Final failure | `entity_id`, `error`, `retries` |

### 8.2 Metrics
- Counter: `[feature]_created_total` — label: `type`
- Counter: `[feature]_errors_total` — label: `error_type`
- Histogram: `[feature]_duration_seconds` — label: `type`

### 8.3 Alerts
| Alert | Threshold | Severity | Action |
|---|---|---|---|
| Error rate | >5% in 5min window | Warning | Investigate logs |
| Task queue depth | >100 tasks | Warning | Scale workers |
| Task timeout | >10min duration | Critical | Page on-call |

---

## 9. Testing Checklist

### 9.1 Backend Tests
- [ ] Unit: service function happy paths
- [ ] Unit: service function validation errors
- [ ] Unit: state machine transitions
- [ ] Integration: POST endpoint creates record + enqueues task
- [ ] Integration: GET endpoint returns correct filtered/paginated results
- [ ] Integration: DELETE endpoint cascades correctly
- [ ] Task: success path marks status=done, stores result
- [ ] Task: retry on transient error
- [ ] Task: on_failure marks status=error after all retries
- [ ] Task: idempotency — safe to run twice

### 9.2 Frontend Tests
- [ ] Component renders in loading state
- [ ] Component renders empty state when no data
- [ ] Component renders error state on API failure
- [ ] Component renders populated state correctly
- [ ] User action triggers correct API call
- [ ] Polling starts on pending status, stops on terminal status
- [ ] Optimistic update applied and reverted correctly on failure

---

## 10. Rollout & Feature Flag

### 10.1 Feature Flag
- Flag name: `[FEATURE_FLAG_NAME]`
- Default: `false` (off for all users)
- Enable for: internal team first, then 10% rollout, then 100%

### 10.2 Rollout Plan
| Step | Scope | Gate Criteria | Rollback |
|---|---|---|---|
| 1 | Internal (dev team) | No errors in 48h | Flag off |
| 2 | 10% of users | Error rate <1%, p95 <500ms | Flag off |
| 3 | 50% of users | Same as Step 2 | Flag off |
| 4 | 100% of users | — | Flag off |

### 10.3 Rollback Procedure
1. Set feature flag to `false`
2. If DB migration was applied: run `make downgrade` (migration is reversible)
3. Redeploy previous Docker image tag
4. Verify health check endpoint returns 200

---

## 11. Open Questions & Decisions

| # | Question | Owner | Status | Resolution |
|---|---|---|---|---|
| 1 | [Question] | [Name] | Open | — |
| 2 | [Question] | [Name] | Resolved | [Answer and date] |
| 3 | [Question] | [Name] | Open | — |
| 4 | [Question] | [Name] | Blocked on | [Blocker] |

---

## 12. Definition of Done

This feature is considered DONE when:

- [ ] All acceptance criteria pass
- [ ] Backend: service, router, task, migration implemented and reviewed
- [ ] Frontend: components, hooks, pages implemented and reviewed
- [ ] Unit and integration tests written and passing (CI green)
- [ ] No P1/P2 bugs in staging
- [ ] Structured logging verified in staging environment
- [ ] Documentation updated (API docs, README if applicable)
- [ ] Product Manager has reviewed and signed off
- [ ] Feature flag configured and tested (on/off both work)
- [ ] Migration verified against production data snapshot

---

## 13. Appendix

### 13.1 Glossary
| Term | Definition |
|---|---|
| [Entity] | [Definition as used in this document] |
| [Term] | [Definition] |
| Celery Task | An async background job executed by a worker process, independent of the HTTP request lifecycle |
| JSONB | PostgreSQL binary JSON column type — supports indexing and querying of JSON fields |
| Idempotency | Property where running the same operation multiple times produces the same result as running it once |

### 13.2 Architecture References
- Project CONTEXT.md: [path]
- ADR (Architecture Decision Record) for async task choice: [link]
- DB schema ER diagram: [link]
- API contract (OpenAPI spec): [Generated at /docs when running locally]

### 13.3 Related FRDs
- [FRD-BE-001: Core Document Upload]
- [FRD-FE-001: Document Management UI]
- [FRD-FS-002: Related feature]
