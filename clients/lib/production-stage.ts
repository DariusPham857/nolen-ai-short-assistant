import { formatMicros } from '@nolen/contracts';

export type ProductionLens = 'continuity' | 'keyframe' | 'video';
export type ProductionMatrixFilter = 'ALL' | 'NEEDS_WORK' | 'READY' | 'FAILED';
export type VideoProviderId = 'RUNWAY' | 'FAL_KLING' | 'LOCAL_PAN_ZOOM';
export type AttemptStateSnapshot =
  | 'QUEUED'
  | 'SUBMITTED'
  | 'SUBMISSION_UNCERTAIN'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELED';

export interface RateCardLike {
  id: string;
  provider: string;
  model: string;
  operation: string;
  rateType: string;
  unitPriceUsdMicros: string;
  sourceRef?: string;
}

export interface ShotAssetSnapshotInput {
  attemptId?: string;
  createdAt?: string;
  id?: string;
  shotRevisionId?: string | null;
  kind: string;
  mediaUrl?: string | null;
  latestReviewDecision: string | null;
  isSelected: boolean;
}

export interface ShotAttemptSnapshotInput {
  executionMode?: 'LIVE' | 'REPLAY';
  id?: string;
  shotRevisionId?: string | null;
  kind: string;
  state: AttemptStateSnapshot;
  provider?: string | null;
  createdAt?: string;
}

export interface PreviewMedia {
  attemptState: AttemptStateSnapshot | null;
  provider: string | null;
  executionMode: 'LIVE' | 'REPLAY' | null;
  assetId: string | null;
  attemptId: string | null;
  shotRevisionId: string | null;
  kind: 'IMAGE' | 'VIDEO';
  url: string;
  review: 'APPROVED' | 'PENDING_REVIEW';
  selected: boolean;
}

export interface ShotMediaSummary {
  previewKeyframe: PreviewMedia | null;
  previewVideo: PreviewMedia | null;
  keyframeApproved: boolean;
  keyframePending: boolean;
  videoApproved: boolean;
  videoPending: boolean;
  attemptsCount: number;
  keyframeMediaUrl: string | null;
  videoMediaUrl: string | null;
  pendingKeyframeMediaUrl: string | null;
  pendingVideoMediaUrl: string | null;
  latestKeyframeAttemptState: AttemptStateSnapshot | null;
  latestVideoAttemptState: AttemptStateSnapshot | null;
  latestVideoProvider: string | null;
}

export const EMPTY_SHOT_MEDIA_SUMMARY: ShotMediaSummary = {
  previewKeyframe: null,
  previewVideo: null,
  keyframeApproved: false,
  keyframePending: false,
  videoApproved: false,
  videoPending: false,
  attemptsCount: 0,
  keyframeMediaUrl: null,
  videoMediaUrl: null,
  pendingKeyframeMediaUrl: null,
  pendingVideoMediaUrl: null,
  latestKeyframeAttemptState: null,
  latestVideoAttemptState: null,
  latestVideoProvider: null,
};

export interface VideoProviderOptionEstimate {
  provider: VideoProviderId;
  label: string;
  rateCard: RateCardLike | null;
  eligible: boolean;
  ineligibleReason: string | null;
  estimatedMicros: string | null;
  formattedCost: string;
  isCheapest: boolean;
}

const VIDEO_PROVIDER_CATALOG: Array<{ provider: VideoProviderId; label: string }> = [
  { provider: 'LOCAL_PAN_ZOOM', label: 'Local Pan/Zoom (Cost-saving static)' },
  { provider: 'RUNWAY', label: 'Runway Gen-4 Turbo (I2V)' },
  { provider: 'FAL_KLING', label: 'fal.ai Kling v3 Pro (I2V)' },
];

