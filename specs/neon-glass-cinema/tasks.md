# Neon Glass Cinema — verification and handoff

Status: CI FIX IMPLEMENTED — cooldown unit/type/lint checks PASS; continuous and remote run results are tracked on PR #38.
Source: [approved spec](spec.md), [workflow](../../.agents/rules/plan-breakdown-handoff.md), [ENG-DEC-002](../../docs/development/ENG-DEC-002.md).

## Tasks

| Task | Risk | Scope | Result |
|---|---|---|---|
| NG-T1: approved scope and test-first interaction cases | R1 | REQUIRED | DONE; genuine baseline RED below |
| NG-T2: shared theme, licensed local fonts and all screen owners | R2 | REQUIRED | DONE; typecheck/lint/build and visual audit PASS |
| NG-T3: scene/mobile disclosure, inspector sections, planning menu | R1 | REQUIRED | DONE; NG-01–04 GREEN and recovery regression PASS |
| NG-T4: application and static prototype verification | R1/R2 | REQUIRED | DONE; 65 E2E across isolated suites, 40 client tests, 4 guardrails PASS |
| NG-T5: read-only review and prototype preview | R2 | REQUIRED | DONE; no remaining BLOCK/CONTAIN findings; Vercel preview READY |

## Test-first evidence

Before interaction edits, main 9885e55 production build passed. Against the real app and PostgreSQL 16:
- Command: pnpm exec playwright test --config .tmp/neon-playwright.config.ts tests/e2e/neon-workspace.spec.ts --grep NG-01. Assertion: expected .nle-drawer hidden, received visible.
- Command: same test file with --grep 'NG-02|NG-03|NG-04'. NG-02: Inspector sections group not found. NG-03: expected inspector hidden, received visible. NG-04: Planning tools button not found.
- GREEN: all four cases passed. These are actual browser assertion failures; compilation, auth/setup failures were not counted as RED. FR-11 / DEC-P01/P02/P05 / UI2-AT-01/02/06/08.

## Verification

