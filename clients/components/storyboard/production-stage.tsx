'use client';
import { useMemo, useRef, useState } from 'react';
import type { ReferenceAssetDto, Storyboard, StoryContent } from '@nolen/contracts';
import { buildStoryShotUsage, computeContinuityDiff } from '../../lib/gate1';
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
import { NlePreview } from './nle-preview';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import { ShotInspector, type ShotInspectorControls } from './shot-inspector';

export interface ProductionStageProps extends ShotInspectorControls {
  board: Storyboard | null;
  content: StoryContent | null;
  dirty: boolean;
  selected: { scene: number; shot: number };
  onGoToKeyframe: (shotId: string) => void;
  onGoToStory: () => void;
  shotMediaMap: Record<string, ShotMediaSummary>;
  referenceAssets: ReferenceAssetDto[];
  reviewOpen: boolean;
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
  referenceAssets,
  reviewOpen,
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
  const { t , copy } = useWorkspaceLocale();
  const [view, setView] = useState<'NLE' | 'OVERVIEW'>('NLE');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const scenesTrigger = useRef<HTMLButtonElement>(null);
  const inspectorTrigger = useRef<HTMLButtonElement>(null);
  const inspectorVisible = inspectorOpen || Boolean(pendingAttempt || generatingKind || generationError);

  /** Closing the nonmodal scene drawer restores the invoking control. */
  function closeScenes() { setDrawerOpen(false); scenesTrigger.current?.focus(); }
  const [filter, setFilter] = useState<ProductionMatrixFilter>('ALL');
  const inspectorRef = useRef<HTMLDivElement>(null);

