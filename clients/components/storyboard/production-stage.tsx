'use client';
import { useMemo, useRef, useState } from 'react';
import {
  formatMicros,
  type GenerationPreviewResponse,
  type ShotSpec,
  type Storyboard,
  type StoryContent,
} from '@nolen/contracts';
import { computeContinuityDiff } from '../../lib/gate1';
import {
  adjacentShotSelection,
  computeVideoProviderOptions,
  EMPTY_SHOT_MEDIA_SUMMARY,
  estimateRateCardCostMicros,
  formatProviderEstimate,
  matchesProductionFilter,
  pickRateCardForMode,
  type FlatShotRef,
  type ProductionLens,
  type ProductionMatrixFilter,
  type ShotMediaSummary,
  type VideoProviderId,
} from '../../lib/production-stage';
import { Button } from '../ui/button';
import {
  AssetReviewBadge,
  AttemptStateBadge,
  KeyframePolicyBadge,
} from '../workstation/state-badges';
import { CheckCircleIcon, FilmIcon, ImageIcon, LockIcon, XIcon } from '../workstation/icons';
import type { PendingAttempt, RateCardSummary } from './use-storyboard-state';

const selectClass = 'w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 h-8';

export interface ProductionStageProps {
  board: Storyboard | null;
  content: StoryContent | null;
  dirty: boolean;
  disabled: boolean;
  selected: { scene: number; shot: number };
  selectedLens: ProductionLens;
  setSelectedLens: (lens: ProductionLens) => void;
  onSelectShot: (shotId: string, lens?: ProductionLens) => void;
  onGoToKeyframe: (shotId: string) => void;
  onGoToStory: () => void;
  shotMediaMap: Record<string, ShotMediaSummary>;
  rateCards: RateCardSummary[];
  executionMode: 'REPLAY' | 'LIVE';
  setExecutionMode: React.Dispatch<React.SetStateAction<'REPLAY' | 'LIVE'>>;
  selectedVideoProvider: VideoProviderId;
  setSelectedVideoProvider: (provider: VideoProviderId) => void;
  imagePreview: GenerationPreviewResponse | null;
  videoPreview: GenerationPreviewResponse | null;
  previewError: string | null;
  previewLoadingKind: 'IMAGE' | 'VIDEO' | null;
  generatingKind: 'IMAGE' | 'VIDEO' | null;
  generatingProgress: string | null;
  generationError: string | null;
  setGenerationError: (err: string | null) => void;
  pendingAttempt: PendingAttempt | null;
  onFetchPreview: (kind: 'IMAGE' | 'VIDEO') => Promise<GenerationPreviewResponse | null>;
  onGenerate: (kind: 'IMAGE' | 'VIDEO', retryPending?: PendingAttempt) => Promise<void>;
  onDiscardPendingAttempt: (attemptKind: 'IMAGE' | 'VIDEO', provider: string) => void;
  onOpenKeyframeModal: () => void;
  onOpenVideoModal: () => void;
}

interface MatrixRowData {
  shotId: string;
  sceneIndex: number;
  shotIndex: number;
  flatIndex: number;
  spec: ShotSpec;
  keyframeRequirement: 'REQUIRED' | 'OPTIONAL';
  media: ShotMediaSummary;
  continuityMismatchCount: number;
  continuityWaivedCount: number;
}

/**
 * Stage 4 Production Workstation (UI-04):
 * Shot readiness matrix (Continuity | Keyframe | Video) + side-by-side Inspector
 * with provider cost estimates (`$0.000000` for LOCAL_PAN_ZOOM, `—` when unavailable).
 */
