# FC-001 — Film Creation v1.1.1

Status: IMPLEMENTED_ACCEPTANCE_VERIFIED
Source: [PRD FR-01/MVP-01](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md)

## Goal
Authenticated local operator creates a Film and reads it after reload.
Owner approved v1.1.1 and requested implementation on 2026-11-20.

## Scope
REQUIRED: create/read only, Next.js → Hono Node runtime → service → Drizzle → PG16.
PREREQUISITE: workspace, contracts, sessions, migration preflight and CI.
No list/edit/delete, StoryRevision, generation, ledger/account, queue intent or
provider/recovery/SSRF/media work. Worker is not a Film dependency.

## Invariants
[DECIDED] BIGINT / bigint / JSON string, 0 through 9223372036854775807.
New Film DRAFT, null revision, no financial/generation side effects.
Title trim 1–255; brief trim 1–10000; duration integer 30–60; ratio 9:16;
styleNotes optional trim ≤2000, empty →null. Strict object, server-owned metadata.
USD UI ≤6 decimals, no floating arithmetic.

### Auth and security
Canonical http://127.0.0.1:3000; exact Host all requests, exact Origin required on
unlock/create/logout. No forwarded host trust. One local-operator, token ≥32 bytes,
timing-safe digest compare. 32 random byte opaque session; DB SHA256 hex hash,
8h absolute expiry, token SHA256 fingerprint checked each request. Logout deletes
row before success; replay after restart fails. Invalid/revoked/expired →401;
session DB unavailable →503. HttpOnly, SameSite Strict, host-only nolen_session,
Path=/; no __Host- on HTTP. Unlock 5 attempts/minute/process; JSON 4KiB/64KiB
unlock/create bounds enforced before parse including no Content-Length.

### APIs and idempotency
POST /api/operator/session →204; DELETE →204; POST /api/films →201+Location;
GET /api/films/:id →200. Private no-store. Errors {error:{code,message,details?,requestId}}.
400/401/403/404/405/409/413/415/422/429/503/500; safe messages, Allow on 405.
UUID-v4 Idempotency-Key, fixed-order normalized payload SHA256. Film unique
(operator_id,idempotency_key). READ COMMITTED INSERT ON CONFLICT
(operator_id,idempotency_key) DO NOTHING RETURNING; if empty, new SQL SELECT;
equal hash →same 201/id/Location, different →409. Commit before response.
Other unique violation never means replay. No single-snapshot CTE fallback.

### Migration / topology
Drizzle kit 0.31.11 and ORM 0.44.7 format. Preflight verifies every applied
hash/timestamp/order against file prefix and known application schema state.
Empty →initial; valid →pending; unmanaged/drift →SCHEMA_MISMATCH before writes.
No fake baseline/reset or applied migration edits. pg-boss schema handled separately.
Root workspace and lockfile preserve runtime versions. Hono mounted once in Next
Node runtime; server-only bridge, browser-safe contracts. Build without secrets;
runtime startup preflight before readiness. db healthy →migration success →web.
Only host 127.0.0.1:3000. Worker retains existing startup, no Film processing.

## Acceptance criteria
- Unlock/create/read/reload; zero/max/overflow and money precision beyond MAX_SAFE_INTEGER.
- AT-FC-SEC-01: old cookie after logout/restart →401; token rotation →401.
- AT-FC-IDEM-01: 20 duplicate concurrent POSTs →one Film, same IDs/Location.
- AT-FC-IDEM-02: normalized-equivalent replay; changed content →409.
- AT-FC-DB-01: unmanaged schema/journal/hash/schema drift blocked, sentinel intact.
- AT-FC-SEC-02: wrong Host/Origin/missing Origin has no mutation; DB lookup failure →503.
- AT-FC-UI-01: timeout/5xx after commit retains pending payload/key, retry returns old Film.
- Pending sessionStorage restored on reload; no secret. 401 retains for unlock.
  Clear only on 201/definitive refusal or explicit cancel with duplicate-risk warning.
- Request bounds without length, 415/405/429, no-store, correct mount/Node runtime,
  indirect client import rejection; no-secret build but missing token cannot ready.
- Real PG16 migration/concurrency/sessions, Playwright app/DB, CI, worker-independent create.

## Open Questions / Blocked Contracts
None for FC-001. Unmanaged existing DB blocks only its own migration and must be
preserved. Full G0–G5 outside scope.

## Quick Create (FR-01)

[DECIDED] Quick Create supports both a Gemini conversation and the local Film
preview. Detailed setup edits the Film fields. Only explicit confirmation uses
the existing Film create request and retry identity.

### Gemini chat (FR-01, FR-02, FR-03)

[DECIDED] The producer sends an idea before a Film exists. The response contains
the title, brief, audience, visual style, 30–60s duration, script, Story Bible and
scene/shot plan for 9:16. The default target is 30s. A refinement sends the idea,
latest complete proposal and new instruction. Each result must have 3–10 shots of
at most 10s each, an exact total and resolvable Story Bible references. Continuity
findings stay visible for producer review.

- `GET /api/quick-create/models` exposes enabled choices and the 3.5 Flash-Lite default.
  `POST /api/quick-create/proposals` accepts one generate or refine turn. Both require
  the authenticated local operator and use the existing HTTP boundary. The browser
  keeps the latest proposal and turn summaries. Requests write no Film, Story
  Revision, budget account, ledger entry or media job.
- The free planner uses the fixed Google API origin. The operator must attest the
  project’s Free Tier and enable only verified model IDs in
  `GEMINI_QUICK_CREATE_MODELS`. An empty list configuration uses
  `gemini-3.5-flash-lite`. Optional IDs are `gemini-3.8-flash` and
  `gemini-4-hydrogen`. Each submission makes one request, with explicit retry
  and model choice available after errors.
- Use proposal fills Detailed setup. Confirming Film creation writes the selected
  storyboard to the new Film's tab-local draft before consuming the pending create
  request. Story & Bible edits and Save new revision remain explicit. If the
  producer changes the target duration, Quick Create must return an updated plan
  before the old storyboard can be applied. Manual creation remains available.

Source: [FR-01–FR-03](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md),
[Free Planner](../free-planner/spec.md), [Google API pricing](https://aistudio.google.com/docs/pricing).

- **AT-FC-QUICK-01** — Prepare a Vietnamese idea without a create request. Review the draft defaults on a narrow screen and create one Film only after confirming.
- **AT-FC-QUICK-02** — Reject blank ideas, cap the suggested title, and preserve edited fields when switching between modes.
- **AT-FC-UI-01** continues to cover uncertain create, definitive refusal and explicit retry.
