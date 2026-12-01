# EP-06 T-028 — Export snapshot

Status: APPROVED
Source: [PRD §21](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md#21-dec-p04--hybrid-scene--shot-approved-2026-11-18), [PRD task T-028](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md#307-engineering-backlog-epic--user-story--task)

## Goal

Capture the active approved story as durable, ordered assembly inputs after the Producer confirms the current selection fingerprint. Map to DEC-P01 and INV-P04-09.

## Scope

- [DECIDED] REQUIRED, R1. Implement the internal selection preview and transactional snapshot writer with real PostgreSQL fixture tests.
- [DEFER] Assembly jobs, FFmpeg execution, disk re-verification, export HTTP route, and UI belong to the next EP-06 slice.

## Invariants

The producer request supplies the active revision ID and the selection fingerprint. Preview reads a coherent database snapshot. Creation uses the Film row lock already used by story edits and asset review/selection, then resolves the active approval and every shot before writing. Lock acquisition precedes selection reads. Snapshot header and items commit together. Story order comes from persisted scene/shot positions. VIDEO selection, verified asset, succeeded attempt and latest APPROVED review must match the current ShotRevision. Each stored clip includes its asset ID, hash and review ID. Identical confirmed inputs reuse the same snapshot.

## Acceptance criteria

- **EX-AT-01 / AT-P04-23** — Multi-scene fixture captures the selected clips, hashes and canonical order. Later selection and review changes preserve the snapshot.
- **EX-AT-02 / AT-P01-06** — Missing VIDEO selections or rejected/pending clips block the whole snapshot, with per-shot reasons.
- **EX-AT-03 / AT-P04-22** — A stale story, superseded selection fingerprint or incompatible ShotRevision blocks creation.

## Open Questions / Blocked Contracts

T-029 owns settings, operator export endpoint, render admission and verifying stored file bytes against the frozen hashes before rendering.
