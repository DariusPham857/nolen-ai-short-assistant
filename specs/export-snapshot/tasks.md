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
- [DEFER] T-029 consumes the snapshot and checks stored bytes against the frozen hashes before FFmpeg. The [canonical workflow](../../.agents/rules/plan-breakdown-handoff.md) governs acceptance and handoff.
