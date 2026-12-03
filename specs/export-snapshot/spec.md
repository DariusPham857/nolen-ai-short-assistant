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
- **EX-AT-02 / AT-P01-06** — Missing VIDEO selections or rejected/pending clips block the whole snapshot, with per-shot reasons. Each blocker includes its zero-based position in canonical story order.
- **EX-AT-03 / AT-P04-22** — A stale story, superseded selection fingerprint or incompatible ShotRevision blocks creation.
- **EX-AT-04** — The Producer sees cumulative timecodes in snapshot order and the server's per-shot blockers. A confirmation rejected with `409 STALE_SELECTION` invalidates the old preview and refreshes the selection. Audio uploads, provenance, rights attestations and captions stay in the form. The next POST requires a valid preview and a new Producer confirmation. An unavailable refresh keeps confirmation disabled and exposes a retry.

## Assembly and export (T-029–030)

- [DECIDED] The Producer confirms the revision and selection fingerprint with source and commercial-use attestations for a voice-over WAV and a BGM WAV, plus timed captions. PostgreSQL stores one job for the frozen snapshot, execution mode and normalized settings.
- [DECIDED] The worker claims one job using its PostgreSQL row lock. It stages verified bytes, normalizes clips to their storyboard durations in snapshot order, mixes both audio tracks to the timeline, and verifies H.264/AAC, 9:16 and duration before exposing the result. Captions are embedded in the MP4 and stored as a separately hashed SRT.
- [DECIDED] LIVE rejects REPLAY or unknown clip lineage. Local renders carry start-frame provenance in their output metadata. Remote renders must trace the frozen dispatch request to a verified LIVE start frame. REPLAY downloads carry the mode in their filename and proof.
- [DECIDED] The operator API exposes the selection preview, confirmation, status, and MP4/SRT/proof downloads. Proof records the Story approval, per-clip review evidence, audio attestations and hashes for the delivered MP4 and SRT.

## Open Questions / Blocked Contracts

[DEFER] Paid voice-over generation requires a provider and billing decision. T-032 owns the complete AI usage and licensing manifest.
