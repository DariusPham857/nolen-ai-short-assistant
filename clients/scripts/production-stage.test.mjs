import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjacentShotSelection,
  buildShotMediaSummary,
  computeVideoProviderOptions,
  formatProviderEstimate,
  matchesProductionFilter,
  pickRateCardForMode,
} from '../lib/production-stage.ts';

const SAMPLE_RATE_CARDS = [
  {
    id: '00000000-0000-4000-a000-000000000001',
    provider: 'GEMINI',
    model: 'gemini-3.1-flash-image',
    operation: 'IMAGE',
    rateType: 'FIXED_PER_REQUEST',
    unitPriceUsdMicros: '67000',
    sourceRef: 'MODELED_ONLY',
  },
  {
    id: '00000000-0000-4000-a000-000000000002',
    provider: 'RUNWAY',
    model: 'gen4_turbo',
    operation: 'VIDEO',
    rateType: 'PER_SECOND',
    unitPriceUsdMicros: '50000',
    sourceRef: 'MODELED_ONLY',
  },
  {
    id: '00000000-0000-4000-a000-000000000003',
    provider: 'FAL_KLING',
    model: 'fal-ai/kling-video/v3/pro/image-to-video',
    operation: 'VIDEO',
    rateType: 'PER_SECOND',
    unitPriceUsdMicros: '140000',
    sourceRef: 'MODELED_ONLY',
  },
  {
    id: '00000000-0000-4000-a000-000000000004',
    provider: 'LOCAL_PAN_ZOOM',
    model: 'ffmpeg-pan-zoom',
    operation: 'VIDEO',
    rateType: 'FIXED_PER_REQUEST',
    unitPriceUsdMicros: '0',
    sourceRef: 'MODELED_ONLY',
  },
  {
    id: '00000000-0000-4000-a000-000000000005',
    provider: 'LOCAL_PAN_ZOOM',
    model: 'ffmpeg-pan-zoom',
    operation: 'VIDEO',
    rateType: 'FIXED_PER_REQUEST',
    unitPriceUsdMicros: '0',
    sourceRef: 'LOCAL_VERIFIED',
  },
];

test('D5: formatProviderEstimate formats LOCAL_PAN_ZOOM as $0.000000 and missing estimates as em-dash', () => {
  assert.equal(formatProviderEstimate('LOCAL_PAN_ZOOM', '0'), '$0.000000');
  assert.equal(formatProviderEstimate('LOCAL_PAN_ZOOM', null), '$0.000000');
  assert.equal(formatProviderEstimate('RUNWAY', null), '—');
  assert.equal(formatProviderEstimate('FAL_KLING', null), '—');
  assert.equal(formatProviderEstimate('RUNWAY', '250000'), '$0.250000');
  assert.equal(formatProviderEstimate('GEMINI', '3500'), '$0.003500');
});

