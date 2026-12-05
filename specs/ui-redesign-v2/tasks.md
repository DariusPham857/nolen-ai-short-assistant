# UI-002 tasks

Status: IMPLEMENTED — local verification PASS; remote exact-head checks are recorded on PR #37.
Source: [spec](spec.md), [workflow](../../.agents/rules/plan-breakdown-handoff.md).

## Tasks

| Task | Tier | Scope & dependency | Deliverable | Verification / acceptance | Status |
|---|---|---|---|---|---|
| UI2-01 | R1/R2 | REQUIRED | Spec, typed locale and integrated shell | Locale unit/browser tests; UI2-AT-06/08 | DONE |
| UI2-02 | R1 | REQUIRED; UI2-01 | NLE, shared media identity, Overview, reference comparison | Projection tests and focused Playwright PASS; UI2-AT-01/02/04/05 | DONE |
| UI2-03 | R1 | REQUIRED; UI2-02 | Sequential playback and seek/failure boundaries | Unit/browser tests PASS; UI2-AT-03/04 | DONE |
| UI2-04 | R1/R2 | REQUIRED; UI2-01 | Story/Export/Costs and complete translations | Workflow/browser tests; UI2-AT-06/07/08 | DONE |
| UI2-05 | R1/R2 | REQUIRED; all | Separate read-only review and full checks | typecheck/lint/build, boundary/guardrail/evidence, PG16 E2E, health | DONE |

## Test-first evidence
- UI2-AT-03/04: `node --experimental-strip-types --test clients/scripts/nle-timeline.test.mjs` produced 4 failures before implementation. Asset identity assertion: `undefined !== approved`; newest pending media: `undefined !== new`. This establishes missing projection behavior. Initial missing-package run was environment setup, not RED evidence.
- Projection GREEN: 9/9 timeline and existing production tests passed. Web typecheck and lint passed after building workspace contract/server packages. This was an intermediate projection-only check; current browser evidence is recorded below.

- API error preservation RED: `workspace-error.test.mjs` failed with `undefined !== VERSION_CONFLICT` and missing safe fallback before `readApiFailure` was added. GREEN: 2/2 passed; source typecheck passed.
- Isolated initial NLE browser slice: 4/4 passed. Broader image snapshot: 50/52 passed. Remaining tests assumed the old matrix default and Script→Bible tab order; updated to select shots through NLE and assert the new Scene editor tab order while retaining review/recovery/keyboard assertions. The two updated cases subsequently passed in the 14-case focused run.
- Initial broad run was stopped after missing direct test DATABASE_URL and a proxy Host rewrite invalidated security-case observation. Test-only PostgreSQL now binds 127.0.0.1:55440; proxy rewrites only the normal test Host and preserves intentionally invalid Host/Origin. These initial failures are not product PASS evidence.

- UI2-AT-04 own-attempt metadata RED: missing `previewVideo.attemptState` asserted `undefined !== SUCCEEDED` when a newer regeneration failed. Source projection now joins the output to its own attempt for state/provider/mode.

- UI2-AT-06 literal-name RED: reference name `$&` was expanded as a replacement token in translated labels. A function replacement now preserves literal user text; locale regression test covers it.

- UI2-AT-07 evidenced PREREQUISITE: Storyboard can arrive before Film inputs. Browser RED with the Film GET held returned `Expected disabled; Received enabled` for the proposal control; a prior fast click surfaced `Wait for Film details`. Shared action availability now waits for Film data. No server/mutation policy changed.

- Seek diagnosis: Chromium reported `currentTime:0`, `duration:1`, `seekable:[[0,0]]` for the existing whole-file media response, even with Content-Length. A controlled Accept-Ranges response allowed seeking. UI buffering current/next videos as Blob URLs supports seek without changing the backend media contract. The Blob-backed short-clip hold case subsequently passed in the focused browser run.
- UI2-AT-05 review comparison RED: bound reference selector absent in Keyframe Review despite a valid saved-shot binding. Shared ReferenceAnchor now stays beside the candidate in both review dialogs; opening review also pauses the sequence to preserve review context.