| Check | Actual command / environment | Result |
|---|---|---|
| QG-CODE | pnpm lint, pnpm typecheck, pnpm build; final docker build -t nolen-neon:test . | PASS |
| QG-DOMAIN | node --test clients/scripts/*.test.mjs | 40/40 PASS; no domain/provider/financial implementation changed |
| QG-ARCH | pnpm test:guardrails | 4/4 PASS |
| QG-INTEGRATION | pnpm exec playwright test --config .tmp/neon-playwright.config.ts tests/e2e/<suite> per suite | 65/65 PASS; real PG16, FFmpeg, app and REPLAY worker |
| QG-EVIDENCE | pnpm check:evidence | PASS; final document count from command output |
| Runtime | PostgreSQL 16.14, FFmpeg 5.1.9; /api/health/live and /ready | Both HTTP 200 |
| Visual | Static export browser at 1440x900, 1280x720, 1024x768, 390x844; VI/EN; scene selection; mobile inspector; reduced motion | PASS; no page overflow or JavaScript errors |
| Accessibility | axe-core WCAG A/AA tags on Production, Create, Budget, Export and Costs | Zero reported violations; gradient contrast initially marked incomplete |
| Rendered contrast | Hide text without changing layout; sample real PNG background at three points per visible text range | 284 sampled text ranges PASS at >=4.5:1 normal / >=3:1 large; [data](neon-pixel-contrast.json). This sampled audit is not a claim of complete WCAG certification. |
| Prototype | Static export from the application components; browser-only fictitious data adapter; Vercel inspect | [Preview](https://nolen-static-preview-gg2mv9qhe-900m100cks-projects.vercel.app) READY, target preview; no deployed-URL fetch performed |

### E2E suite results
- film-workspace.spec.ts: 3 passed (3.7s)
- film.spec.ts: 8 passed (1.1m)
- generation-inputs.spec.ts: 1 passed (7.0s)
- local-pan-zoom.spec.ts: 1 passed (12.6s)
- ui-navigation.spec.ts: 16 passed (29.6s)
- nle-media.spec.ts: 8 passed (12.0s)
- story.spec.ts: 11 passed (19.6s)
- neon-workspace.spec.ts: 4 passed (5.3s)
- nle-workspace.spec.ts: 5 passed (6.4s)
- shot-review.spec.ts: 8 passed (1.1m)

### Environment and resolved checks
Initial native-Windows run lacked the runner DATABASE_URL and FFmpeg/shared storage; those failures were setup limitations. Final tests used isolated containers nolen-neon-test/web/worker, a private network and shared media volume, never the user's active data. Each suite restarts only its test web to reset the session limiter, without weakening authentication. Test runner uses DATABASE_URL on loopback 55441 and NODE_PATH pointing at clients/node_modules for the root Story fixture import. Test-only proxy 3140 forwards to 3141 and rewrites only its normal loopback Host/Origin; deliberately invalid security-test headers remain invalid.

Existing manual/Gemini fixture tests now open Planning tools before assertions/actions; no draft, provenance, disabled-state or approval assertion was weakened. The recovery regression switches all inspector sections and verifies the same retry key and one POST. A prototype incremental Windows webpack cache error disappeared after deleting only that artifact's .next cache; clean static build passed. No product workaround or dependency change was introduced.

## Handoff

All changes are client presentation, test coverage and owning design documentation. Public HTTP schemas, database, provider transports, immutable revisions and budget arithmetic are unchanged. UI interface additions: Button accepts accent; internal ShotInspector accepts mobileOpen and onClose. Actions is initially shown to preserve direct review access; continuity lens still drives preview behavior. Scene list starts closed; mobile inspector opens on request or critical recovery state. Pending/error/recovery content cannot be hidden by changing sections.

### Source ownership registration
| File | Responsibility / interface |
|---|---|
| [clients/app/films/[id]/brief/page.tsx](../../clients/app/films/[id]/brief/page.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/app/films/[id]/edit/page.tsx](../../clients/app/films/[id]/edit/page.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/app/films/page.tsx](../../clients/app/films/page.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/app/globals.css](../../clients/app/globals.css) | Shared studio tokens, two light layers, glass/NLE responsive layout and motion/fallback rules. |
| [clients/app/layout.tsx](../../clients/app/layout.tsx) | Local Sora/Inter loaders and brand shell; existing Geist Mono retained. |
| [clients/app/unlock/page.tsx](../../clients/app/unlock/page.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/budget.tsx](../../clients/components/budget.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/create-film.tsx](../../clients/components/create-film.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/keyframe-review.tsx](../../clients/components/keyframe-review.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/quick-create-chat.tsx](../../clients/components/quick-create-chat.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/storyboard.tsx](../../clients/components/storyboard.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/storyboard/continuity-strip.tsx](../../clients/components/storyboard/continuity-strip.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/storyboard/impact-preview-banner.tsx](../../clients/components/storyboard/impact-preview-banner.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/storyboard/nle-preview.tsx](../../clients/components/storyboard/nle-preview.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/storyboard/production-matrix.tsx](../../clients/components/storyboard/production-matrix.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/storyboard/production-stage.tsx](../../clients/components/storyboard/production-stage.tsx) | Scene drawer, focus restoration and mobile inspector disclosure; existing shot controller callbacks retained. |
| [clients/components/storyboard/shot-inspector.tsx](../../clients/components/storyboard/shot-inspector.tsx) | Internal mobileOpen/onClose props and local Shot/Continuity/Actions sections; recovery stays outside sections. |
| [clients/components/storyboard/story-bible-panel.tsx](../../clients/components/storyboard/story-bible-panel.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/storyboard/story-section.tsx](../../clients/components/storyboard/story-section.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/storyboard/story-shot-card.tsx](../../clients/components/storyboard/story-shot-card.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/storyboard/story-stage.tsx](../../clients/components/storyboard/story-stage.tsx) | Native Planning tools disclosure; existing save/validate/approve callbacks and gating retained. |
| [clients/components/storyboard/top-findings-drawer.tsx](../../clients/components/storyboard/top-findings-drawer.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/ui/button.tsx](../../clients/components/ui/button.tsx) | Shared primary/secondary styles; adds the accent presentation variant. |
| [clients/components/video-review.tsx](../../clients/components/video-review.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/buffered-video.tsx](../../clients/components/workstation/buffered-video.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/cost-attempt.tsx](../../clients/components/workstation/cost-attempt.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/costs-workspace.tsx](../../clients/components/workstation/costs-workspace.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/export-timeline.tsx](../../clients/components/workstation/export-timeline.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/export-workspace.tsx](../../clients/components/workstation/export-workspace.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/film-shell.tsx](../../clients/components/workstation/film-shell.tsx) | Compact six-stage shell, gate notices, mobile header and shared budget placement. |
| [clients/components/workstation/pinned-budget-bar.tsx](../../clients/components/workstation/pinned-budget-bar.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/reason-dialog.tsx](../../clients/components/workstation/reason-dialog.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/reference-anchor.tsx](../../clients/components/workstation/reference-anchor.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/state-badges.tsx](../../clients/components/workstation/state-badges.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/workspace-error.tsx](../../clients/components/workstation/workspace-error.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/components/workstation/workspace-locale.tsx](../../clients/components/workstation/workspace-locale.tsx) | Presentation-only neutral/selection tokens; existing domain callbacks and interfaces unchanged. |
| [clients/lib/workspace-copy.ts](../../clients/lib/workspace-copy.ts) | VI/EN copy for new presentation controls. |
| clients/app/fonts/Sora.ttf, Inter.ttf and adjacent OFL licenses/README | Unmodified Google Fonts assets, licensed locally; no runtime font CDN. |
| tests/e2e/neon-workspace.spec.ts | NG-01–04 behavioral regression coverage. |
| Existing tests/e2e/* and helpers/dialogs.ts | Updated presentation navigation plus recovery assertions; existing contracts retained. |
| docs/design/*, AGENTS.md, .agents/skills/ui-design/SKILL.md | Canonical design ownership updated to the user's approved direction. |
| specs/neon-glass-cinema/* | Scope, traceability, audit evidence and handoff. |

The automatic general design-system query suggested a marketing-page pattern and was not adopted or persisted. Verified ui-ux-pro-max Glassmorphism and reduced-motion guidance informed this editor; the user's prompt owns the palette, typography and mood.

### Review, rollback and remaining evidence
Read-only review checked the final diff, controller callbacks, state/financial boundaries, CSS fallback, local font licenses and export contents. No backend, dependency or unrelated source change; no remaining BLOCK/CONTAIN findings and no new debt exception. Existing architecture/C4 stays unchanged. Roll back by reverting the feature commit; old Vercel v2 preview remains available. Application source stays localhost-only. Prototype intentionally contains no real API/database/media and labels all sample approvals/validation as simulated. No paid provider inference or LIVE acceptance was performed.

See [before/after review](../../docs/design/neon-glass-cinema/README.md). Remote PR/CI status is separate from these local results; next dependency is owner design review and normal PR merge.

## CI repair — operator-session cooldown
Status: IN PROGRESS. REQUIRED test-setup correction, R1; production auth/financial behavior is unchanged. Both initial Film jobs on 8d43121 reached E2E with 60 PASS, then NLE beforeAll asserted login.ok() against HTTP 429; PR trace response Retry-After was 29 seconds. Four tests were skipped by that failed setup. Per-suite local web resets masked the cumulative login limiter. Acceptance: bounded test-only retry after the server's cooldown, no retry for 401/other failures, and one uninterrupted E2E run without resetting web between suites; push and confirm remote CI.

CI repair RED: node --test clients/scripts/e2e-session.test.mjs failed 3 cases against direct-login behavior: 429 !== 204 after the advertised cooldown, 1 !== 2 attempts for bounded retry, and missing malformed-header rejection. Invalid-credential/non-throttle test passed. This isolates test setup, with no change to production limiter or test assertions about application behavior.

CI repair GREEN: 4/4 focused cooldown tests and 44/44 client/setup unit tests PASS. Helper is used by NLE media, NLE workspace and Neon workspace setup; setup timeouts allow the existing 60-second limiter window. Production auth remains unchanged. At the fix commit, the uninterrupted 65-case browser run and fresh remote jobs are running/pending; their final results are recorded in PR #38, not inferred from prior per-suite reset results.

Source ownership: [session helper](../../tests/e2e/helpers/session.ts) owns bounded test-only cooldown handling; [unit regression](../../clients/scripts/e2e-session.test.mjs) owns mocked-time positive, negative and bounded-retry coverage. The three NLE beforeAll callers allow 90 seconds and still require an actual HTTP 204. No API, application or workflow guardrail changed.

Failed remote evidence: [pull_request job](https://github.com/DariusPham857/nolen-ai-short-assistant/actions/runs/47514635850/job/145657343785) and [push job](https://github.com/DariusPham857/nolen-ai-short-assistant/actions/runs/47514543571/job/145657041710). Trace response: operator/session HTTP 429, Retry-After 29. Read-only review confirms one retry only, no retries for 401/403/500, and no production auth changes.


## Brief action-link alignment follow-up

[DECIDED] User-reported visual correction, R2 / REQUIRED. Source: [Brief page](../../clients/app/films/[id]/brief/page.tsx), [button styles](../../clients/app/globals.css), [design system](../../docs/design/DESIGN.md). Applies to Film navigation, FR-11; no domain or API behavior changes.

Before correction, the running Brief's Open storyboard anchor measured 40px high with `display:block`, `align-items:normal` and its rendered text center 3.2px above the control center. The shared class set a minimum height but did not center anchor contents. Add inline-flex centering to `a.cinema-button`, covering the Brief and Budget navigation anchors. Existing Button primitives already center content; native Planning tools summary/disclosure is excluded.

Changed file ownership: globals.css owns anchor content alignment; this tasks.md owns handoff evidence. Verification PASS: production Docker build; live ready endpoint (database connected, storage writable); browser DOM measurement and screenshots at 1128x690 and the reported 526x690. Anchor height remains 40px, align-items/justify-content are center; text-center offset is 0px desktop and 0.000015px narrow (previously -3.2px). Temporary viewport override was reset. The running web container was updated using its existing Compose override and credentials; worker/database/media were preserved. Separate read-only review confirmed the selector affects only the two intended anchors and excludes native disclosure controls. No automated behavior test is added for this small R2 CSS correction. Rollback: revert the single anchor rule. No database, provider, ledger or saved Film content changes.
