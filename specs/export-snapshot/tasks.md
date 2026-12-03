# EP-06 T-028 tasks

Status: IMPLEMENTED_VERIFIED_PENDING_OWNER_SIGNOFF
Source: [Export snapshot spec](spec.md)

## Tasks

| Task | Tier | Scope & dependency | Deliverable | Verification |
|---|---|---|---|---|
| T-028 | R1 | REQUIRED, existing Story and Asset Review | Fixture regressions, validated export selection and immutable stored snapshots | EX-AT-01–03 on PG16, typecheck, lint, migration and evidence checks |

### Plan

1. Write fixture regressions for canonical order, missing/rejected clips, stale revision and stale selection.
2. Resolve the inputs from the active approved revision and persist them atomically under the existing Film lock.
3. Run focused and adjacent verification, then record evidence.

### Test-First Evidence (R1)

- [Snapshot fixtures](../../servers/src/exports/repository.integration.test.ts) map to EX-AT-01–03.
- RED on the state-8 PostgreSQL 16 fixture: all five tests reached the snapshot boundary. For the missing selection, the test expected `422 ASSET_NOT_APPROVED` and received `501 EXPORT_NOT_IMPLEMENTED`.
- RED command used `pnpm --filter @nolen/server test:integration src/exports/repository.integration.test.ts`.
- GREEN on isolated PostgreSQL 16: **44/44 PASS**, including export snapshot (5), migrations (12), asset lifecycle (17), and Story (10). The export fixture covers concurrent identical confirmations, later selection and review changes, and rejection of the active draft.
- GREEN command used `pnpm --filter @nolen/server test:integration --silent=true src/exports/repository.integration.test.ts src/db/migrate.integration.test.ts src/assets/assets.integration.test.ts src/stories/story.integration.test.ts`.
- Export unit tests (2/2), server typecheck, lint, build, guardrails (4/4), evidence unit tests (4/4), and documentation evidence (43 files) **PASS**.

## Handoff

- [Snapshot repository](../../servers/src/exports/repository.ts) exposes `previewExportSelection` and `createExportSnapshot`. The confirmation uses `storyRevisionId` and `expectedSelectedAssetsHash`. Storage preserves exact asset and review IDs, SHA-256, execution mode, planned duration and order.
- [Selection validation](../../servers/src/exports/domain.ts) reports all blocked shots and computes the fingerprint from ordered evidence.
- [Migration](../../servers/src/db/migrations/0008_export_snapshot.sql), [Drizzle model](../../servers/src/db/schema/exports.ts) and [catalog fingerprint](../../servers/src/db/migrations/meta/state-9.json) preserve immutable rows and clip positions. Drizzle Kit rejected the existing custom catalog fingerprints as input to generation. The SQL follows the existing migration convention and the catalog fingerprint was exported from the applied PG16 schema.
- T-029 consumes the snapshot and checks stored bytes against the frozen hashes before FFmpeg. The [canonical workflow](../../.agents/rules/plan-breakdown-handoff.md) governs acceptance and handoff.

## T-029–030 — Assembly and Producer export

Status: IMPLEMENTED_VERIFIED_PENDING_OWNER_SIGNOFF

- [DECIDED] T-029 (IT2, R1) uses the confirmed T-028 snapshot and a durable render job. Verify clip bytes and LIVE lineage, then assemble a 30–60s 9:16 MP4 with VO, BGM, and separately hashed subtitles. Verify playback metadata and duration before publishing. FR-10, FR-11, AT-P08-24.
- [DECIDED] T-030 (IT2, R1) adds the film Export screen, local WAV uploads with source and rights confirmation, and downloadable approval evidence tied to the rendered inputs and output hashes. FR-12, AT-P08-27, AT-P08-28.
- [VERIFY] Exercise fixture rendering with real FFmpeg, job admission and ownership on PostgreSQL 16, and the Producer path on Compose. Reject corrupt inputs and replay-derived LIVE clips. Test unequal audio lengths and distinct sidecar hashes.
- [DEFER] Paid TTS and the cross-provider usage manifest (T-032).

### Assembly handoff

