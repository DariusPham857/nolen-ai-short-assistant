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

## T-033–034 modeled deliverables

- [DECIDED] T-033 fixes the comparator, same-film shot list, acceptance gates, run caps and accounting in the [same-film protocol](ep07-reporting/same-film-protocol.md).
- [DECIDED] T-034 presents the dated public rates, retry sensitivity, cash commitment and evidence limitations in the [MODELED_ONLY judge brief](ep07-reporting/modeled-judge-brief.md).
- [VERIFY] Check six contiguous 5-second shots, matching workload and retry counts, reproducible arithmetic in integer USD micros, source links and the documentation evidence gate.
- [DEFER] Record `OBSERVED` only after approved comparable runs and reconciled cost evidence. No generation is required for this reporting increment.