  /** On stacked layouts, bring the selected shot's review controls into reach. */
  function focusMobileInspector() {
    if (window.matchMedia('(min-width: 1100px)').matches) return;
    setInspectorOpen(true);
    requestAnimationFrame(() => {
      inspectorRef.current?.scrollIntoView({ block: 'nearest' });
      inspectorRef.current?.focus({ preventScroll: true });
    });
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
        aria-label={copy("Production")}
        data-production-stage
        className="space-y-4 scroll-mt-40"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-studio-800 pb-3">
          <h1 className="text-2xl font-bold">{copy("Production")}</h1>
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
                {copy("Approve the story (Gate 1) before generating keyframes or videos.")}</p>
              <p className="text-xs text-amber-300/90">
                {copy("Current StoryRevision state: ")}{currentState ?? 'NO PLAN'}{copy(". Production matrix and media dispatch unlock once Gate 1 is APPROVED.")}</p>
            </div>
          </div>
          <Button type="button" variant="outline" onClick={onGoToStory} className="border-amber-600/60 text-amber-200 hover:bg-amber-950/50">
            {copy("Go to Story & Bible")}</Button>
        </div>
      </section>
    );
  }

  if (!content || matrixRows.length === 0) {
    return (
      <section
        id="production"
        tabIndex={-1}
        aria-label={copy("Production")}
        data-production-stage
        className="space-y-4 scroll-mt-40"
      >
        <h1 className="text-2xl font-bold">{copy("Production")}</h1>
        <p className="text-sm text-studio-400">{copy("No saved shots available for production yet.")}</p>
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
      aria-label={copy("Production")}
      data-production-stage
      className="space-y-4 scroll-mt-40"
    >
      <div className="production-toolbar">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-studio-800 pb-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">{copy("Production")}</h1>
          <p className="text-xs text-studio-400 font-mono">
            {readyCount}/{matrixRows.length} {copy(" shots approved for assembly · ")}{totalDuration}s · 9:16
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={onGoToStory} className="text-xs h-8 border-studio-700">
            {copy("← Story & Bible")}</Button>
        </div>
      </div>

      {dirty && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-700/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200"
        >
          <span>
            {copy("Unsaved edits are preserved in Story & Bible. Production actions target the approved StoryRevision (#")}{board?.active?.revisionNo}).
          </span>
          <button type="button" onClick={onGoToStory} className="font-medium text-amber-300 underline">
            {copy("Return to Story draft")}</button>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={copy("Filter shots by production readiness")}>
        {(
          [
            { id: 'ALL', label: copy(`All (${matrixRows.length})`) },
            { id: 'NEEDS_WORK', label: copy(`Needs work (${needsWorkCount})`) },
            { id: 'READY', label: copy(`Ready (${readyCount})`) },
            { id: 'FAILED', label: copy(`Failed (${failedCount})`) },
          ] as const
        ).map(item => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
              filter === item.id
                ? 'border-lavender/50 bg-lavender/10 text-studio-300 font-medium'
                : 'border-studio-800 bg-studio-900/60 text-studio-400 hover:border-studio-700 hover:text-studio-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label={copy("Production view")}>
        <Button type="button" variant="outline" aria-pressed={view === 'NLE'} onClick={() => setView('NLE')}>{t('studio')}</Button>
        <Button type="button" variant="outline" aria-pressed={view === 'OVERVIEW'} onClick={() => setView('OVERVIEW')}>{t('overview')}</Button>
        {view === 'NLE' && <Button type="button" variant="outline" ref={scenesTrigger} aria-controls="production-scenes" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(value => !value)}>{t('openScenes')}</Button>}
        <Button type="button" variant="outline" className="md:hidden" ref={inspectorTrigger} aria-controls="production-shot-inspector" aria-expanded={inspectorVisible}
          onClick={focusMobileInspector}>{copy("Show inspector")}</Button>
      </div>
      </div>
      <div className={view === 'NLE' ? 'nle-workspace' : 'grid items-start gap-5 min-[1100px]:grid-cols-[minmax(0,1fr)_22rem]'}>
        {view === 'NLE' ? <>
          <aside id="production-scenes" className={`nle-drawer ${drawerOpen ? 'nle-drawer-open' : ''}`} aria-label={t('scenes')}
            onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); closeScenes(); } }}>
            <h2 className="mb-3 text-sm font-semibold">{t('scenes')}</h2>
            {content.scenes.map((scene, index) => <section key={scene.clientRef} className="mb-4 space-y-2">
              <h3 className="text-xs font-medium text-studio-400">{scene.title}</h3>
              {filteredRows.filter(row => row.sceneIndex === index).map(row => <button type="button" key={row.shotId}
                aria-pressed={row.shotId === activeRow.shotId} onClick={() => { onSelectShot(row.shotId); closeScenes(); }}
                className={`w-full rounded border p-3 text-left ${row.shotId === activeRow.shotId ? 'border-lavender/50 bg-studio-800' : 'border-studio-800 bg-studio-900'}`}>
                <span className="flex justify-between text-sm"><span>S{String(row.flatIndex + 1).padStart(2, '0')}</span><span>{row.spec.durationSeconds}s</span></span>
                <span className="mt-1 block line-clamp-2 text-xs text-studio-400">{row.spec.prompt}</span>
                <span className="mt-2 block text-xs text-studio-300">{row.media.previewVideo?.review ?? row.media.latestVideoAttemptState ?? t('missing')}</span>
              </button>)}
            </section>)}
          </aside>
          <NlePreview key={board?.active?.id} rows={matrixRows} scenes={content.scenes} activeRow={activeRow}
            selectedLens={selectedLens} reviewOpen={reviewOpen} onSelectShot={onSelectShot} referenceAssets={referenceAssets}
            referenceIds={[...buildStoryShotUsage(content).references].filter(([, links]) => links.some(link =>
              link.scene === activeRow.sceneIndex && link.shot === activeRow.shotIndex)).map(([id]) => id)} />
        </> : <ProductionMatrix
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
        />}
        <ShotInspector
          mobileOpen={inspectorVisible}
          onClose={() => { setInspectorOpen(false); inspectorTrigger.current?.focus(); }}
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
