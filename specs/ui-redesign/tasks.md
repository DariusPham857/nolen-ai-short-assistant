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
| UI-06 | R2 | REQUIRED (depends on UI-04) | Mobile (`390px`) review/approve polish, Anti-Slop audit, evidence check | `pnpm check:evidence` PASS, five reviewed screenshots, Compose E2E 35/35 on six suites | DONE |

### Production — Shot Matrix và Inspector

Source: [Approved Production scope, steps 1–3](shot-matrix-visual-plan.md), [UI-04](ui-04-plan.md), and [Shot Review](../shot-review/spec.md). This slice covers FR-11, DEC-P01, DEC-P03 and DEC-P06. Matrix rows and Inspector controls continue to consume the approved saved revision and workspace callbacks.

| Scope | File and responsibility | Verification |
| --- | --- | --- |
| R1 · Selection and layout | [ProductionStage](../../clients/components/storyboard/production-stage.tsx) coordinates saved shot data and filters. [ProductionMatrix](../../clients/components/storyboard/production-matrix.tsx) groups rows by scene and renders keyboard-operable media cards. [ShotInspector](../../clients/components/storyboard/shot-inspector.tsx) shows controls for the selected lens and preserves recovery actions. | [Production browser tests](../../tests/e2e/ui-navigation.spec.ts) cover scene and lens selection, mobile focus, the blocker, filter behavior, and 1440/1024/390px widths. |
| R1 · Media revision filtering | [Shot media projection](../../clients/lib/production-stage.ts) exposes pending and selected media separately. Keyframe cards load an image when available. The Video card uses a film placeholder because the asset response exposes the clip URL without a poster. An active clip can be previewed in the Video Inspector. | [Production unit tests](../../clients/scripts/production-stage.test.mjs) cover pending media, revision scoping, approval and selected URLs. |

Test-first evidence on baseline `b91c5fc` with the new assertions

- `node --experimental-strip-types --test clients/scripts/production-stage.test.mjs` failed because `pendingKeyframeMediaUrl` was `undefined` where the test expected `/current.png`.
- The new Production Chromium test reached the approved storyboard on PostgreSQL 16 and failed at the scene header assertion. The baseline matrix had no button named `Opening`.

Local review caught a regression in UI-04 case 8. The first matrix version suppressed a `SUCCEEDED` badge when an asset was already `APPROVED`. The media cards now display the attempt and review badges independently. The existing regression test still requires both statuses after the delayed refresh.

Local code and architecture checks passed: the isolated Docker build from `b91c5fc` plus the Production files, web typecheck and lint, 23 client unit tests, 2 web runtime-boundary checks, 4 architecture guardrail checks, 4 evidence validator tests, and 44 engineering document checks.

Chromium on PostgreSQL 16 with the Docker web/worker and FFmpeg verified all 37 browser cases across two runs. The full suite passed 36 cases. The remaining Film validation case hit the unlock rate limiter on a reused web process. After restarting that test web, all six Film cases passed. The [generation-inputs test](../../tests/e2e/generation-inputs.spec.ts) now waits for the successful attempt admission response before closing its intercepted request.