/** Select the deterministic active rate card matching operation, provider, and execution mode. */
export function pickRateCardForMode<T extends RateCardLike>(
  cards: T[],
  operation: 'IMAGE' | 'VIDEO',
  provider: string,
  mode: 'REPLAY' | 'LIVE',
): T | undefined {
  const matches = cards.filter(rc => rc.operation === operation && rc.provider === provider);
  if (mode === 'LIVE') {
    if (provider !== 'LOCAL_PAN_ZOOM') return undefined;
    return matches.find(rc => rc.sourceRef && !rc.sourceRef.includes('MODELED_ONLY'));
  }
  return matches.find(rc => !rc.sourceRef || rc.sourceRef.includes('MODELED_ONLY')) ?? matches[0];
}

/**
 * Computes exact BigInt USD micros estimate from a rate card and pricingUnits.
 * Returns null if the rate card is unavailable.
 */
export function estimateRateCardCostMicros(
  rateCard: RateCardLike | null | undefined,
  pricingUnits: number,
): string | null {
  if (!rateCard) return null;
  const unitPrice = BigInt(rateCard.unitPriceUsdMicros);
  const units = rateCard.rateType === 'FIXED_PER_REQUEST' ? 1n : BigInt(Math.max(1, Math.trunc(pricingUnits)));
  return (unitPrice * units).toString();
}

/**
 * Formats an estimated cost via `@nolen/contracts` `formatMicros`.
 * `LOCAL_PAN_ZOOM` always displays `$0.000000`; unavailable estimates for other providers display `—`.
 */
export function formatProviderEstimate(provider: string, estimatedMicros: string | null): string {
  if (estimatedMicros === null) {
    return provider === 'LOCAL_PAN_ZOOM' ? `$${formatMicros('0')}` : '—';
  }
  return `$${formatMicros(estimatedMicros)}`;
}

/**
 * Evaluates all baseline video provider options for a shot, computing exact BigInt estimates
 * and applying the D5 `Cheapest` badge rule (only when >= 2 eligible options exist, including ties).
 */
export function computeVideoProviderOptions(input: {
  rateCards: RateCardLike[];
  executionMode: 'REPLAY' | 'LIVE';
  durationSeconds: number;
  keyframeApproved: boolean;
  storyApproved: boolean;
}): VideoProviderOptionEstimate[] {
  const pricingUnits = Math.max(1, Math.trunc(input.durationSeconds));

  const draft = VIDEO_PROVIDER_CATALOG.map(entry => {
    const rateCard = pickRateCardForMode(input.rateCards, 'VIDEO', entry.provider, input.executionMode) ?? null;
    const estimatedMicros =
      entry.provider === 'LOCAL_PAN_ZOOM'
        ? (estimateRateCardCostMicros(rateCard, pricingUnits) ?? '0')
        : estimateRateCardCostMicros(rateCard, pricingUnits);
    const formattedCost = formatProviderEstimate(entry.provider, estimatedMicros);

    let ineligibleReason: string | null = null;
    if (!input.storyApproved) {
      ineligibleReason = 'Approve the story (Gate 1) first.';
    } else if (!input.keyframeApproved) {
      ineligibleReason = 'Approved keyframe required first.';
    } else if (!rateCard) {
      ineligibleReason =
        input.executionMode === 'LIVE' && entry.provider !== 'LOCAL_PAN_ZOOM'
          ? 'Unavailable in LIVE mode (use REPLAY or Local Pan/Zoom).'
          : `No active rate card for ${entry.provider}.`;
    } else if (input.durationSeconds < 1 || input.durationSeconds > 60) {
      ineligibleReason = `Unsupported shot duration ${input.durationSeconds}s.`;
    }

    return {
      provider: entry.provider,
      label: entry.label,
      rateCard,
      eligible: ineligibleReason === null,
      ineligibleReason,
      estimatedMicros,
      formattedCost,
      isCheapest: false,
    };
  });

  const eligibleWithEstimate = draft.filter(
    (item): item is VideoProviderOptionEstimate & { estimatedMicros: string } =>
      item.eligible && item.estimatedMicros !== null,
  );
  if (eligibleWithEstimate.length >= 2) {
    let minMicros = BigInt(eligibleWithEstimate[0].estimatedMicros);
    for (let i = 1; i < eligibleWithEstimate.length; i++) {
      const val = BigInt(eligibleWithEstimate[i].estimatedMicros);
      if (val < minMicros) minMicros = val;
    }
    for (const item of draft) {
      if (item.eligible && item.estimatedMicros !== null && BigInt(item.estimatedMicros) === minMicros) {
        item.isCheapest = true;
      }
    }
  }

  return draft;
}