test('D5: Cheapest label is shown only when >=2 eligible options exist and handles ties', () => {
  // Single eligible option (LIVE mode allows only LOCAL_PAN_ZOOM) -> never show Cheapest
  const liveOptions = computeVideoProviderOptions({
    rateCards: SAMPLE_RATE_CARDS,
    executionMode: 'LIVE',
    durationSeconds: 5,
    keyframeApproved: true,
    storyApproved: true,
  });
  assert.equal(liveOptions.filter(o => o.eligible).length, 1);
  assert.equal(liveOptions.some(o => o.isCheapest), false);
  assert.equal(liveOptions.find(o => o.provider === 'LOCAL_PAN_ZOOM')?.formattedCost, '$0.000000');
  assert.equal(liveOptions.find(o => o.provider === 'RUNWAY')?.formattedCost, '—');
  assert.equal(liveOptions.find(o => o.provider === 'FAL_KLING')?.formattedCost, '—');

  // Keyframe not approved -> 0 eligible options -> no Cheapest
  const blockedOptions = computeVideoProviderOptions({
    rateCards: SAMPLE_RATE_CARDS,
    executionMode: 'REPLAY',
    durationSeconds: 5,
    keyframeApproved: false,
    storyApproved: true,
  });
  assert.equal(blockedOptions.filter(o => o.eligible).length, 0);
  assert.equal(blockedOptions.some(o => o.isCheapest), false);

  // REPLAY mode with keyframe approved -> 3 eligible options -> LOCAL_PAN_ZOOM is Cheapest ($0.000000)
  const replayOptions = computeVideoProviderOptions({
    rateCards: SAMPLE_RATE_CARDS,
    executionMode: 'REPLAY',
    durationSeconds: 5,
    keyframeApproved: true,
    storyApproved: true,
  });
  assert.equal(replayOptions.filter(o => o.eligible).length, 3);
  assert.equal(replayOptions.find(o => o.provider === 'LOCAL_PAN_ZOOM')?.isCheapest, true);
  assert.equal(replayOptions.find(o => o.provider === 'RUNWAY')?.formattedCost, '$0.250000');
  assert.equal(replayOptions.find(o => o.provider === 'RUNWAY')?.isCheapest, false);
  assert.equal(replayOptions.find(o => o.provider === 'FAL_KLING')?.formattedCost, '$0.700000');
  assert.equal(replayOptions.find(o => o.provider === 'FAL_KLING')?.isCheapest, false);

  // Ties between two $0.250000 eligible providers -> both labeled Cheapest
  const tiedCards = [
    {
      id: 'rc-r',
      provider: 'RUNWAY',
      model: 'gen4_turbo',
      operation: 'VIDEO',
      rateType: 'PER_SECOND',
      unitPriceUsdMicros: '50000',
      sourceRef: 'MODELED_ONLY',
    },
    {
      id: 'rc-k',
      provider: 'FAL_KLING',
      model: 'kling',
      operation: 'VIDEO',
      rateType: 'PER_SECOND',
      unitPriceUsdMicros: '50000',
      sourceRef: 'MODELED_ONLY',
    },
  ];
  const tiedOptions = computeVideoProviderOptions({
    rateCards: tiedCards,
    executionMode: 'REPLAY',
    durationSeconds: 5,
    keyframeApproved: true,
    storyApproved: true,
  });
  assert.equal(tiedOptions.find(o => o.provider === 'RUNWAY')?.isCheapest, true);
  assert.equal(tiedOptions.find(o => o.provider === 'FAL_KLING')?.isCheapest, true);
  assert.equal(tiedOptions.find(o => o.provider === 'LOCAL_PAN_ZOOM')?.isCheapest, false);
});

test('D4: buildShotMediaSummary scopes provider/attempt state to current ShotRevision and mediaUrl to selected asset', () => {
  const summary = buildShotMediaSummary({
    currentShotRevisionId: 'sr-current',
    assets: [
      {
        id: 'kf-old',
        shotRevisionId: 'sr-old',
        kind: 'IMAGE',
        mediaUrl: '/api/assets/kf-old/media',
        latestReviewDecision: 'APPROVED',
        isSelected: true,
      },
      {
        id: 'kf-selected',
        shotRevisionId: 'sr-current',
        kind: 'IMAGE',
        mediaUrl: '/api/assets/kf-selected/media',
        latestReviewDecision: 'APPROVED',
        isSelected: true,
      },
      {
        id: 'vid-selected',
        shotRevisionId: 'sr-current',
        kind: 'VIDEO',
        mediaUrl: '/api/assets/vid-selected/media',
        latestReviewDecision: 'APPROVED',
        isSelected: true,
      },
    ],
    attempts: [
      // Latest VIDEO attempt failed with FAL_KLING, even though earlier RUNWAY asset is still selected
      {
        id: 'att-3',
        shotRevisionId: 'sr-current',
        kind: 'VIDEO',
        state: 'FAILED',
        provider: 'FAL_KLING',
        createdAt: '2026-11-30T10:05:00.000Z',
      },
      {
        id: 'att-2',
        shotRevisionId: 'sr-current',
        kind: 'VIDEO',
        state: 'SUCCEEDED',
        provider: 'RUNWAY',
        createdAt: '2026-11-30T10:02:00.000Z',
      },
      {
        id: 'att-1',
        shotRevisionId: 'sr-current',
        kind: 'IMAGE',
        state: 'SUCCEEDED',
        provider: 'GEMINI',
        createdAt: '2026-11-30T10:01:00.000Z',
      },
      {
        id: 'att-stale',
        shotRevisionId: 'sr-old',
        kind: 'VIDEO',
        state: 'RUNNING',
        provider: 'LOCAL_PAN_ZOOM',
        createdAt: '2026-11-30T10:06:00.000Z',
      },
    ],
  });

  assert.equal(summary.keyframeApproved, true);
  assert.equal(summary.videoApproved, true);
  assert.equal(summary.keyframeMediaUrl, '/api/assets/kf-selected/media');
  assert.equal(summary.videoMediaUrl, '/api/assets/vid-selected/media');
  assert.equal(summary.latestKeyframeAttemptState, 'SUCCEEDED');
  assert.equal(summary.latestVideoAttemptState, 'FAILED');
  assert.equal(summary.latestVideoProvider, 'FAL_KLING');
  assert.equal(summary.attemptsCount, 3);
});

