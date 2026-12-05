# Film Workspace tasks

Status: READY FOR REVIEW
Source: [specification](spec.md).

## Tasks

- [PROPOSED] R1 REQUIRED — Film listing, title search and bounded pagination with operator isolation.
- [PROPOSED] R1 REQUIRED — Film edit with a stale-state check and locks on story-sensitive fields.
- [PROPOSED] R1 REQUIRED — Reversible workspace archive and restore, preserving production state and history.
- [PROPOSED] R1 REQUIRED — Workspace navigation, mobile interaction and recovery after authentication.
- [VERIFY] PR review, CI and owner acceptance remain pending.

## Handoff

- Implementation: [Film API](../../servers/src/http/film-api.ts), [repository](../../servers/src/films/repository.ts), [contracts](../../packages/contracts/src/index.ts), [schema](../../servers/src/db/schema/films.ts), [migration](../../servers/src/db/migrations/0010_workspace_archive.sql), [workspace](../../clients/app/films/page.tsx) and [edit page](../../clients/app/films/[id]/edit/page.tsx).
- RED evidence: PostgreSQL integration initially returned 405 for GET /api/films and PATCH /api/films/:id where new tests expected 200.
- Unit tests: pnpm test in an isolated image with NODE_ENV=test, FFmpeg and ffprobe passed 24 contract and 119 server tests. An earlier Windows run failed media tests because ffprobe and WebP encoding were unavailable.
- Integration: pnpm test:integration in the isolated image against disposable PostgreSQL 16 passed 134 tests across 16 files. A previous Windows run returned 124 passes and 10 failures, including missing FFmpeg and a media worker failure.
- Migration: upgrade from the preceding ten migrations was tested on a separate PostgreSQL 16 database containing an existing Film. The new archive column defaulted to false and preflight passed.
- Browser: film-workspace.spec.ts passed 3/3 at 390px against a separate REPLAY app and database through a temporary localhost proxy, covering unlock return paths, failed list loading and create/search/edit/archive/restore. A previous Film regression run passed 8/9 with one rate-limit timeout. The timed-out test passed on isolated rerun.
- pnpm build, pnpm lint and pnpm check:evidence passed after the self-review fixes.

### Self-review

- Fixed the unlock allowlist so /films and Film edit routes are restored after authentication. Browser coverage verifies both.
- Fixed stale rows remaining visible when a list request fails. Browser coverage verifies the error state hides the previous list.
- Archive is a workspace visibility flag. Existing jobs continue and Film production status is preserved. Permanent deletion remains [DEFER] pending its data-retention contract.
- [VERIFY] The earlier self-review requested deterministic interleavings with concurrent Story and budget mutations. The subsequent PostgreSQL evidence below exercises both lock orders.
- This section records the earlier author self-review. A subsequent independent read-only review is recorded below; no commit or PR has been created.

### Independent review and concurrency follow-up

- [VERIFY] Independent review identified a blocking first-story race: a workspace update can change the Film brief before a queued first Story save commits, while the Story precondition checks only the Story revision. A deterministic PostgreSQL lock-order test reproduced it with actual `[200, 201]` where `[200, 409]` was expected. The new regression test currently fails and must remain a blocker to completion.
- Budget and workspace edits were tested in both lock orders with real PostgreSQL row locks. The budget-first case rejected the stale edit; the edit-first case preserved both changes and the audited budget event. The initial story race test also verified story-first rejects the stale edit. The revised story test exposes the edit-first failure above.
- Independent review identified mutation errors hiding Film rows. The UI now keeps the current list available on archive/restore errors, and the Playwright test covers failed archive followed by retry. This new browser test has not yet been rerun.
- The combined Film browser suite previously timed out on unlock rate limiting; its test timeout was extended to permit the existing retry window. The combined suite has not yet been rerun.
- [PROPOSED] Bind a dedicated story-basis token to first-story drafts and pending commands, validate it while holding the Film lock, and retain idempotency receipt replay before checking the token. Legacy drafts and unresolved requests without a trustworthy basis need explicit review and must preserve their contents. This is a Story contract change requiring test-first work and review before the PR is ready.

### Story-basis correction

- [PROPOSED] The producer authorized this concurrency correction. First Story saves compare the explicit draft basis under the Film lock. Matching legacy receipts replay before this precondition; unbound new requests return 409 and retain draft content for explicit review. Proposal basis is negotiated with the `X-Nolen-Story-Basis` header to preserve the previous response shape for older clients.
- The previously failing deterministic edit-first test passed after the correction. PostgreSQL tests cover both Story and budget lock orders, unbound first save, legacy receipt replay and explicit save against reviewed inputs.
- Independent review identified and verified fixes for stale Quick Create basis, pending-only draft recovery, asynchronous review locking and compatibility of proposal responses. Review did not run tests independently.
- Unit tests passed 24 contract and 119 server tests. The clean PostgreSQL 16 and FFmpeg container passed 137 integration tests across 16 files. These runs use REPLAY and test adapters.
- Final independent read-only review found no further blocker in the Story-basis diff. Its review of tests notes that the browser 401 case uses a simulated response and an otherwise valid session, so it verifies draft recovery and navigation but not a real expired-session unlock cycle.
- Final combined Playwright Film Workspace, Film and Story run passed 22/22 on an isolated REPLAY app using the temporary localhost proxy. The earlier combined run was 21/22 because an existing mocked Gemini response omitted the new negotiated basis; that fixture was updated and the complete suite rerun.
- Final proposal compatibility check passed for both legacy response shape and the opt-in response carrying Film basis. Lint, typecheck, build, evidence structure and `git diff --check` passed locally.

### Compose CI follow-up

- Both push and pull-request Compose runs on ab5586d failed with `Story revisions: 409` in the smoke script. Its first Story save omitted the newly required Film basis. Updated the script to bind the fixture draft to the Film creation response. Fresh CI verification is pending.
