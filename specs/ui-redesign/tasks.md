# UI-001 tasks

Status: IN_PROGRESS
Source: [spec](spec.md)

## Tasks

| Task | Tier | Scope & Dependency | Goal / Deliverable | Verification / Acceptance | Status |
|---|---|---|---|---|---|
| UI-01 | R1 | REQUIRED | Pure `stageLock` + `resolveStageBanner` + `computeBudgetSegments` (BigInt) + `createBudgetSyncGuard` + unit tests, `BudgetProvider`, `StateBadges`, `PinnedBudgetBar`, `FilmShell`, `useStoryboardState`, wrap `/brief`, `/budget`, `/storyboard` | `stage-lock.test.mjs` (7/7), `typecheck`, `lint`, `build`, `test:boundary` (2/2), `test:guardrails` (4/4), `check:evidence` (40 docs), Playwright E2E (23/23 across 6 suites), `compose-smoke` PASS (`UI-AT-01`, `UI-AT-02`, `UI-AT-03`) | DONE |
| UI-02 | R1 | REQUIRED (depends on UI-01) | `ReasonDialog` replacing `window.confirm` / `window.prompt` + inline rejection forms + migrate 6 E2E dialog handlers across 5 suites (`story`, `generation-inputs`, `local-pan-zoom`, `shot-review`, `ui-navigation` x2) | `reason-dialog.test.mjs` (4/4), `typecheck`, `lint`, `build`, `test:boundary` (2/2), `test:guardrails` (4/4), `check:evidence` (40 docs), Playwright E2E (25/25 across 6 suites) PASS (`UI-AT-04`) | DONE |
| UI-03 | R1 | REQUIRED (depends on UI-02) | `StoryStage`: phase-grouped actions, top findings drawer, 5-group Bible cards with reference thumbnails, `computeGate1`, $N-1 \rightarrow N$ continuity strip, Impact Preview | `gate1.test.mjs` (7/7), `typecheck`, `lint`, `build`, `test:boundary` (2/2), `test:guardrails` (4/4), `check:evidence` (40 docs), Playwright E2E (26/26 across 6 suites) PASS (`UI-AT-05`) | DONE |
| UI-04 | R1 | REQUIRED (depends on UI-03) | [UI-04 Plan](ui-04-plan.md): `ProductionStage` matrix (Continuity / Keyframe / Video) + side-by-side inspector + prev/next shot navigation + D1–D7 stage split | `production-stage.test.mjs` (4/4), `@nolen/contracts` (24/24), `typecheck`, `lint`, `build`, `test:boundary` (2/2), `test:guardrails` (4/4), `check:evidence` (41 docs), Playwright E2E (33/33 across 6 suites, `ui-navigation.spec.ts` 11 covering UI-04 cases 1–9) PASS | DONE |
| UI-05 | R2 | DEFERRED (optional) | `/dashboard` + `GET /api/films` | PG16 + E2E | DEFERRED |
| UI-06 | R2 | REQUIRED (depends on UI-04) | Mobile (`390px`) review/approve polish, Anti-Slop audit, evidence check | `pnpm check:evidence`, screenshots | PENDING |

### Test-First Evidence (R0 / R1)

- **Test**: `clients/scripts/stage-lock.test.mjs` (`UI-AT-01`, `UI-AT-02`)
  - **Command**: `node --experimental-strip-types --test clients/scripts/stage-lock.test.mjs`
  - **RED Evidence**: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'D:\nolen-ai-short-assistant\clients\lib\stage-lock.ts'` (before creating `stage-lock.ts`).
  - **GREEN Evidence**: `7/7` tests PASS (`122.3ms`) after implementing `stageLock()` (`LOADING` distinction), `resolveStageBanner()`, BigInt `computeBudgetSegments()`, and `createBudgetSyncGuard()`.
- **Phase 1 Post-Edit Verification (`feature/ui-redesign`)**:
  - `node --experimental-strip-types --test clients/scripts/stage-lock.test.mjs`: **PASS** (7/7)
  - `pnpm --filter @nolen/web typecheck`: **PASS**
  - `pnpm --filter @nolen/web lint`: **PASS** (0 warnings, 0 errors)
  - `pnpm --filter @nolen/web build`: **PASS** (Next.js 16.4.6 webpack production build, all 8 routes)
  - `pnpm --filter @nolen/web test:boundary`: **PASS** (2/2)
  - `pnpm --filter @nolen/server test:guardrails`: **PASS** (4/4)
  - `pnpm check:evidence`: **PASS** (40 engineering documents)
  - `node scripts/compose-smoke.mjs`: **PASS**
  - `pnpm test:e2e`: **PASS** (23/23 in 1.6m across `film.spec.ts` 6, `generation-inputs.spec.ts` 1, `local-pan-zoom.spec.ts` 1, `shot-review.spec.ts` 5, `story.spec.ts` 6, `ui-navigation.spec.ts` 4 against Compose `ui01-e2e` PG16 + worker + shared storage).
- **Test**: `clients/scripts/reason-dialog.test.mjs` (`UI-AT-04`)
  - **Command**: `node --experimental-strip-types --test clients/scripts/reason-dialog.test.mjs`
  - **RED Evidence**: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'D:\\nolen-ai-short-assistant\\clients\\lib\\reason-dialog.ts'` (before creating `reason-dialog.ts`), followed by `SyntaxError: ... does not provide an export named 'ASSET_REVIEW_MAX_REASON_LENGTH'` when adding per-contract `1000`/`2000` limit tests.
  - **GREEN Evidence**: `4/4` tests PASS (`101.4ms`) after implementing `validateReasonInput()`, `ASSET_REVIEW_MAX_REASON_LENGTH` (`1000`), and `WAIVER_MAX_REASON_LENGTH` (`2000`).
