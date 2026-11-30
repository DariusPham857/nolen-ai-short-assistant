# UI-001 tasks

Status: IN_PROGRESS
Source: [spec](spec.md)

## Tasks

| Task | Tier | Scope & Dependency | Goal / Deliverable | Verification / Acceptance | Status |
|---|---|---|---|---|---|
| UI-01 | R1 | REQUIRED | Pure `stageLock` + `resolveStageBanner` + `computeBudgetSegments` (BigInt) + `createBudgetSyncGuard` + unit tests, `BudgetProvider`, `StateBadges`, `PinnedBudgetBar`, `FilmShell`, `useStoryboardState`, wrap `/brief`, `/budget`, `/storyboard` | `stage-lock.test.mjs` (7/7), `typecheck`, `lint`, `build`, `test:boundary` (2/2), `test:guardrails` (4/4), `check:evidence` (40 docs), Playwright E2E (23/23 across 6 suites), `compose-smoke` PASS (`UI-AT-01`, `UI-AT-02`, `UI-AT-03`) | DONE |
| UI-02 | R1 | REQUIRED (depends on UI-01) | `ReasonDialog` replacing `window.confirm` / `window.prompt` + inline rejection forms + migrate 6 E2E dialog handlers across 5 suites (`story`, `generation-inputs`, `local-pan-zoom`, `shot-review`, `ui-navigation` x2) | `reason-dialog.test.mjs` (4/4), `typecheck`, `lint`, `build`, `test:boundary` (2/2), `test:guardrails` (4/4), `check:evidence` (40 docs), Playwright E2E (25/25 across 6 suites) PASS (`UI-AT-04`) | DONE |
| UI-03 | R1 | REQUIRED (depends on UI-02) | `StoryStage`: phase-grouped actions, top findings drawer, 5-group Bible cards with reference thumbnails, `computeGate1`, $N-1 \rightarrow N$ continuity strip, Impact Preview | Unit `computeGate1` + E2E (`UI-AT-05`) | PENDING |
| UI-04 | R1 | REQUIRED (depends on UI-03) | `ProductionStage` matrix (Continuity / Keyframe / Video) + side-by-side inspector + prev/next shot navigation | E2E `ui-navigation.spec.ts` + retained suites | PENDING |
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

## Handoff

Use the [canonical workflow](../../.agents/rules/plan-breakdown-handoff.md).
Branch: `feature/ui-redesign` (branched from `origin/main@55cc2aa`, Phase 1 committed at `47f34d4`).
Phase 2 (`UI-02`) removes all native `window.confirm` / `window.prompt` calls and duplicated inline reject forms in `clients/`, unblocked for Phase 3 (`UI-03`).
