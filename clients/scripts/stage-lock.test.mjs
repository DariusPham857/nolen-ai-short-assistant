import test from 'node:test';
import assert from 'node:assert/strict';
import { formatSignedUsd } from '../lib/format-usd.ts';
import { computeBudgetSegments, createBudgetSyncGuard, resolveStageBanner, stageLock } from '../lib/stage-lock.ts';

test('formats signed USD across the full PostgreSQL bigint range', () => {
  assert.equal(formatSignedUsd('9223372036854775807'), '$9223372036854.775807');
  assert.equal(formatSignedUsd('-9223372036854775808'), '-$9223372036854.775808');
  assert.equal(formatSignedUsd('-1'), '-$0.000001');
  assert.equal(formatSignedUsd('0'), '$0.000000');
});
test('stageLock distinguishes LOADING from unapproved story states (UI-AT-01)', () => {
  const loadingReason = stageLock('production', {
    storyState: 'LOADING',
    shotsTotal: 0,
    shotsWithApprovedSelectedVideo: 0,
  });
  assert.ok(loadingReason);
  assert.doesNotMatch(loadingReason, /Approve the story/);
  assert.match(loadingReason, /Checking/);
});

test('resolveStageBanner derives live reason and blocker across LOADING -> DRAFT -> APPROVED transitions', () => {
  const whileLoading = resolveStageBanner(
    'production',
    { storyState: 'LOADING', shotsTotal: 0, shotsWithApprovedSelectedVideo: 0 },
    true,
  );
  assert.deepEqual(whileLoading, {
    reason: 'Checking story approval status (Gate 1)…',
    blocker: null,
  });

  const afterDraft = resolveStageBanner(
    'production',
    { storyState: 'DRAFT', shotsTotal: 4, shotsWithApprovedSelectedVideo: 0 },
    true,
  );
  assert.equal(afterDraft?.blocker, 'story');
  assert.match(afterDraft?.reason ?? '', /Approve the story/);

  const afterApproved = resolveStageBanner(
    'production',
    { storyState: 'APPROVED', shotsTotal: 4, shotsWithApprovedSelectedVideo: 0 },
    true,
  );
  assert.equal(afterApproved, null);
});

test('stageLock locks production until storyState is APPROVED (UI-AT-01)', () => {
  assert.match(
    stageLock('production', { storyState: 'DRAFT', shotsTotal: 4, shotsWithApprovedSelectedVideo: 0 }) ?? '',
    /Gate 1/,
  );
  assert.match(
    stageLock('production', { storyState: null, shotsTotal: 0, shotsWithApprovedSelectedVideo: 0 }) ?? '',
    /Gate 1/,
  );
  assert.equal(
    stageLock('production', { storyState: 'APPROVED', shotsTotal: 4, shotsWithApprovedSelectedVideo: 0 }),
    null,
  );
});

test('stageLock locks export until all shots have approved selected video (UI-AT-01)', () => {
  assert.match(
    stageLock('export', { storyState: 'APPROVED', shotsTotal: 8, shotsWithApprovedSelectedVideo: 5 }) ?? '',
    /3 shot\(s\)/,
  );
  assert.equal(
    stageLock('export', { storyState: 'APPROVED', shotsTotal: 8, shotsWithApprovedSelectedVideo: 8 }),
    null,
  );
  assert.equal(
    stageLock('brief', { storyState: 'DRAFT', shotsTotal: 0, shotsWithApprovedSelectedVideo: 0 }),
    null,
  );
  assert.equal(
    stageLock('costs', { storyState: 'DRAFT', shotsTotal: 0, shotsWithApprovedSelectedVideo: 0 }),
    null,
  );
});

test('computeBudgetSegments handles BIGINT micros without float overflow (UI-AT-02)', () => {
  const seg = computeBudgetSegments({
    budgetLimitUsdMicros: '9007199254740993000000',
    actualSpentUsdMicros: '4503599627370496500000',
    reservedOpenUsdMicros: '2251799813685248250000',
    pendingLiabilityUsdMicros: '0',
    availableUsdMicros: '2251799813685248250000',
    headroomUsdMicros: '2251799813685248250000',
    version: 1,
    warningThresholdBps: 8000,
    warning: false,
  });
  assert.equal(seg.spentPct, 50);
  assert.equal(seg.reservedPct, 25);
  assert.equal(seg.availablePct, 25);
  assert.equal(seg.overBudget, false);
});

test('computeBudgetSegments detects over-budget when headroom is negative (UI-AT-02)', () => {
  const seg = computeBudgetSegments({
    budgetLimitUsdMicros: '1000000',
    actualSpentUsdMicros: '900000',
    reservedOpenUsdMicros: '300000',
    pendingLiabilityUsdMicros: '0',
    availableUsdMicros: '0',
    headroomUsdMicros: '-200000',
    version: 2,
    warningThresholdBps: 8000,
    warning: true,
  });
  assert.equal(seg.overBudget, true);
  assert.equal(seg.spentPct, 90);
  assert.equal(seg.reservedPct, 10);
  assert.equal(seg.availablePct, 0);
});

test('createBudgetSyncGuard discards delayed GET arriving after direct PATCH commit', () => {
  const guard = createBudgetSyncGuard();
  const initialGetToken = guard.beginGet();

  const patchSnapshot = {
    budgetLimitUsdMicros: '25000000',
    actualSpentUsdMicros: '0',
    reservedOpenUsdMicros: '0',
    pendingLiabilityUsdMicros: '0',
    availableUsdMicros: '25000000',
    headroomUsdMicros: '25000000',
    version: 1,
    warningThresholdBps: 8000,
    warning: false,
  };
  const staleGetSnapshot = {
    ...patchSnapshot,
    budgetLimitUsdMicros: '10000000',
    availableUsdMicros: '10000000',
    headroomUsdMicros: '10000000',
    version: 0,
  };

  assert.equal(guard.acceptDirect(patchSnapshot).budgetLimitUsdMicros, '25000000');
  const afterDelayedGet = guard.acceptGet(initialGetToken, staleGetSnapshot);
  assert.equal(afterDelayedGet?.budgetLimitUsdMicros, '25000000');
  assert.equal(afterDelayedGet?.version, 1);
});

