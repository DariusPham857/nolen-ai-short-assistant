# UI-002 — NLE Media-First Workspace

Status: APPROVED FOR IMPLEMENTATION — user requested triển khai after the proposed plan.
Source: [PRD §16](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md), [Design](../../docs/design/DESIGN.md), [UI-001](../ui-redesign/spec.md), [ENG-DEC-002](../../docs/development/ENG-DEC-002.md).

## Goal
[DECIDED] Redesign the film workspace around a vertical stage and shot timeline, with an Overview matrix and Vietnamese/English interface. FR-11, DEC-P01/P02/P03/P05/P06/P08 remain authoritative.

## Scope
- REQUIRED: integrated shell and pinned server budget; Story/Bible, Production, Export and Costs layouts; VI/EN interface.
- REQUIRED R1: shared revision-scoped media projection, reference comparison, synchronized selection and sequential playback, review/generation wiring and recovery.
- REQUIRED R2: responsive layout, restrained tokens and typography.
- DEFER: Quick Create/Brief layout, timeline editing/trim/audio tracks, new stale-cost accounting, provider/backend policy changes.

## Invariants
Reuse [canonical product and engineering rules](../../AGENTS.md) and [workflow](../../.agents/rules/plan-breakdown-handoff.md). Preview never approves/selects assets or establishes export eligibility. No paid generation is needed for verification.

## Behavioral model
Playback is PAUSED / PLAYING / ERROR. Explicit shot/lens/view/revision changes pause; revision changes discard the previous sequence. Sequence order and duration follow saved ShotSpecs. Source priority: current approved selected video, newest pending video, approved selected keyframe, newest pending keyframe, labeled placeholder. Rejected/older-revision assets are excluded. Video is bounded to the spec duration; short clips hold their final frame. Media failure stops on the failed shot. Only current/next media preload. Server review/export and immutable history remain authoritative.

## Interfaces
No public HTTP/database changes. Client presentation types associate media with asset/attempt/revision identity, timeline offsets and duration, and playback state. Typed VI/EN dictionaries share keys; browser locale is initial default, explicit choice is persisted where storage is available. Film content, model/status identifiers and export artifacts are not translated.

## Acceptance criteria
- UI2-AT-01: NLE defaults on Production; Overview preserves selection/filter/lens and shares controller data.
- UI2-AT-02: drawer/timeline/player selection stays synchronized; keyboard and 20-shot sequences work without page overflow.
- UI2-AT-03: seek/segment boundaries, missing video, pending/rejected media, clip duration mismatch and media errors behave as modeled.
- UI2-AT-04: revision changes and stale events cannot continue old playback or mutate selection; asset badges match viewed media.
- UI2-AT-05: reference/output comparison uses shot Bible bindings, preserves aspect ratio, and handles no/multiple references.
- UI2-AT-06: VI/EN switch retains draft/selection, supports unavailable storage and document language, and covers labels/dialogs/errors.
- UI2-AT-07: existing story/review/generation/recovery/export/cost workflows retain server contracts and exact micros.
- UI2-AT-08: 1440x900, 1280x720, 1024x768 and 390x844 layouts have accessible controls and visible budget.

## Verification
Pure unit tests for projection/playback/locale; Playwright UI and PostgreSQL 16 workflow regressions; typecheck/lint/build, boundary/guardrails/evidence, health live/ready. Record actual results in [tasks](tasks.md).

## Open Questions / Blocked Contracts
None for implementation. New backend/approval policy needs a separate proposal.
