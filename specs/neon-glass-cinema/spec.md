# Neon Glass Cinema

Status: APPROVED FOR IMPLEMENTATION — user approved the plan on 2026-12-05.
Source: [PRD §16](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md), [UI-002](../ui-redesign-v2/spec.md), [Design](../../docs/design/DESIGN.md), [ENG-DEC-002](../../docs/development/ENG-DEC-002.md).

## Goal
Apply Neon Glass Cinema to the real editor and a separately labeled prototype, reducing permanent chrome while preserving production gates.

## Scope
[DECIDED] REQUIRED: apply the user's Neon Glass Cinema prompt to the application and a separately labeled browser-only prototype. Replace zinc/amber branding and the previous ban on atmospheric blue/violet gradients with navy #222663, primary #5048CA, lavender #B5A8D9 and a restrained orchid #C14FBF action (owner palette revision); preserve semantic status colors and all approval/financial rules.

REQUIRED R2: local Sora/Inter fonts, shared theme tokens and primitives, two CSS light layers, restrained motion, accessible responsive surfaces across every existing screen. REQUIRED R1: collapsible scene drawer, mobile inspector disclosure, Shot / Continuity / Actions sections, and a compact planning menu. APIs, schemas, provider calls, media selection, ledger and backend policies are UNRELATED and unchanged.

## Invariants
No API/schema/backend/provider/ledger changes. Existing authority and immutable revision rules remain intact.

The inspector's existing continuity/keyframe/video lens remains authoritative for media playback. The local section switch never dispatches, approves, or selects media. Actions is the initial section to preserve direct review access. Continuity lens selects the Continuity section. Recovery notices remain visible across sections. Desktop inspector stays visible; mobile disclosure opens it and moves focus; closing returns focus. Scene selection closes the drawer and returns focus to its trigger. Existing draft and active-shot state stay in their existing controllers.

## Acceptance criteria
NG-01: initial desktop scene drawer is closed; keyboard toggle/selection closes it with focus restored.
NG-02: inspector sections preserve shot/lens/approval state; unresolved attempt recovery remains visible.
NG-03: mobile inspector can open/close with focus restoration, without horizontal page overflow.
NG-04: planning menu exposes existing fixture/manual/Gemini actions; save and approval remain separate visible controls.
NG-05: dark glass renders at 1440x900, 1280x720, 1024x768 and 390x844; readable budget includes all five values; VI/EN retains state.
NG-06: normal text contrast >=4.5:1, visible keyboard focus, reduced-motion stops atmospheric movement, opaque fallback where backdrop blur is unsupported.
NG-07: existing story/review/generation/export/cost regressions remain valid with PostgreSQL 16; no paid calls needed.

## Delivery
Implement on codex/neon-glass-cinema from main 9885e55. Record evidence in [tasks](tasks.md), update design baseline, push a draft PR and deploy static prototype preview to the existing Vercel project. Old preview remains available. No architecture or backend migration.

## Open Questions / Blocked Contracts
None for the approved implementation. LIVE generation and financial acceptance are outside this visual change; no paid provider calls are required.
