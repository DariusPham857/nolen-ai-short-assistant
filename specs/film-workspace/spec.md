# Film Workspace CRUD

Status: READY FOR REVIEW
Source: [Film Creation](../film-creation/spec.md), [PRD](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md), [engineering workflow](../../.agents/rules/plan-breakdown-handoff.md).

## Goal

Find and manage Films created by the local operator.

## Scope

[PROPOSED] REQUIRED: list, search, create, read, edit, archive and restore. Risk tier R1 for API and workflow changes, R0 where financial and production concurrency is affected. [DEFER] Permanent deletion pending a separate retention contract.

[PROPOSED] Provide authenticated Film list and title search, create and read, permitted edits, archive and restore.

## Invariants

[DECIDED] Budget changes use the existing audited budget workflow. Story approval and revision integrity remain authoritative. Preserve existing data, append-only ledger and create idempotency.

[PROPOSED] Archive is a reversible workspace visibility flag, independent of production status. Existing jobs and story operations continue. Restore clears the flag without changing production status or history. Existing Films default to active. Title can be edited at any stage. Brief, duration and style can be edited before a story revision exists. Once a story exists these fields stay locked to preserve approval and continuity assumptions. Budget edits remain in the audited budget workflow. Mutations lock the Film row and compare a hash of the last-read Film state, including story pointer, budget and workspace visibility.

[PROPOSAL] A first Story save carries the Film brief, duration, aspect ratio and style used for that draft. The Story command checks these inputs under the Film row lock after idempotent receipt lookup. A missing or changed basis returns 409 while the draft remains available for explicit review of current Film inputs. An existing matching receipt remains replayable even when an older request lacks the basis. Proposal responses include their checked basis only when requested by the newer client, so older clients can parse the existing response shape. This prevents a draft based on old Film inputs from being committed after an edit wins the lock.

## Acceptance criteria

- Authenticated operator can search and page their Films, including Films created before this feature, and open a result.
- Create remains idempotent. Permitted edits validate inputs and reject stale concurrent changes.
- Archive and restore preserve the prior state and financial and production history, including under concurrent actions.
- UI handles loading, empty results, errors and mobile widths.
- PostgreSQL integration tests cover ownership, negative paths, concurrency and legacy records. Browser tests exercise the complete workspace flow.

## Open Questions / Blocked Contracts

[VERIFY] Permanent deletion, media cleanup, pending financial liabilities and retention require a separate approved contract.
