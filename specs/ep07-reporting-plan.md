# [PROPOSED] EP-07 AI Usage Manifest and baseline comparison

Status: PROPOSED

Source: [PRD backlog for T-031–034](../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md#307-engineering-backlog-epic--user-story--task), [Export Snapshot](export-snapshot/spec.md), [Financial Integrity](financial-integrity/spec.md).

## Scope and dependencies

- **T-032, FR-12.** Produce a versioned AI Usage Manifest for the confirmed export. Identity comes from the export snapshot and proof, not the active mutable selection. Resolve each selected clip back to its generating attempt, frozen request and source assets. Include provider and model version when recorded, prompt and timestamps, mode, AI-generated disclosure and license or rights evidence for footage, reference inputs and audio. Retain explicit missing evidence. Validate ownership before resolving or downloading an artifact.
- **T-033–034, FR-13.** Define a same-film comparison protocol and report. Freeze the brief, duration, aspect ratio, approval criteria, permitted scale and cost boundary before a run. Include all charged attempts, retries and pending liabilities in their distinct categories. A published quote or estimate supports `MODELED_ONLY`. Use `OBSERVED` only with a recorded comparable execution and verified cost evidence. Document quote dates, run IDs and all limitations. Use the ledger and T-031 evidence for the Nolen side of the comparison.

## Proposed delivery order

| Task | Dependencies and trade-off | Verification and stop condition |
| --- | --- | --- |
| Manifest evidence mapping | Export proof and durable attempt provenance. Freeze one export identity so a later revision cannot change its attribution. | Prove selected clip and source lineage across two revisions, including a REPLAY fixture. Stop downloadable manifest work if required provenance is unavailable or unresolved. |
| Manifest download | A reviewed schema and authenticated route, with explicit output fields to avoid leaking raw provider evidence. | Reject anonymous and foreign owners. Verify canonical clip order, audio attestations, exact asset/review identities and missing-evidence reporting. |
| Baseline protocol and report | An approved comparator and cost boundary. Modeled quotes can support early documentation while observed evidence requires a separately authorised execution. | Verify the same film spec and preserve distinct evidence labels. Omit savings or quality rankings when comparability or evidence is missing. |

One engineer can map the manifest and write its contract tests. The other can define the baseline protocol and check sources. Integrate the reports after both agree on snapshot identity, cost inclusions and evidence labels. Provider spend, external comparator execution and artifact publication require separate approval.

## T-032 implementation and evidence

- [DECIDED] R1, FR-12 and DEC-P08. The [Export workspace](../clients/components/workstation/export-workspace.tsx) links to `GET /api/films/:filmId/export/:jobId/download/manifest` after a render succeeds. The [download route](../servers/src/http/export-api.ts) requires the authenticated film owner and serves a non-cacheable JSON attachment. REPLAY downloads are explicitly labeled in both the filename and the document.
- [DECIDED] The [manifest](../servers/src/exports/usage-manifest.ts) uses schema version `1`. The render job fixes the assembly audio attestations and output hashes. The snapshot fixes clip ordering, shot revisions, asset hashes, and approval IDs. Asset IDs join to their generating attempts and frozen dispatch requests. Recorded inputs identify generated start frames and uploaded references. Source lookups are film-scoped and use the frozen hash when available. For legacy requests with only a start-frame ID, the manifest reports the resolved asset hash and marks the missing frozen hash.
- [DECIDED] Unknown request details, provider output licenses, and missing model versions are explicitly reported. Uploaded reference licenses and VO/BGM attestations are reported as recorded. A LIVE provider asset is disclosed as AI-generated. A local pan/zoom clip inherits that disclosure when its start frame traces to LIVE provider generation. REPLAY evidence makes no LIVE generation claim.
- [VERIFY] `MAN-AT-01–03` in the [PostgreSQL integration suite](../servers/src/exports/repository.integration.test.ts) cover frozen attribution after a new selection and Story revision, legacy frame ancestry and its uploaded reference license, missing request evidence, and anonymous/foreign access. RED on PG16: the film owner received `404` instead of `200`. GREEN on PG16: `pnpm --filter @nolen/server test:integration src/exports/repository.integration.test.ts` passed 7/7.
- [VERIFY] The [Chromium export flow](../tests/e2e/shot-review.spec.ts) passed on the isolated PostgreSQL 16 and FFmpeg Compose stack. It verifies the V2 request and its start-frame attempt, matches the manifest clip and review IDs to the approval proof, and checks the REPLAY filename and output hashes. The production-image build and `pnpm test` passed (143/143 with FFmpeg). Lint, typecheck, two runtime boundary tests, four architecture guardrails, and the documentation evidence check passed.
- [VERIFY] Full `pnpm test:integration` passed 125/125 in the isolated Linux image against a fresh PostgreSQL 16 database with FFmpeg.
- [DEFER] T-033–034 remain proposed. A manifest with missing rights evidence does not establish G4/G5 release acceptance.