- [Queue and proof repository](../../servers/src/exports/render-jobs.ts), [database migration](../../servers/src/db/migrations/0009_export_render_jobs.sql), and [worker loop](../../servers/src/worker/index.ts) persist the Producer confirmation and serialize each render. A worker crash releases the database job lock. The next worker can retry the same local job.
- [FFmpeg assembler](../../servers/src/exports/assembler.ts) verifies clip and WAV checksums before use. The result records duration, dimensions, and one SHA-256 per artifact. Downloads are bound to the operator and verified against the result.
- [Export API](../../servers/src/http/export-api.ts) serves preview, confirmation, status, and proof. [Producer workspace](../../clients/components/workstation/export-workspace.tsx) shows the confirmed clip order and collects audio provenance.
- [Database fixtures](../../servers/src/exports/repository.integration.test.ts) and [media fixtures](../../servers/src/exports/assembler.media.test.ts) cover duplicate admissions, ownership, LIVE lineage, tampered bytes, subtitle hashes and background audio after voice-over. The four-suite integration set passed 46/46 on PostgreSQL 16, including 7 export cases. Real FFmpeg export fixtures passed 2/2.
- The production image build passed with `/films/[id]/export`. With `NODE_ENV=test`, `pnpm test` passed 143/143 in that image (24 contract tests and 119 server and media tests). Server and web typecheck and lint, boundary checks, and documentation evidence also passed.
- [Browser flow](../../tests/e2e/shot-review.spec.ts) passed on Compose with PostgreSQL 16, the worker, and shared media storage. `pnpm test:e2e` passed 36/36 across all six suites. The export case blocked missing clips, generated and approved the eight-shot fixture, downloaded the 45-second REPLAY MP4 and SRT, matched both hashes against the approval proof, and reloaded the completed result.
- [VERIFY] T-031 can consume the confirmed film and render evidence when adding the cost breakdown. T-032 owns the complete AI usage and licensing manifest.

### Timeline and selection refresh

Source: [EX-AT-02–04](spec.md#acceptance-criteria). R1, FR-11 and DEC-P01/DEC-P08.

- [Selection validation](../../servers/src/exports/domain.ts) adds the canonical position to each shot blocker. The [repository integration test](../../servers/src/exports/repository.integration.test.ts) confirms that blockers at positions 0 and 2 keep their original numbering across scenes. On the baseline, PostgreSQL 16 reproduced both missing `position` fields. With the change, all seven export repository integration tests passed.
- [Timeline and blockers](../../clients/components/workstation/export-timeline.tsx) show cumulative clip timecodes and reason labels from the API. [ExportWorkspace](../../clients/components/workstation/export-workspace.tsx) invalidates the preview on `409 STALE_SELECTION`, refreshes it, and keeps the same native form fields mounted. It requires a fresh Producer click before another confirmation.
- The [browser tests](../../tests/e2e/shot-review.spec.ts) cover a real stale selection caused by choosing another approved clip and a simulated refresh blocked by a rejected clip. The baseline made no refresh request and failed the blocked-shot list assertion. The successful render flow checks the replacement asset in the approval proof and verifies the downloaded MP4 and SRT hashes.
- All 39 Chromium cases passed across two runs with the isolated web image, PostgreSQL 16, the worker, FFmpeg and shared storage. The initial full suite passed 38 cases. Its new conflict fixture approved a replacement before opening Export, which selected that clip too early. Moving the replacement after the preview loaded produced the real `409 → GET 200 → confirmed POST 202` sequence, and both EP-06 cases then passed.
- The scoped Docker build from `6a46c7f`, web typecheck, web and server lint, 23 client unit tests, two runtime-boundary checks, four architecture guardrail checks and 44 engineering document checks passed. A separate read-only diff review verified that the form stays mounted on failed refresh and that refreshed selections still use the existing admission and download contracts.
- [PR #29](https://github.com/DariusPham857/nolen-ai-short-assistant/pull/29) reproduced one failing [domain unit test](../../servers/src/exports/domain.test.ts) in both CI runs because its expected blockers omitted `position`. The test now checks canonical positions 0, 2 and 3 with an approved shot in between. The focused command `pnpm --filter @nolen/server test src/exports/domain.test.ts` passed 2/2. The isolated Linux run of `pnpm test` with real FFmpeg passed 143/143.