function pickLatestAttempt<T extends ShotAttemptSnapshotInput>(
  attempts: T[],
  kind: 'IMAGE' | 'VIDEO',
): T | null {
  const matching = attempts.filter(a => a.kind === kind);
  if (matching.length === 0) return null;
  let best = matching[0];
  let bestTime = best.createdAt ? Date.parse(best.createdAt) : Number.NEGATIVE_INFINITY;
  for (let i = 1; i < matching.length; i++) {
    const candidate = matching[i];
    const t = candidate.createdAt ? Date.parse(candidate.createdAt) : Number.NEGATIVE_INFINITY;
    if (Number.isFinite(t) && (!Number.isFinite(bestTime) || t > bestTime)) {
      best = candidate;
      bestTime = t;
    }
  }
  return best;
}

/**
 * Builds D4-compliant per-shot media snapshot:
 * - Provider & attempt states come from the latest IMAGE/VIDEO attempt of `currentShotRevisionId`.
 * - Selected and pending media URLs are projected separately for preview.
 */
export function buildShotMediaSummary(input: {
  assets: ShotAssetSnapshotInput[];
  attempts: ShotAttemptSnapshotInput[];
  currentShotRevisionId?: string | null;
}): ShotMediaSummary {
  const revId = input.currentShotRevisionId;
  const scopedAssets = revId ? input.assets.filter(a => !a.shotRevisionId || a.shotRevisionId === revId) : input.assets;
  const scopedAttempts = revId
    ? input.attempts.filter(a => !a.shotRevisionId || a.shotRevisionId === revId)
    : input.attempts;

  const selectedKf = scopedAssets.find(a => a.kind === 'IMAGE' && a.isSelected && a.latestReviewDecision === 'APPROVED');
  const selectedVideo = scopedAssets.find(a => a.kind === 'VIDEO' && a.isSelected && a.latestReviewDecision === 'APPROVED');
  const pendingAssets = scopedAssets.filter(a => !a.latestReviewDecision || a.latestReviewDecision === 'PENDING_REVIEW')
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  const pendingKf = pendingAssets.find(a => a.kind === 'IMAGE');
  const pendingVideo = pendingAssets.find(a => a.kind === 'VIDEO');

  const keyframeApproved = Boolean(selectedKf && selectedKf.latestReviewDecision === 'APPROVED');
  const keyframePending = !keyframeApproved && Boolean(pendingKf);

  const videoApproved = Boolean(selectedVideo && selectedVideo.latestReviewDecision === 'APPROVED');
  const videoPending = !videoApproved && Boolean(pendingVideo);

  const latestKfAttempt = pickLatestAttempt(scopedAttempts, 'IMAGE');
  const latestVideoAttempt = pickLatestAttempt(scopedAttempts, 'VIDEO');

  return {
    previewKeyframe: projectPreviewMedia(selectedKf ?? pendingKf, scopedAttempts),
    previewVideo: projectPreviewMedia(selectedVideo ?? pendingVideo, scopedAttempts),
    keyframeApproved,
    keyframePending,
    videoApproved,
    videoPending,
    attemptsCount: scopedAttempts.length,
    keyframeMediaUrl: selectedKf?.mediaUrl ?? null,
    videoMediaUrl: selectedVideo?.mediaUrl ?? null,
    pendingKeyframeMediaUrl: pendingKf?.mediaUrl ?? null,
    pendingVideoMediaUrl: pendingVideo?.mediaUrl ?? null,
    latestKeyframeAttemptState: latestKfAttempt?.state ?? null,
    latestVideoAttemptState: latestVideoAttempt?.state ?? null,
    latestVideoProvider: latestVideoAttempt?.provider ?? null,
  };
}