Production is ready for review. The Story cards, Export layout and Costs contract checks are covered in later steps of the [design plan](shot-matrix-visual-plan.md#4-plan-triển-khai-và-tiêu-chí-nghiệm-thu).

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

### UI-04 approval timing in CI (R1)

[CI run #120](https://github.com/DariusPham857/nolen-ai-short-assistant/actions/runs/46655407463) recorded the second Production click before the successor Storyboard refresh completed. Gate 1 still held the previous state at the click. The final failure snapshot showed the approved successor while the Story stage was still mounted.

The [UI-04 regression](../../tests/e2e/ui-navigation.spec.ts) holds the approval refresh, checks that Production stays locked after the dialog closes, and waits for the visible `APPROVED` state before navigating. The original assertions still verify that the older attempt cannot replace successor media or open its review. The focused case passed 3/3 on a Compose build of `c3be4d6` with PostgreSQL 16 and the worker.

### UI-06 short plan

[DECIDED] Scope is Producer review and approval at 390 CSS pixels, covering the Story confirmation, Production navigation, keyframe and video review, and rejection reason. Sources are [UI-001 spec](spec.md), [DESIGN.md](../../docs/design/DESIGN.md) and [DEC-P01](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md#16-dec-p01--ai-co-pilot-operating-model-approved-2026-11-18).

1. Verify the existing review flow at 390px. Keep the preview and review controls reachable without horizontal scrolling. Use a persistent action area in each asset review and a viewport-bounded reason dialog.
2. Audit the touched flows against DESIGN.md §5 and keep Story, Attempt, and Asset Review states distinct. Check touch targets, focus and mobile inspector navigation.
3. Exercise the 390px approval/rejection paths in the existing Playwright suites, capture screenshots, and run all six suites on isolated Compose PG16 with worker and shared media storage. Record actual results before closing UI-06.

#### UI-06 Anti-Slop audit

The audit covers Story approval confirmation, Production matrix and inspector, keyframe/video review, and the rejection reason dialog. Criteria are from [DESIGN.md §5](../../docs/design/DESIGN.md#5-non-negotiable-anti-slop-craft-floor).

| Criterion | Observed change |
|---|---|
| Matte surfaces | Zinc panels and fine borders, amber primary actions, rose rejection actions. The budget's reserved stripe retains its financial meaning. |
| Honest metrics and mode | Review decisions, attempt state, and budget remain distinct. Removed the repeated Production mode badge and retained the pinned shell badge. Keyframe review identifies REPLAY fixtures from asset provenance. |
| Purposeful grouping | The media and metadata scroll inside the review panel. The approval controls stay outside that scrolling area. Video history uses simple dividers instead of individually framed rows. |
| Loading feedback | Asset loading uses an aspect-ratio-matched skeleton and a screen-reader status. Existing generation stays asynchronous. |
| Icons and touch targets | Review and dismissal use existing outlined icons with accessible names. Approval, rejection, and dialog close targets are 44px. Selecting a mobile matrix row moves focus to the named inspector region. |

#### UI-06 mobile evidence

Chromium touch viewport at 390 × 844 CSS pixels. The blue media is the repository REPLAY fixture and a local FFmpeg render made from that fixture.

- [Story approval](../../docs/design/evidence/ui-06/01-story-approval.png)
- [Production matrix](../../docs/design/evidence/ui-06/02-production.png)
- [Keyframe review](../../docs/design/evidence/ui-06/03-keyframe-review.png)
- [Video review](../../docs/design/evidence/ui-06/04-video-review.png)
- [Rejection reason](../../docs/design/evidence/ui-06/05-rejection-reason.png)

[LP-AT-07 / UI-06](../../tests/e2e/local-pan-zoom.spec.ts) exercises confirmation, Production navigation without horizontal overflow, 44px actions in the viewport, keyframe approval, rejection reason validation and cancellation, and local video approval. On baseline `d504aa6`, the first confirm target measured 40px against the 44px assertion.

`pnpm test:e2e '--reporter=line,json'` **PASS** on `ui06-e2e` (PostgreSQL 16, worker, shared media storage), 35/35 in 2.1 minutes across all six suites. The final application image used `d504aa6` plus the scoped UI-06 changes. The direct-database test used a dedicated loopback port. Docker build, web typecheck and lint, client unit tests (22/22), runtime boundary (2/2), server guardrails (4/4), evidence tests (4/4), and documentation evidence (41 files) also passed.

### Story & Bible cards and finding navigation

Source: [UI-AT-05a and UI-AT-05b](spec.md#acceptance-criteria), [Story Planning](../story-planning/spec.md), and [DEC-P01](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md#16-dec-p01--ai-co-pilot-operating-model-approved-2026-11-18).

- [StoryStage](../../clients/components/storyboard/story-stage.tsx) presents scene totals and canonical shot numbers through [StoryShotCard](../../clients/components/storyboard/story-shot-card.tsx). Existing edit, validation, and approval handlers continue to own mutations.
- [Gate 1 helpers](../../clients/lib/gate1.ts) resolve shot paths against the saved revision and find the visible shot by its identity. They also reuse the impact calculation's Bible membership to index shot usage. [Gate 1 drawer](../../clients/components/storyboard/top-findings-drawer.tsx) prioritizes blockers and links to resolvable shot or entity destinations. [Story Bible](../../clients/components/storyboard/story-bible-panel.tsx) exposes reference usage and reveals the destination group on an entity jump.
- Baseline Chromium on PostgreSQL 16 reached the blocked Gate 1 state and failed waiting for an action to open Shot 2. The baseline drawer displayed the finding and its path. [Story E2E](../../tests/e2e/story.spec.ts) now checks the target and focus, entity navigation from another group and stale-link removal after reordering. [Generation Inputs E2E](../../tests/e2e/generation-inputs.spec.ts) checks shared uploaded-reference usage and a jump to the referenced shot.
- Verification passed on an isolated Docker build from `b91c5fc` plus the Story UI files with PostgreSQL 16, the worker and shared storage. Chromium passed 36/36 across all six suites in 2.6 minutes. Web typecheck and lint, 24 client unit tests, two runtime-boundary checks, four guardrail checks and 43 engineering document checks passed.
- A separate diff and caller review confirmed that finding navigation and usage display are read-only. There are no contract, schema or approval rule changes. Timeline & Export remains the next UI slice.

### Costs overview and attempt ledger

Source: [UI-AT-COSTS-01–02](spec.md#acceptance-criteria), [FR-09](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md), and [Financial Integrity API](../financial-integrity/spec.md#api-contract). R1, DEC-P02 and DEC-P05.

- [CostsWorkspace](../../clients/components/workstation/costs-workspace.tsx) reads film-level ledger events and displays the same projection as the [pinned budget bar](../../clients/components/workstation/pinned-budget-bar.tsx). [CostAttempt](../../clients/components/workstation/cost-attempt.tsx) reads current financial state only for the selected attempt. It keeps signed, chronological ledger events separate from the attempt and billing statuses. The [USD formatter](../../clients/lib/format-usd.ts) handles the full signed PostgreSQL bigint range.
- [Financial API tests](../../servers/src/financial/financial.integration.test.ts) verified that all three endpoints return `200` to the owner, `401` without a session, and `404` to a valid non-owner. The full financial integration file passed 25/25 on PostgreSQL 16, including charge corrections and pending-liability coverage.
- The baseline [browser test](../../tests/e2e/ui-navigation.spec.ts) reached the film Brief and found an upcoming-stage button in place of the Costs link. The updated test covers owner navigation before Story approval, unknown film and no-session states, narrow-screen ledger navigation, and projection refresh without mixing old and new results.
- Chromium passed 40/40 across all six suites on the isolated Docker build from `1128d90` plus the scoped Costs files, with PostgreSQL 16 and the REPLAY worker. Web and server lint, web typecheck, 26 client unit tests, two runtime-boundary checks, four guardrail checks, four evidence validator tests, and 45 engineering document checks passed.
- [EP-07 reporting plan](../ep07-reporting-plan.md) tracks the separate manifest and baseline comparison work.

## Handoff

Use the [canonical workflow](../../.agents/rules/plan-breakdown-handoff.md).
Branch: `feature/ui-redesign` (branched from `origin/main@55cc2aa`, Phase 1 committed at `47f34d4`, Phase 2 committed at `66104af`, Phase 3 committed at `5479931`).
Phase 6 (`UI-06`) completes the 390px review polish. The mobile evidence uses Chromium touch emulation.


### UI-07 — Collapsible Script & Bible

Sources: [UI-07 spec](spec.md#ui-07--collapsible-script--bible-proposed-owner-approved-implementation-scope), FR-03, DEC-P01/DEC-P03. Scope REQUIRED: eight disclosures, mounted forms, finding navigation and regression evidence. Scene/Shot/inspector redesign is UNRELATED and deferred.

- RED: UI-AT-07 | FR-03 / DEC-P01 | `pnpm exec playwright test --config build/ui07.config.ts tests/e2e/story.spec.ts --grep UI-AT-07 --reporter=line` on isolated Docker PostgreSQL 16 + baseline `nolen-fc001:local`, test-only canonical-origin proxy | assertion failed: `getByTestId('story-section-script')`, expected `open=""`, element not found. Earlier missing-contract-build and operator-token failures were environment failures, not RED evidence.
- GREEN: isolated PostgreSQL 16 (`nolen-ui07-db`), REPLAY app/worker and shared test media. `pnpm exec playwright test --config build/ui07.config.ts tests/e2e/story.spec.ts tests/e2e/generation-inputs.spec.ts --reporter=line` PASS 10/10 (17.5s). Includes repeat finding navigation, upload progress while closed, error reveal, successful retry/binding, bound thumbnail, keyboard Enter/Space/Tab, blocked-edit navigation, mounted file/draft preservation, new-definition focus and 390px overflow.
- Quality: `pnpm typecheck`, `pnpm lint`, `git diff --check`, and `docker build -t nolen-ui07:local .` PASS. `node --test clients/scripts/gate1.test.mjs` PASS 9/9. Isolated `/api/health/live` returned `ok`; `/api/health/ready` returned `ready` with database connected and storage writable. No paid provider calls.
- Ownership: [StorySection](../../clients/components/storyboard/story-section.tsx) owns native disclosure rendering and typed presentation defaults/all-open maps; [StoryStage](../../clients/components/storyboard/story-stage.tsx) owns mount-local open state and error/entity reveal; [StoryBiblePanel](../../clients/components/storyboard/story-bible-panel.tsx) renders the five groups, previews and existing edit/upload controls. Workspace keys StoryStage by Film ID. Internal filter props become disclosure-state props; no public API/schema migration.
- Read-only review: checked the final diff, callers and regression tests separately. Edit restrictions remain on the Scene/Shot and inspector fieldsets and individual disclosure bodies; disclosure controls remain usable. Native details keeps form DOM mounted, and the entity focus effect runs only for a new navigation request. No BLOCK/CONTAIN findings or new debt identified. Initial screenshots exposed sticky-header overlap; final screenshots explicitly align the section below the pinned shell.
- Visual evidence, same canonical 45s fixture: [before desktop](../../docs/design/evidence/ui-07/before-desktop.png), [before mobile](../../docs/design/evidence/ui-07/before-mobile.png), [after desktop](../../docs/design/evidence/ui-07/after-desktop.png), [after mobile](../../docs/design/evidence/ui-07/after-mobile.png), [all collapsed](../../docs/design/evidence/ui-07/after-collapsed-overview.png). Desktop 1440×1000; mobile 390×844. The collapsed overview is cropped to the content column. Screenshot-framing follow-up: UI-AT-07 PASS 1/1 (2.8s).
- Local implementation/verification complete in implementation commit `587e108`; [PR #35](https://github.com/DariusPham857/nolen-ai-short-assistant/pull/35) is open against main. CI must be checked on the final pushed head; merge and release remain separate gates.