- **Phase 2 Post-Edit Verification (`feature/ui-redesign`)**:
  - Native dialog scan (`Get-ChildItem clients/app,clients/components,clients/lib -Recurse -Include *.ts,*.tsx | Select-String -Pattern "window\.(confirm|prompt|alert)|\b(confirm|prompt|alert)\("`): **PASS** (0 matches)
  - `node --experimental-strip-types --test clients/scripts/reason-dialog.test.mjs clients/scripts/stage-lock.test.mjs`: **PASS** (11/11: 4 `reason-dialog` + 7 `stage-lock`)
  - `pnpm --filter @nolen/web typecheck`: **PASS**
  - `pnpm --filter @nolen/web lint`: **PASS** (0 warnings, 0 errors)
  - `pnpm --filter @nolen/web build`: **PASS** (Next.js 16.4.6 webpack production build, all 8 routes)
  - `pnpm --filter @nolen/web test:boundary`: **PASS** (2/2)
  - `pnpm --filter @nolen/server test:guardrails`: **PASS** (4/4)
  - `pnpm check:evidence`: **PASS** (40 engineering documents)
  - `pnpm test:e2e`: **PASS** (25/25 in 1.8m across `film.spec.ts` 6, `generation-inputs.spec.ts` 1, `local-pan-zoom.spec.ts` 1, `shot-review.spec.ts` 6, `story.spec.ts` 7, `ui-navigation.spec.ts` 4 against Compose `ui02-e2e` PG16 + worker + shared storage, including `Tab`/`Shift+Tab` focus trap + `inert` backdrop + trigger focus restoration + `2000`-char waiver / `1000`-char asset review live validation).
