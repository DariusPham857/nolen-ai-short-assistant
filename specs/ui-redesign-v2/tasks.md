# UI-002 tasks

Status: IN_PROGRESS
Source: [spec](spec.md), [workflow](../../.agents/rules/plan-breakdown-handoff.md).

| Task | Tier | Scope & dependency | Deliverable | Verification / acceptance | Status |
|---|---|---|---|---|---|
| UI2-01 | R1/R2 | REQUIRED | Spec, typed locale and integrated shell | Locale unit/browser tests; UI2-AT-06/08 | IN_PROGRESS |
| UI2-02 | R1 | REQUIRED; UI2-01 | NLE, shared media identity, Overview, reference comparison | Projection tests and Playwright; UI2-AT-01/02/04/05 | TODO |
| UI2-03 | R1 | REQUIRED; UI2-02 | Sequential playback and seek/failure boundaries | Unit/browser tests; UI2-AT-03/04 | TODO |
| UI2-04 | R1/R2 | REQUIRED; UI2-01 | Story/Export/Costs and complete translations | Workflow/browser tests; UI2-AT-06/07/08 | TODO |
| UI2-05 | R1/R2 | REQUIRED; all | Independent read-only review and full checks | typecheck/lint/build, boundary/guardrail/evidence, PG16 E2E, health | TODO |

## Test-first evidence
- UI2-AT-03/04: `node --experimental-strip-types --test clients/scripts/nle-timeline.test.mjs` produced 4 failures before implementation. Asset identity assertion: `undefined !== approved`; newest pending media: `undefined !== new`. This establishes missing projection behavior. Initial missing-package run was environment setup, not RED evidence.
- Projection GREEN: 9/9 timeline and existing production tests passed. Web typecheck and lint passed after building workspace contract/server packages. Browser playback remains unverified.

## Handoff
Branch codex/ui-redesign-v2, baseline origin/main 93eacc7. Separate worktree preserves original checkout changes. No backend/schema/provider mutations planned. See spec for FR/DEC mapping.
