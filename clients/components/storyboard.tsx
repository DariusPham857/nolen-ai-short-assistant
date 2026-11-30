'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  saveStorySchema,
  type BibleGroup,
} from '@nolen/contracts';
import { Button } from './ui/button';
import { KeyframeReviewModal } from './keyframe-review';
import { VideoReviewModal } from './video-review';
import { BudgetProvider } from './workstation/budget-context';
import { FilmShell } from './workstation/film-shell';
import { ReasonDialog } from './workstation/reason-dialog';
import { WAIVER_MAX_REASON_LENGTH } from '../lib/reason-dialog';
import type { StageId } from '../lib/stage-lock';
import { StoryStage } from './storyboard/story-stage';
import {
  manualStory,
  useStoryboardState,
} from './storyboard/use-storyboard-state';

const inputClass = 'w-full rounded border border-zinc-700 bg-zinc-950 p-2 text-sm text-zinc-100';

type StoryDialogAction =
  | { kind: 'approve'; revisionNo: number }
  | { kind: 'waive'; findingFingerprint: string; message: string; path: string }
  | { kind: 'discard-story' }
  | { kind: 'discard-attempt'; attemptKind: 'IMAGE' | 'VIDEO'; provider: string }
  | { kind: 'reload-dirty' }
  | { kind: 'upgrade-bible-v2'; group: BibleGroup; defId: string }
  | null;

