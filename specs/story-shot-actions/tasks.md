# Story shot action tasks

Status: IMPLEMENTED — local required gates PASS; remote exact-head CI is tracked on the draft PR.
Source: [spec](spec.md), [risk tiers](../../.agents/rules/risk-based-tdd-amdd.md).

## Tasks
| Task | Tier | Scope | Verification | Status |
|---|---|---|---|---|
| SA-T1 | R1 | REQUIRED: approved spec and regression reproduction | Actual RED before source edits | DONE |
| SA-T2 | R1/R2 | REQUIRED: row controls and editor context | SA-01–04; existing Story regression | DONE |
| SA-T3 | R1/R2 | REQUIRED: build, read-only review and handoff | Build/lint/client checks, PG16 browser, responsive check | DONE |

## Handoff
Branch codex/story-shot-actions from origin/main f502ca1. Preserve separate approved palette and Budget/link fixes in localhost runtime. Test in isolated REPLAY database, never mutate the user's Film for verification. No paid inference. Record actual evidence and file interfaces here.


## RED evidence
SA-01 / FR-11 / DEC-P01/P03: direct Playwright against isolated PostgreSQL 16/REPLAY worker and baseline UI failed `expect(...Actions for Shot 2).toBeVisible(): Expected visible; element(s) not found` (5s assertion, 8.7s run). Log saved under untracked .tmp/shot-actions-red-assert.log. Earlier click/focus timeouts and pnpm junction resolution failure are setup/reproduction notes, not assertion RED evidence.

SA-03 follow-up RED: after a cross-scene move the selected Shot 10 was active but `toBeFocused()` reported inactive. The row is remounted under another Scene, so focusing the old trigger cannot work. Capture the shot-tree element before editing, then focus the selected row after the move. Test fixture first needed its new shot-revision map entry; the previous missing-map restore failure and exact getByLabel selector mismatch were not product defects. SA-01 now waits for the saved DRAFT state before reading history; this fixes a premature test read, not product save behavior.


## Verification and review

- SA-01–04 plus existing Story, generation-input and workspace-navigation cases: **32/32 PASS (1.2m)** against isolated PostgreSQL 16, real worker/FFmpeg and the final production test image. Browser operations use REPLAY/mocks, never paid inference. Original assertions about drafts, approval/history, recovery, reference focus and media races remain intact; row controls are explicitly opened and shot selection uses exact names.
- Keyboard case: **3/3 repeated PASS** after waiting for approval completion and verifying the trigger is enabled/focused before Enter. An earlier 31/32 run did not open the menu after the keyboard focus step. The approval helper only waited for the dialog to hide; setup now also verifies APPROVED and enabled/focused controls before Enter. Three repeats and the final clean 32-case run pass; the earlier failure is not a passing-run claim. After removing two unnecessary menu openings in the adapted UI-AT-05 case, its complete impact/continuity regression passed again (6.5s).
- Repository lint **PASS**; client unit/runtime checks **44/44 PASS**; production Docker build/typecheck **PASS** for the feature test image and the current-theme localhost image. Evidence validation **53 documents PASS**, structure/file links only; git diff --check **PASS**.
- Localhost ready **PASS**, database connected and storage writable. Browser inspected the live contextual menu without mutating or saving the user's shots. All **51 existing input/select/textarea values and checkbox states** matched before/after refresh; the pre-existing unsaved draft remained present. Menu Escape returned focus to its trigger. Approved palette, centered Budget and action-link centering stayed in the runtime.
- Separate read-only implementation review checked row ownership, local legacy angle state, move/remove focus, document-listener cleanup, disabled/historical guards, locale and connected tests. No remaining BLOCK/CONTAIN identified; this is AI review, not human release/design acceptance. No new process, package or operating cost for the two-engineer team.
- Rollback: revert this feature's client changes and rebuild web; no schema, data, ledger or provider rollback is required. Drag/drop, free workflow and Vercel redeployment remain deferred. Do not infer remote CI PASS from local checks.

## Files and interfaces

All mappings inherit FR-11 / DEC-P01/P03 from [spec](spec.md). No HTTP, database or provider contract changes.

| Files | Ownership / interface |
|---|---|
| [StoryShotActions](../../clients/components/storyboard/story-shot-actions.tsx) | Row-local disclosure and legacy angle; existing onEdit/onSelect callbacks for up/down/duplicate/remove/cross-scene moves. Escape/outside/blur cleanup and focus restoration. |
| [StoryShotCard](../../clients/components/storyboard/story-shot-card.tsx) | ReactNode actions slot beside the selection control; room for trigger; canonical order unchanged. |
| [StoryStage](../../clients/components/storyboard/story-stage.tsx) | Pass row-specific scene/shot coordinates; remove footer operations; show selected Scene/Shot context in the existing focus target. |
| [Coordinator](../../clients/components/storyboard.tsx), [controller](../../clients/components/storyboard/use-storyboard-state.ts) | Remove only the lifted duplicate-angle UI state/wiring now owned by each row; story edits, save/retry and approval callbacks unchanged. |
| [Locale copy](../../clients/lib/workspace-copy.ts) | Two VI/EN dynamic interface templates; user Film/Shot content is not translated. |
| [New regressions](../../tests/e2e/story-shot-actions.spec.ts) | Non-selected-row targeting, unsaved draft and approved history, keyboard/focus, legacy angle, multi-scene guards and narrow VI disclosure. |
| [Story](../../tests/e2e/story.spec.ts), [reference inputs](../../tests/e2e/generation-inputs.spec.ts), [navigation](../../tests/e2e/ui-navigation.spec.ts) | Adapt interaction entry points and editor heading to the approved UX; retain original semantic/recovery/impact assertions. |
| [Feature registry](../README.md), [spec](spec.md), this task file | Approved scope, evidence and next owner-review dependency. |
