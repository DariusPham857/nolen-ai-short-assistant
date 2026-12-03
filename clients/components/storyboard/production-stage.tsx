'use client';
import { useMemo, useRef, useState } from 'react';
import type { Storyboard, StoryContent } from '@nolen/contracts';
import { computeContinuityDiff } from '../../lib/gate1';
import {
  adjacentShotSelection,
  EMPTY_SHOT_MEDIA_SUMMARY,
  estimateRateCardCostMicros,
  formatProviderEstimate,
  matchesProductionFilter,
  pickRateCardForMode,
  type FlatShotRef,
  type ProductionLens,
  type ProductionMatrixFilter,
  type ShotMediaSummary,
} from '../../lib/production-stage';
import { Button } from '../ui/button';
import { LockIcon } from '../workstation/icons';
import { ProductionMatrix, type MatrixRowData } from './production-matrix';
import { ShotInspector, type ShotInspectorControls } from './shot-inspector';

export interface ProductionStageProps extends ShotInspectorControls {
  board: Storyboard | null;
  content: StoryContent | null;
  dirty: boolean;
  selected: { scene: number; shot: number };
  onGoToKeyframe: (shotId: string) => void;
  onGoToStory: () => void;
  shotMediaMap: Record<string, ShotMediaSummary>;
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
    if (window.matchMedia('(min-width: 1100px)').matches) return;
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

      <div className="grid items-start gap-5 min-[1100px]:grid-cols-[minmax(0,1fr)_22rem]">
        <ProductionMatrix
          scenes={content.scenes}
          rows={filteredRows}
          activeRow={activeRow}
          lens={selectedLens}
          onSelect={(shotId, lens) => { onSelectShot(shotId, lens); focusMobileInspector(); }}
          onGoToKeyframe={shotId => { onGoToKeyframe(shotId); focusMobileInspector(); }}
          videoEstimate={row => {
            const provider = row.media.latestVideoProvider ?? selectedVideoProvider;
            const rate = pickRateCardForMode(rateCards, 'VIDEO', provider, executionMode);
            return {
              provider,
              amount: formatProviderEstimate(provider, estimateRateCardCostMicros(rate, row.spec.durationSeconds)),
              available: Boolean(rate),
            };
          }}
        />
        <ShotInspector
          inspectorRef={inspectorRef}
          activeRow={activeRow}
          activeShotRev={activeShotRev}
          activeContinuityRows={activeContinuityRows}
          prevShot={prevShot}
          nextShot={nextShot}
          shotCount={matrixRows.length}
          disabled={disabled}
          selectedLens={selectedLens}
          setSelectedLens={setSelectedLens}
          onSelectShot={onSelectShot}
          rateCards={rateCards}
          executionMode={executionMode}
          setExecutionMode={setExecutionMode}
          selectedVideoProvider={selectedVideoProvider}
          setSelectedVideoProvider={setSelectedVideoProvider}
          imagePreview={imagePreview}
          videoPreview={videoPreview}
          previewError={previewError}
          previewLoadingKind={previewLoadingKind}
          generatingKind={generatingKind}
          generatingProgress={generatingProgress}
          generationError={generationError}
          setGenerationError={setGenerationError}
          pendingAttempt={pendingAttempt}
          onFetchPreview={onFetchPreview}
          onGenerate={onGenerate}
          onDiscardPendingAttempt={onDiscardPendingAttempt}
          onOpenKeyframeModal={onOpenKeyframeModal}
          onOpenVideoModal={onOpenVideoModal}
        />
      </div>
    </section>
  );
}
