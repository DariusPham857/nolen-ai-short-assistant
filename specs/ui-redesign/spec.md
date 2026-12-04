# UI-001 — Staged Cinematic Workstation & Visual Pipeline

Status: DRAFT
Source: [DESIGN.md](../../docs/design/DESIGN.md), [UI_DESIGN_WORKFLOW.md](../../docs/design/UI_DESIGN_WORKFLOW.md), [PRD v1.0 §16](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md#16-dec-p01--ai-co-pilot-operating-model-approved-2026-11-18)

## Goal

Refactor the monolithic `clients/components/storyboard.tsx` authoring/review UI into a staged, NLE-style workstation (`FilmShell`, `PipelineStepper`, `PinnedBudgetBar`, `StoryStage`, `ProductionMatrix`) that enforces all `DEC-P01`, `DEC-P02`, and `DEC-P05` invariants without breaking backend contracts or E2E reliability.

## Scope

- **REQUIRED:**
  - **Phase 1 (R1/R2):** `stageLock()` pure locking policy, `BudgetProvider`, `PinnedBudgetBar` (exact `MoneyProjection` BigInt micros), `StateBadges` (3 orthogonal state machines), `FilmShell` with `PipelineStepper`, and `useStoryboardState` hook extracted via strangler pattern.
  - **Phase 2 (R1):** `ReasonDialog` replacing `window.confirm` / `window.prompt` for `Approve story`, `Waive finding`, `Reject`, and `Discard`, with updated Playwright dialog helpers.
  - **Phase 3 (R1):** `StoryStage` (phase-grouped actions, top validation drawer, 5-group Story Bible cards with inline reference thumbnails, `computeGate1` checklist, $N-1 \rightarrow N$ continuity comparison, Impact Preview).
  - **Phase 4 (R1):** `ProductionStage` matrix (Continuity | Keyframe | Video columns + filter) + side-by-side inspector + `LOCAL_PAN_ZOOM` `$0.000000` highlight.
  - **Phase 6 (R2):** Mobile (`390px`) review/approve ergonomics + Anti-Slop audit.
  - **Costs workspace (R1):** Read the existing financial projection and append-only ledger, group recorded events by attempt, and fetch current financial state for the selected attempt.
- **DEFER:**
  - `/dashboard` & `GET /api/films` (optional Phase 5).
  - Manifest and baseline-comparison artifacts are scoped separately in the [EP-07 reporting plan](../ep07-reporting-plan.md).

## Invariants

- **Three Orthogonal State Machines (`DEC-P01`):** `StoryRevision`, `Attempt`, and `AssetReview` badges are never collapsed into a single status pill. Review badges render only when an asset exists (`SUCCEEDED` attempt).
- **Exact Money Micros (`DEC-P02`):** `BudgetProvider` parses `moneyProjectionSchema`. The pinned budget bar computes segments with `BigInt`, and the Costs UI formats exact signed micros through the [USD formatter](../../clients/lib/format-usd.ts).
- **Mode Honesty (`DEC-P05`):** `REPLAY` mode renders a prominent violet indicator across the workstation shell.
- **Idempotency & Optimistic Locking:** `useStoryboardState` preserves `sessionStorage` draft and `pendingAttempt` retry identity verbatim across tab reloads and stage switches.

## Acceptance criteria

- `UI-AT-COSTS-01`: An authenticated owner can open Costs before Story approval. Anonymous sessions are routed to Unlock. The API returns resource-not-found for authenticated non-owners. The overview and pinned bar share the film projection and preserve exact USD micros.
- `UI-AT-COSTS-02`: The ledger retains signed events and server order for each attempt, including charged failures. Pending liability and billing status use the financial projection. The attempt detail query is scoped to the selected ledger entry and verifies the returned film and attempt identity.

- `UI-AT-01`: `stageLock()` returns human-readable blocker reasons for `production` when `storyState !== 'APPROVED'` and for `export` when any shot lacks an approved selected video, while never hard-disabling navigation.
- `UI-AT-02`: `PinnedBudgetBar` displays `Spent`, `Reserved`, `Available`, and `Limit` in `font-mono`, triggers 80% warning and over-budget rose state, and refreshes via `BudgetProvider` after generation/budget mutations.
- `UI-AT-03`: Phase 1 strangler extraction preserves all 5 existing Playwright E2E suites without regression.
- `UI-AT-04`: `ReasonDialog` enforces non-empty reason on `Waive finding` and asset rejection (Phase 2).
- `UI-AT-05`: `computeGate1` blocks approval on blocking issues and surfaces warnings without blocking (Phase 3).
- `UI-AT-05a`: Story Scene and Shot cards show canonical shot order, durations and blockers for the saved validation. Gate 1 links resolve a finding against its saved revision and move focus to the matching shot or existing Bible entity. Findings without a resolvable destination remain readable in the drawer. Unsaved edits and older ruleset evidence suppress those links.
- `UI-AT-05b`: The Reference Library lists the current story's unique shots for each bound asset in storyboard order. Opening one of those links selects its shot. Membership uses the shot's Bible dependencies across both continuity states.

## Open Questions / Blocked Contracts

None. Phase 1 proceeds with zero backend contract changes.


## UI-07 — Collapsible Script & Bible [PROPOSED, owner-approved implementation scope]

Source: [Design System](../../docs/design/DESIGN.md), [Story Planning](../story-planning/spec.md), FR-03 and DEC-P01/DEC-P03.

Eight independent native disclosures replace Bible filters: Script, Narrative, Reference Library and five Bible groups. Script and Characters open initially; expand/collapse all applies to all eight. Disclosure state is mount-local and never changes draft/revision state. Forms remain mounted. Closed headers show actual counts, existing reference thumbnails (maximum three), and text previews for Script/Narrative. Existing entity cards and approval rules remain authoritative.

- UI-AT-07: defaults, independent toggles, expand/collapse all, keyboard, draft/file preservation and 390px layout.
- UI-AT-05a: finding navigation opens a closed group and focuses its entity, including repeated navigation.
- GI-AT-11: upload, reference binding, used-by navigation and REPLAY generation remain intact.
- Errors reveal Reference Library; upload progress remains visible in its header. New definitions focus their name. Read-only editing restrictions do not disable disclosure navigation.

No public API, schema, database, provider or financial changes. Scene/Shot tree and inspector retain their existing layout. Risk tier R1 for navigation and draft-preservation behavior.