- **Test**: `clients/scripts/gate1.test.mjs` (`UI-AT-05`)
  - **Command**: `node --experimental-strip-types --test clients/scripts/gate1.test.mjs`
  - **RED Evidence**: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'D:\\nolen-ai-short-assistant\\clients\\lib\\gate1.ts'` (before creating `gate1.ts`), plus reproduced `INTENDED_TRANSITION` overwrite and missing shot-deletion impact failures before selective-sync / structural-diff fixes.
  - **GREEN Evidence**: `7/7` tests PASS (`139.0ms`) after implementing `computeGate1()` (historical revision safety, blocking `ERROR` vs non-blocking `WARNING`), `computeContinuityDiff()`, selective `syncStartFromPreviousEnd()`, and `computeEditImpact()` (tracking removed and reordered shots).
- **Phase 3 Post-Edit Verification (`feature/ui-redesign`)**:
  - `node --experimental-strip-types --test clients/scripts/gate1.test.mjs clients/scripts/reason-dialog.test.mjs clients/scripts/stage-lock.test.mjs`: **PASS** (18/18: 7 `gate1` + 4 `reason-dialog` + 7 `stage-lock`)
  - `pnpm --filter @nolen/web typecheck`: **PASS**
  - `pnpm --filter @nolen/web lint`: **PASS** (0 warnings, 0 errors)
  - `pnpm --filter @nolen/web build`: **PASS** (Next.js 16.4.6 webpack production build, all 8 routes)
  - `pnpm --filter @nolen/web test:boundary`: **PASS** (2/2)
  - `pnpm --filter @nolen/server test:guardrails`: **PASS** (4/4)
  - `pnpm check:evidence`: **PASS** (40 engineering documents)
  - `pnpm test:e2e`: **PASS** (26/26 in 1.8m across `film.spec.ts` 6, `generation-inputs.spec.ts` 1, `local-pan-zoom.spec.ts` 1, `shot-review.spec.ts` 6, `story.spec.ts` 8, `ui-navigation.spec.ts` 4 against Compose `ui03-e2e` PG16 + worker + shared storage, including shot deletion/reordering Impact Preview and selective `Sync mismatches` preserving `INTENDED_TRANSITION`).
- **Test**: `clients/scripts/production-stage.test.mjs` & `packages/contracts/src/index.test.ts` (`UI-04`)
  - **Command**: `node --experimental-strip-types --test clients/scripts/production-stage.test.mjs`
  - **GREEN Evidence**: `4/4` tests PASS (`formatProviderEstimate` for `LOCAL_PAN_ZOOM` `$0.000000` & em-dash `—`, `computeVideoProviderOptions` D5 `Cheapest` badge with `>=2` eligible & ties, D4 `buildShotMediaSummary` revision scoping, `matchesProductionFilter` / `adjacentShotSelection`), plus `3/3` `formatMicros` tests in `packages/contracts/src/index.test.ts`.
- **Phase 4 Post-Edit Verification (`feature/ui-redesign`)**:
  - `node --experimental-strip-types --test clients/scripts/production-stage.test.mjs clients/scripts/gate1.test.mjs clients/scripts/reason-dialog.test.mjs clients/scripts/stage-lock.test.mjs`: **PASS** (22/22: 4 `production-stage` + 7 `gate1` + 4 `reason-dialog` + 7 `stage-lock`)
  - `pnpm --filter @nolen/contracts test`: **PASS** (24/24 across 5 files)
  - `pnpm --filter @nolen/web typecheck`: **PASS**
  - `pnpm --filter @nolen/web lint`: **PASS** (0 warnings, 0 errors)
  - `pnpm --filter @nolen/web build`: **PASS** (Next.js 16.4.6 webpack production build in `Dockerfile`, all 8 routes)
  - `pnpm --filter @nolen/web test:boundary`: **PASS** (2/2)
  - `pnpm --filter @nolen/server test:guardrails`: **PASS** (4/4)
  - `pnpm check:evidence`: **PASS** (41 engineering documents)
  - `pnpm test:e2e`: **PASS** (33/33 in 1.9m across `film.spec.ts` 6, `generation-inputs.spec.ts` 1, `local-pan-zoom.spec.ts` 1, `shot-review.spec.ts` 6, `story.spec.ts` 8, `ui-navigation.spec.ts` 11 covering UI-04 cases 1–9 against Compose `ui04-e2e` PG16 + worker + shared storage).

### Registered files and interfaces (Phase 1 / UI-01)

- `clients/lib/stage-lock.ts`: pure `stageLock()` and BigInt `computeBudgetSegments()`.
- `clients/scripts/stage-lock.test.mjs`: unit tests for `stageLock` and `BIGINT` budget segment calculations.
- `clients/components/workstation/icons.tsx`: zero-dependency Lucide-geometry SVG icons (`size-4`, `strokeWidth={1.75}`).
- `clients/components/workstation/budget-context.tsx`: `BudgetProvider` and `useBudget()` querying `moneyProjectionSchema`.
- `clients/components/workstation/state-badges.tsx`: `StoryStateBadge`, `AttemptStateBadge`, `AssetReviewBadge`, `KeyframePolicyBadge`, `ExecutionModeBadge`.
- `clients/components/workstation/pinned-budget-bar.tsx`: segmented Spent/Reserved/Available budget bar with exact `formatMicros`.
- `clients/components/workstation/film-shell.tsx`: sticky `FilmShell` with clickable `PipelineStepper` and lock-reason banner.
- `clients/components/storyboard/use-storyboard-state.ts`: extracted strangler state controller for `StoryboardWorkspace` calling `useBudget().refresh()`.
- `clients/components/storyboard.tsx`, `clients/components/budget.tsx`, `clients/app/films/[id]/brief/page.tsx`, `clients/app/unlock/page.tsx`, `clients/app/globals.css`, `tests/e2e/ui-navigation.spec.ts`: wrapped in `BudgetProvider` + `FilmShell`, `#production` target jump, single-source budget sync, expanded unlock redirect whitelist, and P2 regression E2E coverage.

### Registered files and interfaces (Phase 2 / UI-02)