test('Production preview uses pending media from the current ShotRevision', () => {
  const assets = [
    { kind: 'IMAGE', shotRevisionId: 'previous', mediaUrl: '/old.png', latestReviewDecision: null, isSelected: false },
    { kind: 'IMAGE', shotRevisionId: 'current', mediaUrl: '/current.png', latestReviewDecision: null, isSelected: false },
    { kind: 'VIDEO', shotRevisionId: 'current', mediaUrl: '/pending.mp4', latestReviewDecision: null, isSelected: false },
    { kind: 'VIDEO', shotRevisionId: 'current', mediaUrl: '/selected.mp4', latestReviewDecision: 'APPROVED', isSelected: true },
  ];
  const summary = buildShotMediaSummary({ assets, attempts: [], currentShotRevisionId: 'current' });
  assert.equal(summary.pendingKeyframeMediaUrl, '/current.png');
  assert.equal(summary.keyframeApproved, false);
  assert.equal(summary.pendingVideoMediaUrl, '/pending.mp4');
  assert.equal(summary.videoMediaUrl, '/selected.mp4');
  assert.equal(summary.videoApproved, true);
  assert.equal(buildShotMediaSummary({ assets, attempts: [], currentShotRevisionId: 'next' }).pendingKeyframeMediaUrl, null);
});

test('Matrix filter and prev/next navigation behave deterministically', () => {
  const ready = {
    keyframeApproved: true,
    keyframePending: false,
    videoApproved: true,
    videoPending: false,
    attemptsCount: 2,
    keyframeMediaUrl: '/k.png',
    videoMediaUrl: '/v.mp4',
    latestKeyframeAttemptState: 'SUCCEEDED',
    latestVideoAttemptState: 'SUCCEEDED',
    latestVideoProvider: 'LOCAL_PAN_ZOOM',
  };
  const failed = {
    ...ready,
    videoApproved: false,
    videoMediaUrl: null,
    latestVideoAttemptState: 'FAILED',
  };

  assert.equal(matchesProductionFilter(ready, 'ALL'), true);
  assert.equal(matchesProductionFilter(ready, 'READY'), true);
  assert.equal(matchesProductionFilter(ready, 'NEEDS_WORK'), false);
  assert.equal(matchesProductionFilter(failed, 'FAILED'), true);
  assert.equal(matchesProductionFilter(failed, 'NEEDS_WORK'), true);

  const flat = [
    { shotId: 's1', scene: 0, shot: 0 },
    { shotId: 's2', scene: 0, shot: 1 },
    { shotId: 's3', scene: 1, shot: 0 },
  ];
  assert.equal(adjacentShotSelection(flat, 's1', 'prev'), null);
  assert.deepEqual(adjacentShotSelection(flat, 's1', 'next'), { shotId: 's2', scene: 0, shot: 1 });
  assert.deepEqual(adjacentShotSelection(flat, 's2', 'next'), { shotId: 's3', scene: 1, shot: 0 });
  assert.equal(adjacentShotSelection(flat, 's3', 'next'), null);
  assert.equal(pickRateCardForMode(SAMPLE_RATE_CARDS, 'VIDEO', 'RUNWAY', 'LIVE'), undefined);
});
