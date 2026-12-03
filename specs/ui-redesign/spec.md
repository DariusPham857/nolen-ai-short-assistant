# UI-001 — Staged Cinematic Workstation & Visual Pipeline

Status: DRAFT
Source: [DESIGN.md](../../docs/design/DESIGN.md), [UI_DESIGN_WORKFLOW.md](../../docs/design/UI_DESIGN_WORKFLOW.md), [PRD v1.0 §16](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md#16-dec-p01--ai-co-pilot-operating-model-approved-2026-11-18)

## Goal

Refactor the monolithic `clients/components/storyboard.tsx` authoring/review UI into a staged, NLE-style workstation (`FilmShell`, `PipelineStepper`, `PinnedBudgetBar`, `StoryStage`, `ProductionMatrix`) that enforces all `DEC-P01`, `DEC-P02`, and `DEC-P05` invariants without breaking backend contracts or E2E reliability.

## Scope

- **REQUIRED (Phase 1–4, 6):**
  - **Phase 1 (R1/R2):** `stageLock()` pure locking policy, `BudgetProvider`, `PinnedBudgetBar` (exact `MoneyProjection` BigInt micros), `StateBadges` (3 orthogonal state machines), `FilmShell` with `PipelineStepper`, and `useStoryboardState` hook extracted via strangler pattern.
  - **Phase 2 (R1):** `ReasonDialog` replacing `window.confirm` / `window.prompt` for `Approve story`, `Waive finding`, `Reject`, and `Discard`, with updated Playwright dialog helpers.
  - **Phase 3 (R1):** `StoryStage` (phase-grouped actions, top validation drawer, 5-group Story Bible cards with inline reference thumbnails, `computeGate1` checklist, $N-1 \rightarrow N$ continuity comparison, Impact Preview).
  - **Phase 4 (R1):** `ProductionStage` matrix (Continuity | Keyframe | Video columns + filter) + side-by-side inspector + `LOCAL_PAN_ZOOM` `$0.000000` highlight.
  - **Phase 6 (R2):** Mobile (`390px`) review/approve ergonomics + Anti-Slop audit.
- **DEFER:**
  - `/dashboard` & `GET /api/films` (optional Phase 5).
  - `EP-06` `/export` and `EP-07` `/costs` route implementations (stepper links to them cleanly with coming-soon / locked state).

## Invariants

- **Three Orthogonal State Machines (`DEC-P01`):** `StoryRevision`, `Attempt`, and `AssetReview` badges are never collapsed into a single status pill. Review badges render only when an asset exists (`SUCCEEDED` attempt).
- **Exact Money Micros (`DEC-P02`):** `PinnedBudgetBar` parses `moneyProjectionSchema` and computes bar segments and percentages using `BigInt` + `formatMicros()` from `@nolen/contracts`; floating-point USD arithmetic is prohibited.
- **Mode Honesty (`DEC-P05`):** `REPLAY` mode renders a prominent violet indicator across the workstation shell.
- **Idempotency & Optimistic Locking:** `useStoryboardState` preserves `sessionStorage` draft and `pendingAttempt` retry identity verbatim across tab reloads and stage switches.

## Acceptance criteria

- `UI-AT-01`: `stageLock()` returns human-readable blocker reasons for `production` when `storyState !== 'APPROVED'` and for `export` when any shot lacks an approved selected video, while never hard-disabling navigation.
- `UI-AT-02`: `PinnedBudgetBar` displays `Spent`, `Reserved`, `Available`, and `Limit` in `font-mono`, triggers 80% warning and over-budget rose state, and refreshes via `BudgetProvider` after generation/budget mutations.
- `UI-AT-03`: Phase 1 strangler extraction preserves all 5 existing Playwright E2E suites without regression.
- `UI-AT-04`: `ReasonDialog` enforces non-empty reason on `Waive finding` and asset rejection (Phase 2).
- `UI-AT-05`: `computeGate1` blocks approval on blocking issues and surfaces warnings without blocking (Phase 3).
- `UI-AT-05a`: Story Scene and Shot cards show canonical shot order, durations and blockers for the saved validation. Gate 1 links resolve a finding against its saved revision and move focus to the matching shot or existing Bible entity. Findings without a resolvable destination remain readable in the drawer. Unsaved edits and older ruleset evidence suppress those links.
- `UI-AT-05b`: The Reference Library lists the current story's unique shots for each bound asset in storyboard order. Opening one of those links selects its shot. Membership uses the shot's Bible dependencies across both continuity states.

## Open Questions / Blocked Contracts

None. Phase 1 proceeds with zero backend contract changes.