- `clients/lib/reason-dialog.ts`: pure `validateReasonInput()`, `ASSET_REVIEW_MAX_REASON_LENGTH` (`1000`), and `WAIVER_MAX_REASON_LENGTH` (`2000`) matching contract limits.
- `clients/scripts/reason-dialog.test.mjs`: R1 unit tests covering empty, whitespace-only, valid trimmed, optional-reason, and per-contract `1000`/`2000` max-length inputs.
- `clients/components/workstation/icons.tsx`: added `XIcon` (`size-4`, `strokeWidth={1.75}`).
- `clients/components/workstation/reason-dialog.tsx`: controlled `ReasonDialog` modal (`document.body` portal, `inert` background isolation, `Tab`/`Shift+Tab` focus trap, trigger focus restoration on close, `Escape` isolation via `stopPropagation()`, immediate live `role="alert"` length/empty validation, character counter, and async error preservation).
- `clients/components/storyboard/use-storyboard-state.ts`: replaced `window.confirm` with `confirmDiscard()`, `discardPendingAttempt()`, `reloadCurrentRevision()`, and `handleBindReference(..., confirmedV1Upgrade)` returning `'NEEDS_V1_UPGRADE_CONFIRM'` for v1 upgrades.
- `clients/components/storyboard.tsx`, `clients/components/keyframe-review.tsx`, `clients/components/video-review.tsx`, `clients/components/create-film.tsx`: wired `ReasonDialog` for `Approve story`, `Waive finding`, `Discard` / `Discard local state`, `Reload current revision` (when `dirty`), v1 Bible upgrade, `Cancel saved request` / `Discard unreadable pending request`, and unified `Reject Keyframe` / `Reject Video` modals (replacing duplicated inline reject forms).
- `tests/e2e/helpers/dialogs.ts`: shared `confirmReasonDialog()` and `approveStoryViaDialog()` E2E helpers.
- `tests/e2e/generation-inputs.spec.ts`, `tests/e2e/local-pan-zoom.spec.ts`, `tests/e2e/shot-review.spec.ts`, `tests/e2e/story.spec.ts`, `tests/e2e/ui-navigation.spec.ts`: migrated all 6 native dialog handlers and added `UI-AT-04` tests for asset rejection (plus `Escape` isolation), pending attempt discard, and `Waive finding`.

### Registered files and interfaces (Phase 3 / UI-03)

- `clients/lib/gate1.ts`: type-only `@nolen/contracts` pure `computeGate1()`, `computeContinuityDiff()`, selective `syncStartFromPreviousEnd()`, and `computeEditImpact()` (including `removedShots` and `reorderedShots`).
- `clients/scripts/gate1.test.mjs`: R1 unit tests for Gate 1 blocking/warning gating, historical revision locking, unambiguous `intendedTransitions`, `!dirty` waivers, selective `MISMATCH`-only sync preserving `INTENDED_TRANSITION`/`WAIVED` & location/subjectIds invariants, and edit impact for spec edits, deletions, and reorderings.
- `clients/components/workstation/icons.tsx`: added `CheckCircleIcon`, `ChevronDownIcon`, `ChevronUpIcon`, `ImageIcon`, `SparklesIcon`, `GitBranchIcon`.
- `clients/components/storyboard/top-findings-drawer.tsx`: default-open collapsible Gate 1 checklist and continuity findings drawer with inline `Waive finding` action.
- `clients/components/storyboard/impact-preview-banner.tsx`: dirty revision fork, deleted-shot, reordered-shot (`ShotRevision` reuse notice), and affected-shot impact summary banner.
- `clients/components/storyboard/story-bible-panel.tsx`: 5-group Story Bible cards (`All` default filter, `Characters` first) with inline reference thumbnails and Reference Library upload panel.
- `clients/components/storyboard/continuity-strip.tsx`: Shot $N-1$ End $\rightarrow$ Shot $N$ Start diff strip with selective `Sync mismatches from Shot N-1 end` button and explicit location-sync invariant notice.
- `clients/components/storyboard/story-stage.tsx`: staged Story Planning workspace with phase-grouped toolbar (`1. Plan` | `2. Revision` | `3. Gate 1`), three-pane editor, explicit `htmlFor`/`id` select labels, and slotted `#production` panel.
- `clients/components/storyboard.tsx`: delegates Story & Bible rendering to `<StoryStage ... />` while retaining `#production` slot, `ReasonDialog`, and media review modals until `UI-04`.
- `tests/e2e/story.spec.ts`: added `UI-AT-05` E2E test verifying non-blocking `TARGET_DURATION` warning, Impact Preview (edits, removals, reorderings), $N-1 \rightarrow N$ continuity strip + selective sync preserving `INTENDED_TRANSITION`, and blocking `ERROR` gating until waived.

### Registered files and interfaces (Phase 4 / UI-04)