- UI2-AT-02 proportional timeline RED: a 1s and 3s shot both measured the same width (`Expected: 3; Received: 1`). Removed the 96px clamp and use 48px per second with a 48px minimum; the browser test checks the 3:1 ratio alongside 20-shot keyboard/responsive coverage.
- The first complete 60-case run had one failing case: EP-06 blocked refresh used error mocks without the contract-required `requestId`. Both mocks now implement the existing API envelope; the focused export case passed without a product-code change. This invalid-fixture failure is not evidence of a product regression or a passing full suite.
- Budget adjustment UI copy now uses the same locale and structured public-error reader. No money arithmetic, PATCH payload or audit policy changes. CI now explicitly runs all client unit/runtime regression files.

## Current verification

- Earlier focused Chromium run against PostgreSQL 16/worker/FFmpeg: **14/14 PASS** (17.0s), including the two original matrix/tab-order regressions, seek/hold, decoder failure, 20 shots/multiple references, review comparison/pause, locale/storage/drafts, Film readiness and export shot links.
- Client unit/runtime checks on the final locale source: **40/40 PASS**. The full repository lint and web typecheck passed; web lint was repeated successfully after the final dialog copy change.
- Contracts: **24/24 PASS**; guardrails **4/4 PASS** after running outside the sandbox that denied esbuild access to parent directories; evidence **49 documents PASS** (structure/file links only).
- Full final Chromium workflow regression: **61/61 PASS (4.8m)** on 2026-12-05, PostgreSQL 16 with real worker/FFmpeg. Includes current media/review races, keyframe gating, exact budget/ledger, Export approval proof/manifest/checksums, master seek to 10s plus advancing playback, both VI legacy-draft confirmation cases, 20-shot 3:1 timeline sizing, all four viewports and existing Create/Quick Create workflows. This is REPLAY/mocked-provider plus deterministic local media evidence, not paid-provider acceptance.
- Runtime source: `732de74`; final run includes the master-player locator correction committed with this handoff. `nolen-ui2:locale-final` production build PASS (image manifest list `8965ebe3fa0be17ee34516b559de547bc014b79bd8584743dc589d48a0d13628`); promoted only to the isolated test stack. Client unit/runtime 40/40, web typecheck/lint and the previous all-package lint are green. No runtime source changed after the final build/browser snapshot.
- Health live **PASS**, ready **PASS**: database connected and storage writable via the canonical-Host test proxy. Direct requests to the alternate backend port correctly rejected its noncanonical Host; this was not a health failure.
- A preceding 61-case run had **60 PASS / 1 FAIL** because `getByLabel('Completed export')` matched both a video and a region. The final test explicitly locates the named video; it retains visibility, metadata, seek, advancing playback and checksum assertions. Final 61/61 supersedes that invalid-selector run.
- Reviewed saved desktop/reference, mobile review and completed-export browser artifacts. Layout/reference screenshots with synthetic 20-shot data establish presentation behavior only. No human design approval or real-model quality/price benchmark is claimed.
- [Draft PR #37 checks](https://github.com/DariusPham857/nolen-ai-short-assistant/pull/37/checks) are the authoritative live record for exact-head GitHub checks and uploaded browser evidence; do not reuse a previous-SHA result as a new-head PASS.

## Handoff
Branch codex/ui-redesign-v2, baseline origin/main 93eacc7. Separate worktree preserves original checkout changes. Draft [PR #37](https://github.com/DariusPham857/nolen-ai-short-assistant/pull/37) targets main; no merge or deployment has been performed. No backend/schema/provider mutations planned. See spec for FR/DEC mapping.


## File ownership and client interfaces

All mappings inherit FR-11 and DEC-P01/P02/P03/P05/P06/P08 from [spec](spec.md). No public HTTP routes, database schemas, ledger rules, provider dispatch policies or export artifacts change.

| Files | Responsibility / interface |
|---|---|
| [layout](../../clients/app/layout.tsx), [CSS](../../clients/app/globals.css) | Persistent locale provider; workspace header/layout and responsive NLE grid. |
| [navigation](../../clients/components/navigation.tsx), [FilmShell](../../clients/components/workstation/film-shell.tsx) | Localized navigation, stage locks, language choice and pinned budget. |
| [locale model](../../clients/lib/workspace-locale.ts), [copy](../../clients/lib/workspace-copy.ts), [locale provider](../../clients/components/workstation/workspace-locale.tsx) | WorkspaceLocale, typed shared messages, English-source Vietnamese UI dictionary and browser preference. Film content is excluded. |
| [API errors](../../clients/lib/api.ts), [error renderer](../../clients/components/workstation/workspace-error.tsx) | ApiResponseError / WorkspaceErrorValue, validated code/message preservation; translated known failures with original safe diagnostics. String errorMessage remains compatible. |
| [media projection](../../clients/lib/production-stage.ts) | PreviewMedia joins its own attempt metadata; PreviewTimelineItem and canonical offset resolution. |
| [Storyboard coordinator](../../clients/components/storyboard.tsx) | Pass saved-shot references/review state; consume export shot links without changing domain selection APIs. |
| [controller](../../clients/components/storyboard/use-storyboard-state.ts) | Preserve typed errors and wait for Film inputs before action availability. Existing retry identities, expected revisions, drafts and dispatch remain authoritative. |
| [Production](../../clients/components/storyboard/production-stage.tsx), [matrix](../../clients/components/storyboard/production-matrix.tsx) | NLE/Overview share selection, filters and readiness; referenceAssets/reviewOpen are presentation inputs. |
| [NLE stage](../../clients/components/storyboard/nle-preview.tsx) | Read-only canonical playback, seek, keyboard timeline, media fallback/failure and pause on review/context changes. |
| [video buffers](../../clients/components/workstation/use-video-buffers.ts), [master player](../../clients/components/workstation/buffered-video.tsx) | At most current/next local videos buffered as Blob URLs; abort/revoke on replacement/unmount. Master playback reuses this read-only facility. |
| [reference anchor](../../clients/components/workstation/reference-anchor.tsx) | Shared bound-reference selection for stage and review; retains image aspect ratio, never edits bindings. |
| [Inspector](../../clients/components/storyboard/shot-inspector.tsx) | Reuse preview/generate/review/recovery controls; localized labels and structured errors. |
| [Story stage](../../clients/components/storyboard/story-stage.tsx), [Bible](../../clients/components/storyboard/story-bible-panel.tsx) | Two-region authoring layout; translations and typed reference errors; original edit/save/bind callbacks. |
| [sections](../../clients/components/storyboard/story-section.tsx), [shot cards](../../clients/components/storyboard/story-shot-card.tsx) | Localized collapsible headings and shot summaries; draft content remains controlled by the existing controller. |
| [continuity](../../clients/components/storyboard/continuity-strip.tsx), [findings](../../clients/components/storyboard/top-findings-drawer.tsx), [impact](../../clients/components/storyboard/impact-preview-banner.tsx) | Localized deterministic findings/checklist/impact; no new validator or stale-cost calculations. |
| [Keyframe review](../../clients/components/keyframe-review.tsx), [Video review](../../clients/components/video-review.tsx) | Optional saved-shot references beside the current candidate, translated dialogs/errors; existing append-only review/select endpoints. |
| [ReasonDialog](../../clients/components/workstation/reason-dialog.tsx), [badges](../../clients/components/workstation/state-badges.tsx) | Preserve reason validation/focus behavior and separate lifecycle states; translate interface text only. |
| [budget context](../../clients/components/workstation/budget-context.tsx), [bar](../../clients/components/workstation/pinned-budget-bar.tsx), [Budget page](../../clients/components/budget.tsx) | Retain exact server money projection; typed errors; show all five budget amounts without double-counting Pending. |
| [Export](../../clients/components/workstation/export-workspace.tsx), [timeline](../../clients/components/workstation/export-timeline.tsx) | Master preview, localized preparation/checklist, blocker links to the affected shot; server snapshot checks still govern assembly. |
| [Costs](../../clients/components/workstation/costs-workspace.tsx), [attempt details](../../clients/components/workstation/cost-attempt.tsx) | Preserve ordered ledger events and signed micros, refine layout, keep shell on failure/loading, link to export/manifest. |
| [timeline unit tests](../../clients/scripts/nle-timeline.test.mjs), [locale tests](../../clients/scripts/workspace-locale.test.mjs), [error tests](../../clients/scripts/workspace-error.test.mjs) | Projection identity/order/bounds, UI translation preservation and safe API error parsing. |
| [NLE browser tests](../../tests/e2e/nle-workspace.spec.ts), [media browser tests](../../tests/e2e/nle-media.spec.ts) | Selection/Overview, playback, VI/EN/drafts/storage failure, references, 20 shots, responsive states and export links. |
| [navigation regression](../../tests/e2e/ui-navigation.spec.ts), [static video](../../tests/e2e/local-pan-zoom.spec.ts), [review](../../tests/e2e/shot-review.spec.ts), [Story](../../tests/e2e/story.spec.ts) | Adapt matrix-specific cases to explicit Overview and the approved new tab order; preserve underlying recovery, revision, review and export assertions. |

The [CI workflow](../../.github/workflows/quality.yml) now runs the client projection, locale, safe-error and existing runtime regression suite in addition to existing quality gates.

## Verification environment

Canonical repeatable commands remain the repository's client unit, lint/typecheck/build, guardrail/evidence and Playwright commands. Browser workflow tests require PostgreSQL 16 and the worker/FFmpeg, not SQLite or paid inference.

This session isolates test data/services under Compose project `nolen-ui2`, PostgreSQL 16 on localhost:55440 and web on localhost:3101. A test-only localhost:3100 proxy maps the normal test Host/Origin to the canonical app origin while preserving intentionally invalid Host/Origin cases. The local harness is under untracked `.tmp`; it is not a product topology change. Tests can instead run with the canonical localhost:3000 setup in a clean environment.

## Remaining verification

Local required gates and the separate read-only review are complete. Source and evidence are published through draft PR #37; remote exact-head CI is checked before final handoff. Next dependency is owner review/merge and visual acceptance. No release acceptance or paid LIVE inference is included.

## Read-only review

A separate read-only pass by the implementing agent inspected the approved spec, source diff, media projection/buffering/playback, controller and review callers, budget/error rendering, Export/Costs and regression tests. This is AI implementation review, not independent human approval.

- Projection uses the output asset's own attempt/revision; rejected and old-revision media are excluded from the sequence. Approval, selected assets, budget admission, ledger and assembly eligibility remain server-owned. Preview and language switches make no billable dispatch calls.
- Current/next local video buffering changes browser reads only; aborted/replaced downloads and object URLs are released. Whole-file buffering uses browser memory and waits for the file before first playback; streaming/range support is outside this UI scope.
- Review context pauses playback; the shared reference component reads saved Bible bindings and preserves aspect ratio. Locale switches preserve film content and technical identifiers. Unknown public API errors retain validated original diagnostics.
- Layout review caught the short-duration timeline clamp; the recorded 3:1 browser assertion replaces that mismatch. API error fixture and ambiguous master-player test locator failures are documented, without changing product policy or weakening assertions.
- Runtime rollback is a revert of this client/design branch; no schema, data migration, provider adapter or ledger changes need reversal. The original checkout's tracked and untracked changes remain outside these commits.

Final full browser outcome is 61/61 PASS. Remote exact-head CI remains independently observable in the linked PR checks; no release or human design acceptance is inferred from this review.