/** Deterministic row filter predicate for the Production Matrix. */
export function matchesProductionFilter(
  summary: ShotMediaSummary,
  filter: ProductionMatrixFilter,
): boolean {
  switch (filter) {
    case 'ALL':
      return true;
    case 'READY':
      return summary.videoApproved;
    case 'FAILED':
      return (
        summary.latestKeyframeAttemptState === 'FAILED' ||
        summary.latestKeyframeAttemptState === 'CANCELED' ||
        summary.latestVideoAttemptState === 'FAILED' ||
        summary.latestVideoAttemptState === 'CANCELED'
      );
    case 'NEEDS_WORK':
      return !summary.videoApproved;
  }
}

export interface FlatShotRef {
  shotId: string;
  scene: number;
  shot: number;
}

/** Steps to the previous or next shot across scenes cleanly, returning null at boundaries. */
export function adjacentShotSelection(
  flatShots: FlatShotRef[],
  currentShotId: string | undefined,
  direction: 'prev' | 'next',
): FlatShotRef | null {
  if (flatShots.length === 0) return null;
  const idx = currentShotId ? flatShots.findIndex(s => s.shotId === currentShotId) : 0;
  const safeIdx = idx >= 0 ? idx : 0;
  const targetIdx = direction === 'prev' ? safeIdx - 1 : safeIdx + 1;
  if (targetIdx < 0 || targetIdx >= flatShots.length) return null;
  return flatShots[targetIdx];
}

/** Keep the displayed asset identity separate from the latest generation attempt. */
function projectPreviewMedia(asset: ShotAssetSnapshotInput | undefined, attempts: ShotAttemptSnapshotInput[]): PreviewMedia | null {
  if (!asset?.mediaUrl || (asset.kind !== 'IMAGE' && asset.kind !== 'VIDEO')) return null;
  const attempt = asset.attemptId ? attempts.find(candidate => candidate.id === asset.attemptId) : undefined;
  return { attemptState: attempt?.state ?? null, provider: attempt?.provider ?? null, executionMode: attempt?.executionMode ?? null,
    assetId: asset.id ?? null, attemptId: asset.attemptId ?? null,
    shotRevisionId: asset.shotRevisionId ?? null, kind: asset.kind, url: asset.mediaUrl,
    review: asset.latestReviewDecision === 'APPROVED' ? 'APPROVED' : 'PENDING_REVIEW',
    selected: asset.isSelected };
}

export interface PreviewTimelineItem {
  shotId: string;
  durationSeconds: number;
  startSeconds: number;
  endSeconds: number;
  source: PreviewMedia | null;
}

/** Project saved canonical durations; readiness filters never alter playback order. */
export function buildPreviewTimeline(shots: Array<{ shotId: string; durationSeconds: number; media: ShotMediaSummary }>): PreviewTimelineItem[] {
  let cursor = 0;
  return shots.map(shot => {
    const startSeconds = cursor;
    cursor += shot.durationSeconds;
    return { shotId: shot.shotId, durationSeconds: shot.durationSeconds, startSeconds,
      endSeconds: cursor, source: shot.media.previewVideo ?? shot.media.previewKeyframe ?? null };
  });
}

/** Resolve seek boundaries deterministically, including exact cuts and the final frame. */
export function locatePreviewTime(items: PreviewTimelineItem[], seconds: number): { index: number; offsetSeconds: number } | null {
  if (!items.length) return null;
  const clamped = Math.min(Math.max(Number.isFinite(seconds) ? seconds : 0, 0), items[items.length - 1].endSeconds);
  const found = items.findIndex(item => clamped < item.endSeconds);
  const index = found < 0 ? items.length - 1 : found;
  return { index, offsetSeconds: clamped - items[index].startSeconds };
}