- `specs/ui-redesign/ui-04-plan.md`: locked UI-04 D1–D7 stage-split and matrix architecture plan.
- `clients/lib/production-stage.ts`: pure `formatProviderEstimate()`, `computeVideoProviderOptions()`, `buildShotMediaSummary()`, `matchesProductionFilter()`, `adjacentShotSelection()`, `pickRateCardForMode()`, `estimateRateCardCostMicros()`, and `EMPTY_SHOT_MEDIA_SUMMARY`.
- `clients/scripts/production-stage.test.mjs`, `packages/contracts/src/index.test.ts`: R1 unit tests for D4 revision scoping, D5 `$0.000000`/`—`/`Cheapest` rules, filter/navigation, and `formatMicros`.
- `clients/components/storyboard/production-stage.tsx`: `ProductionStage` readiness matrix (Continuity / Keyframe / Video), filter pills, side-by-side inspector with `Continuity` / `Keyframe` / `Video` lenses, D5 provider cost comparison strip, previous/next shot navigation, and Gate 1 lock banner.
- `clients/components/storyboard/story-stage.tsx`: removed `productionSlot` prop; added `Go to Production →` CTA (`onGoToProduction`).
- `clients/components/storyboard/use-storyboard-state.ts`: added `selectedLens`, `selectShotById()`, `goToKeyframe()`, and monotonic-token per-shot `refreshShot()` scoped via `buildShotMediaSummary`.
- `clients/components/storyboard.tsx`: client-only hash routing (`#story` / `#production`), single-stage rendering (D1), and workspace-level `ReasonDialog`, `KeyframeReviewModal`, and `VideoReviewModal`.
- `tests/e2e/helpers.ts`, `tests/e2e/ui-navigation.spec.ts`, `tests/e2e/generation-inputs.spec.ts`, `tests/e2e/local-pan-zoom.spec.ts`, `tests/e2e/shot-review.spec.ts`: added `openProduction()`, `production()`, `story()` helpers, migrated production locators, and added UI-04 cases 1–9 E2E coverage.

### UI-04 regression follow-up (R1, DEC-P01, DEC-P02, DEC-P06)

[DECIDED] Production reads the active saved story. Story keeps its local draft. Media summaries and automatic review opening must match the active story and shot revision. A completed attempt releases generation controls independently of media refresh.

| Case in [ui-navigation.spec.ts](../../tests/e2e/ui-navigation.spec.ts) | RED on UI-04 base `dedf244` |
|---|---|
| Dirty draft and selected shot survive stage switches | Expected the Production inspector to omit the unsaved prompt. It displayed the unsaved prompt and the draft duration. |
| An older attempt cannot replace successor shot media or open its review | Expected the successor row to retain `APPROVED`. It was unavailable after the older attempt completed. |
| A completed attempt releases Generate while its media refresh is pending | Expected Keyframe Review & Approval to be visible after `SUCCEEDED`. It was absent while the attempts GET was held. |

RED command on Compose PG16 with web, worker and shared storage: `pnpm test:e2e tests/e2e/ui-navigation.spec.ts --grep 'Dirty draft|older attempt|completed attempt' --reporter=line`.

GREEN: `pnpm test:e2e '--reporter=line,json'` passed **35/35** on all six suites in 2.0 minutes (6 film, 1 generation-inputs, 1 local-pan-zoom, 6 shot-review, 8 story, 13 ui-navigation). The `ui04-p2-isolated` stack used PostgreSQL 16, a worker and shared media storage. Its application image was built from `dedf244` plus the UI-04 fixes in this follow-up. Only the temporary test stack exposed a loopback database port for Playwright's direct database check.

Other gates: **PASS** for Docker build, web typecheck and lint, client unit tests (22/22), contracts (24/24), runtime boundary (2/2), server guardrails (4/4), evidence tests (4/4), and documentation evidence checks (41 files).

- [StoryboardWorkspace](../../clients/components/storyboard.tsx) and [ProductionStage](../../clients/components/storyboard/production-stage.tsx) render the saved production projection and map the selected shot by ID.
- [useStoryboardState](../../clients/components/storyboard/use-storyboard-state.ts) uses saved specs for previews and dispatch, scopes media results to their story and shot revision, and handles terminal attempt status before the media refresh finishes.

## Handoff

Use the [canonical workflow](../../.agents/rules/plan-breakdown-handoff.md).
Branch: `feature/ui-redesign` (branched from `origin/main@55cc2aa`, Phase 1 committed at `47f34d4`, Phase 2 committed at `66104af`, Phase 3 committed at `5479931`).
Phase 4 (`UI-04`) completes the Story & Bible vs Production stage split (`D1`–`D7`), unblocked for Phase 6 (`UI-06`).
