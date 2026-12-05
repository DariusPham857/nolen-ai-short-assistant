import test from 'node:test';
import assert from 'node:assert/strict';
import * as production from '../lib/production-stage.ts';

const asset = (id, kind, review, extra = {}) => ({ id, attemptId: `attempt-${id}`, kind,
  shotRevisionId: 'current', mediaUrl: `/${id}`, latestReviewDecision: review, isSelected: false, ...extra });
const summarize = assets => production.buildShotMediaSummary({ assets, attempts: [], currentShotRevisionId: 'current' });

test('UI2-AT-04: displayed media keeps asset identity instead of latest failed attempt', () => {
  const summary = summarize([asset('approved', 'VIDEO', 'APPROVED', { isSelected: true })]);
  assert.equal(summary.previewVideo?.assetId, 'approved');
  assert.equal(summary.previewVideo?.attemptId, 'attempt-approved');
  assert.equal(summary.previewVideo?.review, 'APPROVED');
});

test('UI2-AT-03: newer pending assets win, rejected and stale assets never enter playback', () => {
  const summary = summarize([
    asset('early', 'VIDEO', null, { createdAt: '2026-12-01T00:00:00Z' }),
    asset('new', 'VIDEO', null, { createdAt: '2026-12-02T00:00:00Z' }),
    asset('rejected', 'VIDEO', 'REJECTED', { isSelected: true }),
    asset('old-revision', 'VIDEO', 'APPROVED', { shotRevisionId: 'old', isSelected: true }),
  ]);
  assert.equal(summary.previewVideo?.assetId, 'new');
  assert.equal(summary.previewVideo?.review, 'PENDING_REVIEW');
  assert.equal(summary.videoApproved, false);
});

test('UI2-AT-03: selected approved video wins over a newer pending video', () => {
  const summary = summarize([asset('pending', 'VIDEO', null), asset('chosen', 'VIDEO', 'APPROVED', { isSelected: true })]);
  assert.equal(summary.previewVideo?.assetId, 'chosen');
});

test('UI2-AT-03: timeline preserves canonical offsets and falls back to keyframe/placeholder', () => {
  const timeline = production.buildPreviewTimeline([
    { shotId: 'a', durationSeconds: 4, media: summarize([asset('kf', 'IMAGE', null)]) },
    { shotId: 'b', durationSeconds: 6, media: summarize([]) },
    { shotId: 'c', durationSeconds: 3, media: summarize([asset('v', 'VIDEO', 'APPROVED', { isSelected: true })]) },
  ]);
  assert.deepEqual(timeline.map(t => [t.startSeconds, t.endSeconds]), [[0,4],[4,10],[10,13]]);
  assert.equal(timeline[0].source.kind, 'IMAGE');
  assert.equal(timeline[1].source, null);
  assert.equal(timeline[2].source.kind, 'VIDEO');
  assert.equal(production.locatePreviewTime(timeline, 4).index, 1);
  assert.equal(production.locatePreviewTime(timeline, 100).offsetSeconds, 3);
  assert.equal(production.locatePreviewTime(timeline, -1).offsetSeconds, 0);
  assert.equal(production.locatePreviewTime([], 0), null);
});


test('UI2-AT-04: source metadata comes from its own attempt, not a later failed regeneration', () => {
  const summary = production.buildShotMediaSummary({ currentShotRevisionId: 'current',
    assets: [asset('approved', 'VIDEO', 'APPROVED', { isSelected: true })],
    attempts: [
      { id: 'attempt-approved', shotRevisionId: 'current', kind: 'VIDEO', state: 'SUCCEEDED', provider: 'RUNWAY', executionMode: 'REPLAY', createdAt: '2026-12-01T00:00:00Z' },
      { id: 'later', shotRevisionId: 'current', kind: 'VIDEO', state: 'FAILED', provider: 'FAL_KLING', executionMode: 'LIVE', createdAt: '2026-12-02T00:00:00Z' },
    ],
  });
  assert.equal(summary.previewVideo?.attemptState, 'SUCCEEDED');
  assert.equal(summary.previewVideo?.provider, 'RUNWAY');
  assert.equal(summary.previewVideo?.executionMode, 'REPLAY');
  assert.equal(summary.latestVideoAttemptState, 'FAILED');
});