function StoryboardWorkspaceInner({ filmId }: { filmId: string }) {
  const state = useStoryboardState(filmId);
  const {
    film,
    board,
    content,
    setContent,
    token,
    budget,
    error,
    setError,
    busy,
    dirty,
    setDirty,
    pending,
    pendingAttempt,
    storageBlocked,
    historical,
    selected,
    setSelected,
    proposalMeta,
    keyframeModalOpen,
    setKeyframeModalOpen,
    videoModalOpen,
    setVideoModalOpen,
    generatingKind,
    generatingProgress,
    generationError,
    setGenerationError,
    executionMode,
    setExecutionMode,
    selectedVideoProvider,
    setSelectedVideoProvider,
    shotMediaMap,
    referenceAssets,
    refLabel,
    setRefLabel,
    refSourceNote,
    setRefSourceNote,
    refLicenseUrl,
    setRefLicenseUrl,
    refRightsConfirmed,
    setRefRightsConfirmed,
    setRefFile,
    refUploading,
    refError,
    bindSelections,
    setBindSelections,
    addShotPrompt,
    setAddShotPrompt,
    duplicateV1Angle,
    setDuplicateV1Angle,
    imagePreview,
    videoPreview,
    previewError,
    previewLoadingKind,
    slot,
    disabled,
    historicalValidation,
    shot,
    total,
    currentMedia,
    shotRev,
    isStoryApproved,
    isKeyframeRequired,
    isVideoBlockedByKeyframe,
    activeVideoRateCard,
    activeImageRateCard,
    lockCtx,
    load,
    edit,
    send,
    mutate,
    requestProposal,
    revalidate,
    confirmDiscard,
    discardPendingAttempt,
    reloadCurrentRevision,
    updateShot,
    fetchPreview,
    handleReferenceUpload,
    handleBindReference,
    handleGenerate,
    refreshShotMedia,
    refreshBudget,
  } = state;

  const [activeWorkstationStage, setActiveWorkstationStage] = useState<'story' | 'production'>('story');
  const [dialogAction, setDialogAction] = useState<StoryDialogAction>(null);

  const jumpToStage = useCallback((stage: StageId) => {
    if (stage === 'production') {
      setActiveWorkstationStage('production');
      window.history.replaceState(null, '', '#production');
      const el = document.getElementById('production');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el?.focus({ preventScroll: true });
      return;
    }
    if (stage === 'story') {
      setActiveWorkstationStage('story');
      window.history.replaceState(null, '', window.location.pathname);
      document.getElementById('story-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  useEffect(() => {
    if (!board || board.active?.state !== 'APPROVED') return;
    if (window.location.hash !== '#production') return;
    setActiveWorkstationStage('production');
    const el = document.getElementById('production');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el?.focus({ preventScroll: true });
  }, [board]);

  if (!board && !error) {
    return (
      <div role="status" className="h-64 animate-pulse bg-zinc-900 rounded">
        Loading storyboard…
      </div>
    );
  }

  const productionSlot = shot ? (
    <section
      id="production"
      tabIndex={-1}
      aria-label="Media Generation & Review"
      className="space-y-3 rounded border border-zinc-800 bg-zinc-900/50 p-3 scroll-mt-40"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Media Generation & Review</h3>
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
      <div className="space-y-2 rounded border border-zinc-800/80 bg-zinc-950/60 p-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-300">1. Reference Keyframe</span>
          <div className="flex items-center gap-1">
            <span
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded ${
                isKeyframeRequired ? 'bg-amber-950 text-amber-300 border border-amber-800/50' : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {shotRev?.policy.effectiveRequirement ?? 'REQUIRED'}
            </span>
            {currentMedia.keyframeApproved ? (
              <span className="px-1.5 py-0.5 text-[10px] font-mono bg-emerald-950 text-emerald-300 rounded border border-emerald-800/60">
                APPROVED
              </span>
            ) : currentMedia.keyframePending ? (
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
        <p className="text-xs text-zinc-400">Keyframe: {shotRev?.policy.effectiveRequirement ?? 'Classified on save'}</p>

        {!activeImageRateCard && (
          <p className="text-[11px] text-rose-400/90 bg-rose-950/30 border border-rose-900/50 rounded p-1.5">
            No active rate card for GEMINI (IMAGE). Generation disabled.
          </p>
        )}

        <div className="flex gap-2">
          <Button
            variant="outline"
            type="button"
            disabled={disabled || !shot.id || !shotRev || !isStoryApproved || !activeImageRateCard || previewLoadingKind === 'IMAGE'}
            onClick={() => void fetchPreview('IMAGE')}
            className="text-xs h-8 border-zinc-700"
          >
            {previewLoadingKind === 'IMAGE' ? 'Previewing…' : 'Preview Keyframe'}
          </Button>
          <Button
            variant="outline"
            type="button"
            disabled={
              disabled ||
              !shot.id ||
              !shotRev ||
              !activeImageRateCard ||
              Boolean(generatingKind) ||
              Boolean(pendingAttempt && (pendingAttempt.shotId !== shot.id || pendingAttempt.kind !== 'IMAGE'))
            }
            onClick={() => void handleGenerate('IMAGE')}
            className="flex-1 text-xs h-8 border-zinc-700 hover:border-zinc-500"
          >
            {generatingKind === 'IMAGE' ? `Generating (${generatingProgress})…` : 'Generate Keyframe'}
          </Button>
          {shot.id && shotRev && (
            <Button
              variant="outline"
              type="button"
              onClick={() => setKeyframeModalOpen(true)}
              className="text-xs h-8 border-amber-600/50 text-amber-300 hover:bg-amber-950/40"
            >
              Review KF
            </Button>
          )}
        </div>
        {imagePreview && (
          <div className="mt-2 rounded border border-zinc-800 bg-zinc-900/60 p-2 text-[11px] space-y-1" data-testid="image-preview-panel">
            <p className="font-mono text-zinc-400">
              Preview: {imagePreview.previewHash.slice(0, 12)}… · {imagePreview.template.modelId} · {imagePreview.template.prompt.length} chars
            </p>
            {imagePreview.template.fixtureId && (
              <p className="font-mono text-amber-300">
                Fixture: {imagePreview.template.fixturePackVersion}/{imagePreview.template.fixtureId}
              </p>
            )}
            <pre className="whitespace-pre-wrap text-zinc-200 font-sans text-[11px] max-h-28 overflow-y-auto">
              {imagePreview.template.prompt}
            </pre>
            {imagePreview.template.negativePrompt && <p className="text-zinc-400">Negative: {imagePreview.template.negativePrompt}</p>}
            <p className="text-zinc-400">
              Input references: {imagePreview.template.inputAssets.length} ({imagePreview.template.inputAssets.map(a => a.role).join(', ') || 'none'})
            </p>
          </div>
        )}
      </div>

      {/* Video Section */}
      <div className="space-y-2 rounded border border-zinc-800/80 bg-zinc-950/60 p-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-300">2. Video Clip</span>
          <div className="flex items-center gap-1">
            {currentMedia.videoApproved ? (
              <span className="px-1.5 py-0.5 text-[10px] font-mono bg-emerald-950 text-emerald-300 rounded border border-emerald-800/60">
                APPROVED
              </span>
            ) : currentMedia.videoPending ? (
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

        <label className="block text-xs text-zinc-400">
          Provider / Model
          <select
            className={`${inputClass} mt-1 h-8 text-xs`}
            value={selectedVideoProvider}
            onChange={e => setSelectedVideoProvider(e.target.value as 'RUNWAY' | 'FAL_KLING' | 'LOCAL_PAN_ZOOM')}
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

        <div className="flex gap-2">
          <Button
            variant="outline"
            type="button"
            disabled={
              disabled || !shot.id || !shotRev || !isStoryApproved || isVideoBlockedByKeyframe || !activeVideoRateCard || previewLoadingKind === 'VIDEO'
            }
            onClick={() => void fetchPreview('VIDEO')}
            className="text-xs h-8 border-zinc-700"
          >
            {previewLoadingKind === 'VIDEO' ? 'Previewing…' : 'Preview Video'}
          </Button>
          <Button
            variant="outline"
            type="button"
            disabled={
              disabled ||
              !shot.id ||
              !shotRev ||
              !isStoryApproved ||
              isVideoBlockedByKeyframe ||
              !activeVideoRateCard ||
              Boolean(generatingKind) ||
              Boolean(pendingAttempt && (pendingAttempt.shotId !== shot.id || pendingAttempt.kind !== 'VIDEO'))
            }
            onClick={() => void handleGenerate('VIDEO')}
            className="flex-1 text-xs h-8 border-zinc-700 hover:border-zinc-500 disabled:opacity-50"
          >
            {generatingKind === 'VIDEO' ? `Generating (${generatingProgress})…` : 'Generate Video'}
          </Button>
          {shot.id && shotRev && (
            <Button
              variant="outline"
              type="button"
              onClick={() => setVideoModalOpen(true)}
              className="text-xs h-8 border-amber-600/50 text-amber-300 hover:bg-amber-950/40"
            >
              Review Video
            </Button>
          )}
        </div>
        {videoPreview && (
          <div className="mt-2 rounded border border-zinc-800 bg-zinc-900/60 p-2 text-[11px] space-y-1" data-testid="video-preview-panel">
            <p className="font-mono text-zinc-400">
              Preview: {videoPreview.previewHash.slice(0, 12)}… · {videoPreview.template.modelId} · {videoPreview.template.durationSeconds}s ·{' '}
              {videoPreview.template.prompt.length} chars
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
      {pendingAttempt && pendingAttempt.shotId === shot.id && (
        <div className="p-2.5 rounded bg-amber-950/50 border border-amber-700/80 text-xs space-y-1.5" data-testid="pending-attempt-banner">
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
              onClick={() => void handleGenerate(pendingAttempt.kind, pendingAttempt)}
              className="flex-1 text-xs h-7 border-amber-600 text-amber-300 hover:bg-amber-900/50"
            >
              Retry same attempt
            </Button>
            <Button
              variant="outline"
              type="button"
              disabled={Boolean(generatingKind)}
              onClick={() =>
                setDialogAction({
                  kind: 'discard-attempt',
                  attemptKind: pendingAttempt.kind,
                  provider: pendingAttempt.provider,
                })
              }
              className="text-xs h-7 border-zinc-700 text-zinc-400 hover:text-zinc-200"
            >
              Discard
            </Button>
          </div>
        </div>
      )}

      {/* Cross-Shot Pending Attempt Notice */}
      {pendingAttempt && pendingAttempt.shotId !== shot.id && (
        <div className="p-2.5 rounded bg-amber-950/40 border border-amber-800 text-xs space-y-1" data-testid="cross-shot-pending-banner">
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
            <button type="button" onClick={() => setGenerationError(null)} className="text-zinc-500 hover:text-zinc-300 ml-2">
              ✕
            </button>
          </div>
        </div>
      )}
    </section>
  ) : null;

  return (
    <FilmShell
      filmId={filmId}
      title={film?.title}
      metaText={film ? `${film.durationTargetSeconds}s · ${film.aspectRatio}` : undefined}
      activeStage={activeWorkstationStage}
      executionMode={executionMode}
      lockCtx={lockCtx}
      onJumpToStage={jumpToStage}
    >
      <StoryStage
        board={board}
        content={content}
        budget={budget}
        error={error}
        setError={setError}
        busy={busy}
        dirty={dirty}
        pending={pending}
        storageBlocked={storageBlocked}
        historical={historical}
        disabled={disabled}
        historicalValidation={historicalValidation}
        selected={selected}
        setSelected={setSelected}
        proposalMeta={proposalMeta}
        shotMediaMap={shotMediaMap}
        referenceAssets={referenceAssets}
        refLabel={refLabel}
        setRefLabel={setRefLabel}
        refSourceNote={refSourceNote}
        setRefSourceNote={setRefSourceNote}
        refLicenseUrl={refLicenseUrl}
        setRefLicenseUrl={setRefLicenseUrl}
        refRightsConfirmed={refRightsConfirmed}
        setRefRightsConfirmed={setRefRightsConfirmed}
        setRefFile={setRefFile}
        refUploading={refUploading}
        refError={refError}
        bindSelections={bindSelections}
        setBindSelections={setBindSelections}
        addShotPrompt={addShotPrompt}
        setAddShotPrompt={setAddShotPrompt}
        duplicateV1Angle={duplicateV1Angle}
        setDuplicateV1Angle={setDuplicateV1Angle}
        total={total}
        onStartManualPlan={() => {
          const c = manualStory('Describe the story');
          setContent(c);
          setDirty(true);
          sessionStorage.setItem(`${slot}-draft`, JSON.stringify({ ...token, content: c }));
        }}
        onRequestProposal={requestProposal}
        onSaveRevision={() => {
          try {
            mutate('revisions', saveStorySchema.parse({ ...token, content }));
          } catch {
            setError('Check required fields and story limits before saving.');
          }
        }}
        onValidateStory={revalidate}
        onMarkPlanned={() => mutate('mark-planned', token)}
        onSubmitReview={() => mutate('submit-review', token)}
        onApproveStory={() => {
          if (board?.active) {
            setDialogAction({ kind: 'approve', revisionNo: board.active.revisionNo });
          }
        }}
        onReloadRevision={() => {
          if (!dirty) {
            reloadCurrentRevision();
            return;
          }
          setDialogAction({ kind: 'reload-dirty' });
        }}
        onRetryPending={() => {
          if (pending) void send(pending);
        }}
        onDiscardStory={() => setDialogAction({ kind: 'discard-story' })}
        onWaiveFinding={f =>
          setDialogAction({ kind: 'waive', findingFingerprint: f.fingerprint, message: f.message, path: f.path })
        }
        onLoadRevision={revisionId => load(revisionId)}
        onEdit={edit}
        onUpdateShot={updateShot}
        onReferenceUpload={handleReferenceUpload}
        onBindReference={(group, defId) => {
          if (handleBindReference(group, defId) === 'NEEDS_V1_UPGRADE_CONFIRM') {
            setDialogAction({ kind: 'upgrade-bible-v2', group, defId });
          }
        }}
        productionSlot={productionSlot}
      />

      <ReasonDialog
        open={dialogAction !== null}
        title={
          dialogAction?.kind === 'approve'
            ? `Approve story revision ${dialogAction.revisionNo}`
            : dialogAction?.kind === 'waive'
              ? 'Waive continuity finding'
              : dialogAction?.kind === 'discard-story'
                ? 'Discard local storyboard state'
                : dialogAction?.kind === 'discard-attempt'
                  ? 'Discard pending attempt'
                  : dialogAction?.kind === 'reload-dirty'
                    ? 'Discard unsaved edits'
                    : 'Upgrade Story Bible to v2'
        }
        description={
          dialogAction?.kind === 'approve'
            ? `Approve revision ${dialogAction.revisionNo}? This approves story intent (Gate 1); video and keyframe generation still require their own gates.`
            : dialogAction?.kind === 'waive'
              ? `${dialogAction.message} (${dialogAction.path})`
              : dialogAction?.kind === 'discard-story'
                ? 'Discard local work and pending request? An uncertain request may already have saved a revision on the server. Reload server state to reconcile.'
                : dialogAction?.kind === 'discard-attempt'
                  ? `Discard pending attempt record (${dialogAction.attemptKind} · ${dialogAction.provider})? An uncertain request may already have committed on the ledger.`
                  : dialogAction?.kind === 'reload-dirty'
                    ? 'Discard unsaved edits and reload the current server revision?'
                    : 'Binding a reference asset upgrades the Story Bible to v2, creates a new DRAFT StoryRevision when saved, and requires re-approval (existing selection badges will reset).'
        }
        confirmLabel={
          dialogAction?.kind === 'approve'
            ? 'Confirm approval'
            : dialogAction?.kind === 'waive'
              ? 'Confirm waiver'
              : dialogAction?.kind === 'reload-dirty'
                ? 'Discard & reload'
                : dialogAction?.kind === 'upgrade-bible-v2'
                  ? 'Upgrade & bind'
                  : 'Confirm discard'
        }
        tone={
          dialogAction?.kind === 'approve'
            ? 'primary'
            : dialogAction?.kind === 'discard-story' || dialogAction?.kind === 'discard-attempt'
              ? 'danger'
              : 'warning'
        }
        requireReason={dialogAction?.kind === 'waive'}
        maxReasonLength={dialogAction?.kind === 'waive' ? WAIVER_MAX_REASON_LENGTH : undefined}
        reasonLabel="Producer waiver reason"
        reasonPlaceholder="Reason for accepting this wardrobe/held-prop mismatch..."
        onCancel={() => setDialogAction(null)}
        onConfirm={reason => {
          if (!dialogAction) return;
          switch (dialogAction.kind) {
            case 'approve':
              mutate('approve', token);
              break;
            case 'waive':
              mutate('waivers', { ...token, findingFingerprint: dialogAction.findingFingerprint, reason });
              break;
            case 'discard-story':
              confirmDiscard();
              break;
            case 'discard-attempt':
              discardPendingAttempt();
              break;
            case 'reload-dirty':
              reloadCurrentRevision();
              break;
            case 'upgrade-bible-v2':
              handleBindReference(dialogAction.group, dialogAction.defId, true);
              break;
          }
          setDialogAction(null);
        }}
      />

      {shot?.id && board?.revision?.shotRevisions[shot.id] && (
        <>
          <KeyframeReviewModal
            filmId={filmId}
            shotId={shot.id}
            shotRevisionId={board.revision.shotRevisions[shot.id].id}
            keyframeRequirement={board.revision.shotRevisions[shot.id].policy.effectiveRequirement}
            isOpen={keyframeModalOpen}
            onClose={() => setKeyframeModalOpen(false)}
            onReviewSubmitted={() => {
              void load();
              void refreshBudget();
              if (content) void refreshShotMedia(content.scenes.flatMap(s => s.shots));
            }}
          />
          <VideoReviewModal
            filmId={filmId}
            shotId={shot.id}
            shotRevisionId={board.revision.shotRevisions[shot.id].id}
            shotPrompt={shot.spec.prompt}
            isOpen={videoModalOpen}
            onClose={() => setVideoModalOpen(false)}
            onReviewSubmitted={() => {
              void load();
              void refreshBudget();
              if (content) void refreshShotMedia(content.scenes.flatMap(s => s.shots));
            }}
          />
        </>
      )}
    </FilmShell>
  );
}

/** Three-pane G1 editor wrapped in BudgetProvider and FilmShell (UI-03 StoryStage + slotted production). */
export function StoryboardWorkspace({ filmId }: { filmId: string }) {
  return (
    <BudgetProvider filmId={filmId}>
      <StoryboardWorkspaceInner filmId={filmId} />
    </BudgetProvider>
  );
}