export function ProductionStage({
  board,
  content,
  dirty,
  disabled,
  selected,
  selectedLens,
  setSelectedLens,
  onSelectShot,
  onGoToKeyframe,
  onGoToStory,
  shotMediaMap,
  rateCards,
  executionMode,
  setExecutionMode,
  selectedVideoProvider,
  setSelectedVideoProvider,
  imagePreview,
  videoPreview,
  previewError,
  previewLoadingKind,
  generatingKind,
  generatingProgress,
  generationError,
  setGenerationError,
  pendingAttempt,
  onFetchPreview,
  onGenerate,
  onDiscardPendingAttempt,
  onOpenKeyframeModal,
  onOpenVideoModal,
}: ProductionStageProps) {
  const [filter, setFilter] = useState<ProductionMatrixFilter>('ALL');
  const inspectorRef = useRef<HTMLDivElement>(null);

  /** On stacked layouts, bring the selected shot's review controls into reach. */
  function focusMobileInspector() {
    if (window.matchMedia('(min-width: 768px)').matches) return;
    const inspector = inspectorRef.current;
    inspector?.scrollIntoView({ block: 'start' });
    inspector?.focus({ preventScroll: true });
  }

  const isStoryApproved = board?.active?.state === 'APPROVED';
  const activeEvidence = board?.revision?.id === board?.active?.id ? board : null;

  const matrixRows = useMemo<MatrixRowData[]>(() => {
    if (!content) return [];
    const rows: MatrixRowData[] = [];
    const allShots = content.scenes.flatMap(s => s.shots);
    let cursor = 0;

    for (let si = 0; si < content.scenes.length; si++) {
      const scene = content.scenes[si];
      for (let qi = 0; qi < scene.shots.length; qi++) {
        const s = scene.shots[qi];
        const flatIndex = cursor;
        cursor += 1;
        if (!s.id) continue;
        const previousShot = flatIndex > 0 ? (allShots[flatIndex - 1] ?? null) : null;
        const diffRows = computeContinuityDiff(
          previousShot,
          s,
          content.storyBible,
          activeEvidence?.waivers ?? [],
          flatIndex,
          false,
          activeEvidence?.validation?.findings ?? [],
        );
        const continuityMismatchCount = diffRows.filter(r => r.status === 'MISMATCH').length;
        const continuityWaivedCount = diffRows.filter(r => r.status === 'WAIVED').length;
        const shotRev = board?.active?.shotRevisions[s.id];

        rows.push({
          shotId: s.id,
          sceneIndex: si,
          shotIndex: qi,
          flatIndex,
          spec: s.spec,
          keyframeRequirement: shotRev?.policy.effectiveRequirement ?? 'REQUIRED',
          media: shotMediaMap[s.id] ?? EMPTY_SHOT_MEDIA_SUMMARY,
          continuityMismatchCount,
          continuityWaivedCount,
        });
      }
    }
    return rows;
  }, [activeEvidence, board, content, shotMediaMap]);

  const flatShotRefs = useMemo<FlatShotRef[]>(
    () => matrixRows.map(r => ({ shotId: r.shotId, scene: r.sceneIndex, shot: r.shotIndex })),
    [matrixRows],
  );

  // D3: Opening #production while Story is not APPROVED renders the Production region with a lock banner (not the matrix).
  if (!isStoryApproved) {
    const currentState = board?.active?.state ?? null;
    return (
      <section
        id="production"
        tabIndex={-1}
        aria-label="Production"
        data-production-stage
        className="space-y-4 scroll-mt-40"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-3">
          <h1 className="text-2xl font-bold">Production</h1>
        </div>
        <div
          data-testid="production-lock-banner"
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-700/60 bg-amber-950/30 p-4 text-sm text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <LockIcon className="size-4 mt-0.5 text-amber-400 shrink-0" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-100">
                Approve the story (Gate 1) before generating keyframes or videos.
              </p>
              <p className="text-xs text-amber-300/90">
                Current StoryRevision state: {currentState ?? 'NO PLAN'}. Production matrix and media dispatch unlock once Gate 1 is APPROVED.
              </p>
            </div>
          </div>
          <Button type="button" variant="outline" onClick={onGoToStory} className="border-amber-600/60 text-amber-200 hover:bg-amber-950/50">
            Go to Story &amp; Bible
          </Button>
        </div>
      </section>
    );
  }

  if (!content || matrixRows.length === 0) {
    return (
      <section
        id="production"
        tabIndex={-1}
        aria-label="Production"
        data-production-stage
        className="space-y-4 scroll-mt-40"
      >
        <h1 className="text-2xl font-bold">Production</h1>
        <p className="text-sm text-zinc-400">No saved shots available for production yet.</p>
      </section>
    );
  }

  const activeRow =
    matrixRows.find(r => r.sceneIndex === selected.scene && r.shotIndex === selected.shot) ?? matrixRows[0];
  const activeShot = content.scenes[activeRow.sceneIndex]?.shots[activeRow.shotIndex];
  const activeShotRev = board?.active?.shotRevisions[activeRow.shotId];
  const activeMedia = activeRow.media;
  const activeKeyframeRequired = activeRow.keyframeRequirement === 'REQUIRED';
  const isVideoBlockedByKeyframe = !activeMedia.keyframeApproved;

  const activeImageRateCard = pickRateCardForMode(rateCards, 'IMAGE', 'GEMINI', executionMode);
  const activeVideoRateCard = pickRateCardForMode(rateCards, 'VIDEO', selectedVideoProvider, executionMode);
  const imageEstimateMicros = estimateRateCardCostMicros(activeImageRateCard, 1);

  const videoProviderOptions = computeVideoProviderOptions({
    rateCards,
    executionMode,
    durationSeconds: activeRow.spec.durationSeconds,
    keyframeApproved: activeMedia.keyframeApproved,
    storyApproved: isStoryApproved,
  });

  const prevShot = adjacentShotSelection(flatShotRefs, activeRow.shotId, 'prev');
  const nextShot = adjacentShotSelection(flatShotRefs, activeRow.shotId, 'next');

  const readyCount = matrixRows.filter(r => matchesProductionFilter(r.media, 'READY')).length;
  const needsWorkCount = matrixRows.filter(r => matchesProductionFilter(r.media, 'NEEDS_WORK')).length;
  const failedCount = matrixRows.filter(r => matchesProductionFilter(r.media, 'FAILED')).length;
  const filteredRows = matrixRows.filter(r => matchesProductionFilter(r.media, filter));
  const totalDuration = matrixRows.reduce((sum, r) => sum + r.spec.durationSeconds, 0);

  const activeAllShots = content.scenes.flatMap(s => s.shots);
  const previousShot = activeRow.flatIndex > 0 ? (activeAllShots[activeRow.flatIndex - 1] ?? null) : null;
  const activeContinuityRows = activeShot
    ? computeContinuityDiff(
        previousShot,
        activeShot,
        content.storyBible,
        activeEvidence?.waivers ?? [],
        activeRow.flatIndex,
        false,
        activeEvidence?.validation?.findings ?? [],
      )
    : [];

  return (
    <section
      id="production"
      tabIndex={-1}
      aria-label="Production"
      data-production-stage
      className="space-y-4 scroll-mt-40"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">Production</h1>
          <p className="text-xs text-zinc-400 font-mono">
            {readyCount}/{matrixRows.length} shots approved for assembly · {totalDuration}s · 9:16
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={onGoToStory} className="text-xs h-8 border-zinc-700">
            ← Story &amp; Bible
          </Button>
        </div>
      </div>

      {dirty && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-700/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200"
        >
          <span>
            Unsaved edits are preserved in Story &amp; Bible. Production actions target the approved StoryRevision (#{board?.active?.revisionNo}).
          </span>
          <button type="button" onClick={onGoToStory} className="font-medium text-amber-300 underline">
            Return to Story draft
          </button>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter shots by production readiness">
        {(
          [
            { id: 'ALL', label: `All (${matrixRows.length})` },
            { id: 'NEEDS_WORK', label: `Needs work (${needsWorkCount})` },
            { id: 'READY', label: `Ready (${readyCount})` },
            { id: 'FAILED', label: `Failed (${failedCount})` },
          ] as const
        ).map(item => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
              filter === item.id
                ? 'border-amber-500/80 bg-amber-500/15 text-amber-200 font-medium'
                : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Split Workstation: Matrix (Left) + Inspector (Right) */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,1fr)] items-start">
        {/* Shot Readiness Matrix */}
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 overflow-hidden" data-testid="production-matrix">
          <div className="hidden md:grid grid-cols-[minmax(120px,1fr)_minmax(96px,0.8fr)_minmax(140px,1fr)_minmax(180px,1.2fr)] gap-2 border-b border-zinc-800 bg-zinc-950/70 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Shot</span>
            <span>Continuity</span>
            <span>Keyframe</span>
            <span>Video</span>
          </div>

          {filteredRows.length === 0 ? (
            <p className="p-4 text-sm text-zinc-400">No shots match the selected filter.</p>
          ) : (
            <div className="divide-y divide-zinc-800/80">
              {filteredRows.map(row => {
                const isSelected = row.shotId === activeRow.shotId;
                const displayVideoProvider = row.media.latestVideoProvider ?? selectedVideoProvider;
                const videoRateCard = pickRateCardForMode(rateCards, 'VIDEO', displayVideoProvider, executionMode);
                const videoEstMicros = estimateRateCardCostMicros(videoRateCard, row.spec.durationSeconds);
                const formattedVideoCost = formatProviderEstimate(displayVideoProvider, videoEstMicros);

                return (
                  <div
                    key={row.shotId}
                    data-testid={`matrix-row-${row.shotId}`}
                    className={`grid grid-cols-1 md:grid-cols-[minmax(120px,1fr)_minmax(96px,0.8fr)_minmax(140px,1fr)_minmax(180px,1.2fr)] gap-2 px-3 py-2.5 items-center transition-colors ${
                      isSelected ? 'bg-zinc-800/60' : 'hover:bg-zinc-900/60'
                    }`}
                  >
                    {/* Shot Identity Cell (accessible name `Shot N`) */}
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        onSelectShot(row.shotId);
                        focusMobileInspector();
                      }}
                      className={`text-left rounded px-2 py-1.5 border transition-colors ${
                        isSelected
                          ? 'border-amber-500/70 bg-zinc-950/90 text-amber-200'
                          : 'border-zinc-800 bg-zinc-950/50 text-zinc-200 hover:border-zinc-700'
                      }`}
                    >
                      <div className="text-sm font-medium">Shot {row.flatIndex + 1}</div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        {row.spec.durationSeconds}s · {row.spec.shotType}
                      </div>
                    </button>

                    {/* Continuity Cell */}
                    <div className="space-y-1 text-xs">
                      <span className="mr-2 text-xs text-zinc-400 md:hidden">Continuity</span>
                      {row.continuityMismatchCount > 0 ? (
                        <span className="inline-flex items-center rounded border border-rose-700/60 bg-rose-950/50 px-1.5 py-0.5 text-[10px] font-mono text-rose-300">
                          {row.continuityMismatchCount} mismatch
                        </span>
                      ) : row.continuityWaivedCount > 0 ? (
                        <span className="inline-flex items-center rounded border border-amber-700/60 bg-amber-950/50 px-1.5 py-0.5 text-[10px] font-mono text-amber-300">
                          {row.continuityWaivedCount} waived
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-800/60 bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                          <CheckCircleIcon className="size-3" />
                          Aligned
                        </span>
                      )}
                    </div>

                    {/* Keyframe Cell */}
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs text-zinc-400 md:hidden">Keyframe</span>
                      {row.media.keyframeMediaUrl ? (
                        <img
                          src={row.media.keyframeMediaUrl}
                          alt={`Keyframe thumbnail ${row.flatIndex + 1}`}
                          className="size-9 rounded border border-zinc-700 object-cover shrink-0 bg-zinc-950"
                        />
                      ) : (
                        <span className="size-9 rounded border border-zinc-800 bg-zinc-950 flex items-center justify-center text-zinc-600 shrink-0">
                          <ImageIcon className="size-4" />
                        </span>
                      )}
                      <div className="space-y-1 min-w-0">
                        <KeyframePolicyBadge requirement={row.keyframeRequirement} />
                        <div className="flex flex-wrap gap-1">
                          {row.media.latestKeyframeAttemptState && (
                            <AttemptStateBadge state={row.media.latestKeyframeAttemptState} />
                          )}
                          {row.media.keyframeApproved ? (
                            <AssetReviewBadge attemptState="SUCCEEDED" decision="APPROVED" />
                          ) : row.media.keyframePending ? (
                            <AssetReviewBadge attemptState="SUCCEEDED" decision="PENDING_REVIEW" />
                          ) : !row.media.latestKeyframeAttemptState ? (
                            <span className="text-[10px] font-mono text-zinc-500">NONE</span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Video Cell */}
                    <div className="space-y-1 min-w-0">
                      <span className="text-xs text-zinc-400 md:hidden">Video</span>
                      {!row.media.keyframeApproved ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1 text-[11px] text-amber-300/90">
                            <LockIcon className="size-3 shrink-0" />
                            <span>Requires approved keyframe</span>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              onGoToKeyframe(row.shotId);
                              focusMobileInspector();
                            }}
                            className="h-11 px-3 text-xs border-amber-700/60 text-amber-300 hover:bg-amber-950/40 md:h-6 md:px-2 md:text-[11px]"
                          >
                            Go to Keyframe
                          </Button>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            {row.media.latestVideoAttemptState && (
                              <AttemptStateBadge state={row.media.latestVideoAttemptState} />
                            )}
                            {row.media.videoApproved ? (
                              <AssetReviewBadge attemptState="SUCCEEDED" decision="APPROVED" />
                            ) : row.media.videoPending ? (
                              <AssetReviewBadge attemptState="SUCCEEDED" decision="PENDING_REVIEW" />
                            ) : !row.media.latestVideoAttemptState ? (
                              <span className="text-[10px] font-mono text-zinc-400">READY TO DISPATCH</span>
                            ) : null}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
                            <span className="truncate">{displayVideoProvider}</span>
                            <span
                              className={
                                displayVideoProvider === 'LOCAL_PAN_ZOOM'
                                  ? 'text-emerald-300 font-semibold'
                                  : 'text-zinc-300'
                              }
                            >
                              {formattedVideoCost}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Side-by-Side Inspector */}
        <div
          ref={inspectorRef}
          tabIndex={-1}
          role="region"
          aria-label="Shot inspector"
          data-testid="production-inspector"
          className="min-w-0 scroll-mt-56 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3 space-y-4 sm:p-4"
        >
          {/* Inspector Header + Prev/Next Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                Shot {activeRow.flatIndex + 1} of {matrixRows.length}
              </h2>
              <p className="text-xs font-mono text-zinc-400">
                {activeRow.spec.durationSeconds}s · {activeRow.spec.shotType} · {activeRow.media.attemptsCount} attempt(s)
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                disabled={!prevShot}
                onClick={() => prevShot && onSelectShot(prevShot.shotId)}
                className="h-7 px-2 text-xs border-zinc-700"
              >
                Previous shot
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!nextShot}
                onClick={() => nextShot && onSelectShot(nextShot.shotId)}
                className="h-7 px-2 text-xs border-zinc-700"
              >
                Next shot
              </Button>
            </div>
          </div>

          {/* Lens Switcher (synced to D2 selection.lens) */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Inspector lens">
            {(
              [
                { id: 'continuity', label: 'Continuity' },
                { id: 'keyframe', label: 'Keyframe' },
                { id: 'video', label: 'Video' },
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={selectedLens === tab.id}
                onClick={() => setSelectedLens(tab.id)}
                className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                  selectedLens === tab.id
                    ? 'border-amber-500/80 bg-amber-500/15 text-amber-200 font-medium'
                    : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Shot Summary + Continuity Lens Detail */}
          <div
            data-active-lens={selectedLens === 'continuity' ? 'true' : undefined}
            className={`rounded border p-2.5 space-y-1.5 text-xs ${
              selectedLens === 'continuity'
                ? 'border-amber-600/60 bg-zinc-950/80'
                : 'border-zinc-800/80 bg-zinc-950/50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-zinc-300">Shot Intent &amp; Continuity</span>
              <span className="font-mono text-[11px] text-zinc-400">
                {activeContinuityRows.filter(r => r.status === 'MISMATCH').length} mismatch
              </span>
            </div>
            <p className="text-zinc-300 line-clamp-3">{activeRow.spec.prompt}</p>
            {selectedLens === 'continuity' && activeContinuityRows.length > 0 && (
              <ul className="pt-1 border-t border-zinc-800/80 space-y-1 text-[11px]">
                {activeContinuityRows.map(row => (
                  <li key={row.key} className="flex items-center justify-between gap-2 text-zinc-400">
                    <span>{row.label}</span>
                    <span
                      className={`font-mono ${
                        row.status === 'MISMATCH'
                          ? 'text-rose-300'
                          : row.status === 'WAIVED' || row.status === 'INTENDED_TRANSITION'
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                      }`}
                    >
                      {row.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Media Generation & Review Sub-region (preserves existing accessible landmark & controls) */}
          <section
            aria-label="Media Generation & Review"
            className="space-y-3 rounded border border-zinc-800 bg-zinc-900/50 p-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Media Generation &amp; Review
              </h3>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-zinc-500 font-mono">MODE:</span>
                <button
                  type="button"
                  onClick={() => setExecutionMode(m => (m === 'REPLAY' ? 'LIVE' : 'REPLAY'))}
                  className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border transition-colors ${
                    executionMode === 'REPLAY'
                      ? 'bg-amber-950/60 text-amber-400 border-amber-800/60 hover:bg-amber-900/40'
                      : 'bg-emerald-950/60 text-emerald-400 border-emerald-800/60 hover:bg-emerald-900/40'
                  }`}
                  title="Toggle between REPLAY (safe test fixtures) and LIVE (real provider API charges)"
                >
                  {executionMode}
                </button>
              </div>
            </div>

            {/* Keyframe Section */}
            <div
              data-testid="inspector-keyframe-card"
              data-active-lens={selectedLens === 'keyframe' ? 'true' : undefined}
              className={`space-y-2 rounded border p-2.5 ${
                selectedLens === 'keyframe'
                  ? 'border-amber-500/70 bg-zinc-950/80'
                  : 'border-zinc-800/80 bg-zinc-950/60'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-300">1. Reference Keyframe</span>
                <div className="flex items-center gap-1">
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded ${
                      activeKeyframeRequired
                        ? 'bg-amber-950 text-amber-300 border border-amber-800/50'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {activeShotRev?.policy.effectiveRequirement ?? 'REQUIRED'}
                  </span>
                  {activeMedia.keyframeApproved ? (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono bg-emerald-950 text-emerald-300 rounded border border-emerald-800/60">
                      APPROVED
                    </span>
                  ) : activeMedia.keyframePending ? (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono bg-amber-950 text-amber-300 rounded border border-amber-800/60">
                      PENDING REVIEW
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono bg-zinc-800 text-zinc-400 rounded">
                      NONE
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Keyframe: {activeShotRev?.policy.effectiveRequirement ?? 'Classified on save'}</span>
                <span className="font-mono">
                  Est: {imageEstimateMicros !== null ? `$${formatMicros(imageEstimateMicros)}` : '—'}
                </span>
              </div>

              {activeMedia.keyframeMediaUrl && (
                <div className="overflow-hidden rounded border border-zinc-800 bg-zinc-950">
                  <img
                    src={activeMedia.keyframeMediaUrl}
                    alt={`Selected keyframe for Shot ${activeRow.flatIndex + 1}`}
                    className="max-h-36 w-full object-contain"
                  />
                </div>
              )}

              {!activeImageRateCard && (
                <p className="text-[11px] text-rose-400/90 bg-rose-950/30 border border-rose-900/50 rounded p-1.5">
                  No active rate card for GEMINI (IMAGE). Generation disabled.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  type="button"
                  disabled={
                    disabled ||
                    !activeShot?.id ||
                    !activeShotRev ||
                    !isStoryApproved ||
                    !activeImageRateCard ||
                    previewLoadingKind === 'IMAGE'
                  }
                  onClick={() => void onFetchPreview('IMAGE')}
                  className="h-11 text-xs border-zinc-700 sm:h-8"
                >
                  {previewLoadingKind === 'IMAGE' ? 'Previewing…' : 'Preview Keyframe'}
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  disabled={
                    disabled ||
                    !activeShot?.id ||
                    !activeShotRev ||
                    !activeImageRateCard ||
                    Boolean(generatingKind) ||
                    Boolean(
                      pendingAttempt &&
                        (pendingAttempt.shotId !== activeShot.id || pendingAttempt.kind !== 'IMAGE'),
                    )
                  }
                  onClick={() => void onGenerate('IMAGE')}
                  className="h-11 flex-1 text-xs border-zinc-700 hover:border-zinc-500 sm:h-8"
                >
                  {generatingKind === 'IMAGE' ? `Generating (${generatingProgress})…` : 'Generate Keyframe'}
                </Button>
                {activeShot?.id && activeShotRev && (
                  <Button
                    variant="outline"
                    type="button"
                    onClick={onOpenKeyframeModal}
                    className="h-11 text-xs border-amber-600/50 text-amber-300 hover:bg-amber-950/40 sm:h-8"
                  >
                    Review KF
                  </Button>
                )}
              </div>

              {imagePreview && (
                <div
                  className="mt-2 rounded border border-zinc-800 bg-zinc-900/60 p-2 text-[11px] space-y-1"
                  data-testid="image-preview-panel"
                >
                  <p className="font-mono text-zinc-400">
                    Preview: {imagePreview.previewHash.slice(0, 12)}… · {imagePreview.template.modelId} ·{' '}
                    {imagePreview.template.prompt.length} chars
                  </p>
                  {imagePreview.template.fixtureId && (
                    <p className="font-mono text-amber-300">
                      Fixture: {imagePreview.template.fixturePackVersion}/{imagePreview.template.fixtureId}
                    </p>
                  )}
                  <pre className="whitespace-pre-wrap text-zinc-200 font-sans text-[11px] max-h-28 overflow-y-auto">
                    {imagePreview.template.prompt}
                  </pre>
                  {imagePreview.template.negativePrompt && (
                    <p className="text-zinc-400">Negative: {imagePreview.template.negativePrompt}</p>
                  )}
                  <p className="text-zinc-400">
                    Input references: {imagePreview.template.inputAssets.length} (
                    {imagePreview.template.inputAssets.map(a => a.role).join(', ') || 'none'})
                  </p>
                </div>
              )}
            </div>

            {/* Video Section */}
            <div
              data-testid="inspector-video-card"
              data-active-lens={selectedLens === 'video' ? 'true' : undefined}
              className={`space-y-2 rounded border p-2.5 ${
                selectedLens === 'video'
                  ? 'border-amber-500/70 bg-zinc-950/80'
                  : 'border-zinc-800/80 bg-zinc-950/60'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-300 inline-flex items-center gap-1.5">
                  <FilmIcon className="size-3.5 text-zinc-400" />
                  <span>2. Video Clip</span>
                </span>
                <div className="flex items-center gap-1">
                  {activeMedia.videoApproved ? (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono bg-emerald-950 text-emerald-300 rounded border border-emerald-800/60">
                      APPROVED
                    </span>
                  ) : activeMedia.videoPending ? (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono bg-amber-950 text-amber-300 rounded border border-amber-800/60">
                      PENDING REVIEW
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono bg-zinc-800 text-zinc-400 rounded">
                      NONE
                    </span>
                  )}
                </div>
              </div>

              {/* D5 Provider Cost Comparison Strip */}
              <div className="space-y-1 rounded border border-zinc-800/70 bg-zinc-900/50 p-2 text-[11px]" data-testid="provider-cost-comparison">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Estimated shot cost ({activeRow.spec.durationSeconds}s)
                </p>
                <div className="space-y-1">
                  {videoProviderOptions.map(opt => (
                    <div
                      key={opt.provider}
                      className={`flex items-center justify-between gap-2 rounded px-1.5 py-0.5 ${
                        selectedVideoProvider === opt.provider ? 'bg-zinc-800/80 text-zinc-100' : 'text-zinc-400'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                        <span className="font-mono text-[10px]">{opt.provider}</span>
                        {opt.isCheapest && (
                          <span className="rounded border border-emerald-700/70 bg-emerald-950/70 px-1 py-0 text-[9px] font-mono text-emerald-300">
                            Cheapest
                          </span>
                        )}
                      </span>
                      <span
                        className={`font-mono ${
                          opt.provider === 'LOCAL_PAN_ZOOM' ? 'text-emerald-300 font-semibold' : ''
                        }`}
                      >
                        {opt.formattedCost}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <label className="block text-xs text-zinc-400">
                Provider / Model
                <select
                  className={`${selectClass} mt-1`}
                  value={selectedVideoProvider}
                  onChange={e => setSelectedVideoProvider(e.target.value as VideoProviderId)}
                >
                  <option value="RUNWAY">Runway Gen-4 Turbo (I2V)</option>
                  <option value="FAL_KLING">fal.ai Kling v3 Pro (I2V)</option>
                  <option value="LOCAL_PAN_ZOOM">Local Pan/Zoom (Cost-saving static)</option>
                </select>
              </label>

              {!isStoryApproved ? (
                <p className="text-[11px] text-amber-400/90 bg-amber-950/30 border border-amber-900/50 rounded p-1.5">
                  Story revision must be APPROVED before video dispatch.
                </p>
              ) : isVideoBlockedByKeyframe ? (
                <p className="text-[11px] text-amber-400/90 bg-amber-950/30 border border-amber-900/50 rounded p-1.5">
                  An approved keyframe is required before video generation (all available video options are image-driven).
                </p>
              ) : !activeVideoRateCard ? (
                <p className="text-[11px] text-rose-400/90 bg-rose-950/30 border border-rose-900/50 rounded p-1.5">
                  {executionMode === 'LIVE' && selectedVideoProvider !== 'LOCAL_PAN_ZOOM'
                    ? 'LIVE mode supports verified LOCAL_PAN_ZOOM video synthesis only; select "Local Pan/Zoom" or switch to REPLAY.'
                    : `No active rate card for ${selectedVideoProvider}. Generation disabled.`}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  type="button"
                  disabled={
                    disabled ||
                    !activeShot?.id ||
                    !activeShotRev ||
                    !isStoryApproved ||
                    isVideoBlockedByKeyframe ||
                    !activeVideoRateCard ||
                    previewLoadingKind === 'VIDEO'
                  }
                  onClick={() => void onFetchPreview('VIDEO')}
                  className="h-11 text-xs border-zinc-700 sm:h-8"
                >
                  {previewLoadingKind === 'VIDEO' ? 'Previewing…' : 'Preview Video'}
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  disabled={
                    disabled ||
                    !activeShot?.id ||
                    !activeShotRev ||
                    !isStoryApproved ||
                    isVideoBlockedByKeyframe ||
                    !activeVideoRateCard ||
                    Boolean(generatingKind) ||
                    Boolean(
                      pendingAttempt &&
                        (pendingAttempt.shotId !== activeShot.id || pendingAttempt.kind !== 'VIDEO'),
                    )
                  }
                  onClick={() => void onGenerate('VIDEO')}
                  className="h-11 flex-1 text-xs border-zinc-700 hover:border-zinc-500 disabled:opacity-50 sm:h-8"
                >
                  {generatingKind === 'VIDEO' ? `Generating (${generatingProgress})…` : 'Generate Video'}
                </Button>
                {activeShot?.id && activeShotRev && (
                  <Button
                    variant="outline"
                    type="button"
                    onClick={onOpenVideoModal}
                    className="h-11 text-xs border-amber-600/50 text-amber-300 hover:bg-amber-950/40 sm:h-8"
                  >
                    Review Video
                  </Button>
                )}
              </div>

              {videoPreview && (
                <div
                  className="mt-2 rounded border border-zinc-800 bg-zinc-900/60 p-2 text-[11px] space-y-1"
                  data-testid="video-preview-panel"
                >
                  <p className="font-mono text-zinc-400">
                    Preview: {videoPreview.previewHash.slice(0, 12)}… · {videoPreview.template.modelId} ·{' '}
                    {videoPreview.template.durationSeconds}s · {videoPreview.template.prompt.length} chars
                  </p>
                  {videoPreview.template.fixtureId && (
                    <p className="font-mono text-amber-300">
                      Fixture: {videoPreview.template.fixturePackVersion}/{videoPreview.template.fixtureId}
                    </p>
                  )}
                  <pre className="whitespace-pre-wrap text-zinc-200 font-sans text-[11px] max-h-28 overflow-y-auto">
                    {videoPreview.template.prompt}
                  </pre>
                  <p className="text-zinc-400">
                    Inputs: {videoPreview.template.inputAssets.map(a => `${a.role}:${a.assetId.slice(0, 8)}`).join(', ')}
                  </p>
                </div>
              )}
              {previewError && (
                <p role="alert" className="text-[11px] text-rose-300">
                  {previewError}
                </p>
              )}
            </div>

            {/* Preserved Pending / Uncertain Attempt Recovery Widget */}
            {pendingAttempt && pendingAttempt.shotId === activeShot?.id && (
              <div
                className="p-2.5 rounded bg-amber-950/50 border border-amber-700/80 text-xs space-y-1.5"
                data-testid="pending-attempt-banner"
              >
                <div className="flex justify-between items-start">
                  <span className="font-semibold text-amber-300">
                    Uncertain Attempt ({pendingAttempt.kind} · {pendingAttempt.provider})
                  </span>
                  <span className="text-[10px] font-mono text-amber-400/80 bg-amber-900/60 px-1 py-0.5 rounded border border-amber-700/60">
                    RETRY KEY PRESERVED
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300">
                  A prior attempt dispatch may have committed. Retry to preserve the exact request identity without duplicate billing.
                </p>
                <p className="text-[10px] text-zinc-400 font-mono break-all">Key: {pendingAttempt.key}</p>
                <div className="flex gap-2 pt-1">
                  <Button
                    variant="outline"
                    type="button"
                    disabled={Boolean(generatingKind)}
                    onClick={() => void onGenerate(pendingAttempt.kind, pendingAttempt)}
                    className="flex-1 text-xs h-7 border-amber-600 text-amber-300 hover:bg-amber-900/50"
                  >
                    Retry same attempt
                  </Button>
                  <Button
                    variant="outline"
                    type="button"
                    disabled={Boolean(generatingKind)}
                    onClick={() => onDiscardPendingAttempt(pendingAttempt.kind, pendingAttempt.provider)}
                    className="text-xs h-7 border-zinc-700 text-zinc-400 hover:text-zinc-200"
                  >
                    Discard
                  </Button>
                </div>
              </div>
            )}

            {/* Cross-Shot Pending Attempt Notice */}
            {pendingAttempt && pendingAttempt.shotId !== activeShot?.id && (
              <div
                className="p-2.5 rounded bg-amber-950/40 border border-amber-800 text-xs space-y-1"
                data-testid="cross-shot-pending-banner"
              >
                <div className="flex justify-between items-start">
                  <span className="font-semibold text-amber-300">Unresolved Attempt on Another Shot</span>
                  <span className="text-[10px] font-mono text-amber-400/80 bg-amber-900/60 px-1 py-0.5 rounded border border-amber-700/60">
                    LOCKED
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300">
                  An attempt on another shot ({pendingAttempt.kind} · {pendingAttempt.provider}) is pending resolution. Please resolve or discard it before
                  dispatching new attempts.
                </p>
              </div>
            )}

            {generatingKind && (
              <div className="flex items-center gap-2 p-2 bg-amber-950/20 border border-amber-800/40 rounded text-xs text-amber-300">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                <span>
                  Generating {generatingKind} via {executionMode} mode: {generatingProgress}…
                </span>
              </div>
            )}

            {generationError && (
              <div className="p-2 bg-rose-950/30 border border-rose-800/50 rounded text-xs text-rose-300">
                <div className="flex justify-between items-start">
                  <span>{generationError}</span>
                  <button
                    type="button"
                    onClick={() => setGenerationError(null)}
                    aria-label="Dismiss generation error"
                    className="ml-2 flex size-11 shrink-0 items-center justify-center rounded text-zinc-300 hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-amber-400"
                  >
                    <XIcon />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
