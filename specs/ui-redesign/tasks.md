# UI-001 tasks

Status: IN_PROGRESS
Source: [spec](spec.md)

## Tasks

| Task | Tier | Scope & Dependency | Goal / Deliverable | Verification / Acceptance | Status |
|---|---|---|---|---|---|
| UI-01 | R1 | REQUIRED | Pure `stageLock` + `resolveStageBanner` + `computeBudgetSegments` (BigInt) + `createBudgetSyncGuard` + unit tests, `BudgetProvider`, `StateBadges`, `PinnedBudgetBar`, `FilmShell`, `useStoryboardState`, wrap `/brief`, `/budget`, `/storyboard` | `stage-lock.test.mjs` (7/7), `typecheck`, `lint`, `build`, `test:boundary` (2/2), `test:guardrails` (4/4), `check:evidence` (40 docs), Playwright E2E (23/23 across 6 suites), `compose-smoke` PASS (`UI-AT-01`, `UI-AT-02`, `UI-AT-03`) | DONE |
| UI-02 | R1 | REQUIRED (depends on UI-01) | `ReasonDialog` replacing `window.confirm` / `window.prompt` + migrate 6 E2E dialog handlers across 5 suites (`story`, `generation-inputs`, `local-pan-zoom`, `shot-review`, `ui-navigation` x2) | Playwright 6 suites PASS (`UI-AT-04`) | PENDING |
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

## Handoff

Use the [canonical workflow](../../.agents/rules/plan-breakdown-handoff.md).
Branch: `feature/ui-redesign` (branched from `origin/main@55cc2aa`).
Phase 1 (`UI-01`) implements the strangler foundation with zero breaking changes to existing E2E selectors or backend contracts.
