'use client';
import { useWorkspaceLocale } from './workstation/workspace-locale';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  saveStorySchema,
  type BibleGroup,
} from '@nolen/contracts';
import { KeyframeReviewModal } from './keyframe-review';
import { VideoReviewModal } from './video-review';
import { BudgetProvider } from './workstation/budget-context';
import { FilmShell } from './workstation/film-shell';
import { ReasonDialog } from './workstation/reason-dialog';
import { buildStoryShotUsage } from '../lib/gate1';
import { WAIVER_MAX_REASON_LENGTH } from '../lib/reason-dialog';
import type { StageId } from '../lib/stage-lock';
import { ProductionStage } from './storyboard/production-stage';
import { StoryStage } from './storyboard/story-stage';
import { useStoryboardState } from './storyboard/use-storyboard-state';

type StoryDialogAction =
  | { kind: 'approve'; revisionNo: number }
  | { kind: 'waive'; findingFingerprint: string; message: string; path: string }
  | { kind: 'discard-story' }
  | { kind: 'discard-attempt'; attemptKind: 'IMAGE' | 'VIDEO'; provider: string }
  | { kind: 'reload-dirty' }
  | { kind: 'upgrade-bible-v2'; group: BibleGroup; defId: string }
  | null;

function StoryboardWorkspaceInner({ filmId }: { filmId: string }) {
  const { copy } = useWorkspaceLocale();
  // D3: Client-only hash routing avoids SSR hydration mismatches in Next.js.
  const [stage, setStage] = useState<'story' | 'production'>('story');
  const state = useStoryboardState(filmId, stage);
  const {
    film,
    board,
    content,
    setContent,
    token,
    storyBasis,
    startManualPlan,
    reviewFilmBasis,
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
    productionContent,
    productionSelection,
    productionShot,
    selectedLens,
    setSelectedLens,
    selectShotById,
    goToKeyframe,
    proposalMeta,
    keyframeModalOpen,
    setKeyframeModalOpen,
    videoModalOpen,
    setVideoModalOpen,
    rateCards,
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
    total,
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
    refreshShot,
    refreshBudget,
  } = state;

  const [dialogAction, setDialogAction] = useState<StoryDialogAction>(null);
  const handledShotLink = useRef<string | null>(null);
  useEffect(() => {
    if (stage !== 'production' || !board?.active || !productionContent) return;
    const shotId = new URLSearchParams(window.location.search).get('shotId');
    const key = `${filmId}:${shotId}`;
    if (!shotId || handledShotLink.current === key) return;
    handledShotLink.current = key;
    if (productionContent.scenes.some(scene => scene.shots.some(shot => shot.id === shotId)))
      selectShotById(shotId, 'video');
  }, [board?.active, filmId, productionContent, selectShotById, stage]);

  useEffect(() => {
    const read = () => setStage(window.location.hash === '#production' ? 'production' : 'story');
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const jumpToStage = useCallback((nextStage: StageId) => {
    if (nextStage === 'production') {
      setStage('production');
      if (window.location.hash !== '#production') {
        window.location.hash = 'production';
      }
      return;
    }
    if (nextStage === 'story') {
      setStage('story');
      if (window.location.hash !== '#story') {
        window.location.hash = 'story';
      }
    }
  }, []);

  if (!board && !error) {
    return (
      <div role="status" className="h-64 animate-pulse bg-studio-900 rounded">
        {copy("Loading storyboard…")}</div>
    );
  }

  const modalShotId = productionShot?.id;
  const activeRevision = board?.active;
  const boundReferences = productionContent ? [...buildStoryShotUsage(productionContent).references]
    .filter(([, links]) => links.some(link => link.scene === productionSelection.scene && link.shot === productionSelection.shot))
    .map(([id]) => id) : [];
  const shotReferences = referenceAssets.filter(asset => boundReferences.includes(asset.id));
  const modalShotRev = modalShotId && activeRevision?.shotRevisions[modalShotId];

  return (
    <FilmShell
      filmId={filmId}
      title={film?.title}
      metaText={film ? `${film.durationTargetSeconds}s · ${film.aspectRatio}` : undefined}
      activeStage={stage}
      executionMode={executionMode}
      lockCtx={lockCtx}
      onJumpToStage={jumpToStage}
    >
      {/* D1: Render only one active stage component at a time (never use hidden). */}
      {stage === 'production' ? (
        <ProductionStage
          board={board}
          content={productionContent}
          dirty={dirty}
          disabled={disabled}
          selected={productionSelection}
          selectedLens={selectedLens}
          setSelectedLens={setSelectedLens}
          onSelectShot={(shotId, lens) => selectShotById(shotId, lens)}
          onGoToKeyframe={goToKeyframe}
          onGoToStory={() => jumpToStage('story')}
          shotMediaMap={shotMediaMap}
          referenceAssets={referenceAssets}
          reviewOpen={keyframeModalOpen || videoModalOpen}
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
          onFetchPreview={fetchPreview}
          onGenerate={handleGenerate}
          onDiscardPendingAttempt={(attemptKind, provider) =>
            setDialogAction({ kind: 'discard-attempt', attemptKind, provider })
          }
          onOpenKeyframeModal={() => setKeyframeModalOpen(true)}
          onOpenVideoModal={() => setVideoModalOpen(true)}
        />
      ) : (
        <>
        {dirty && !board?.active && <button type="button" disabled={disabled} onClick={() => { void reviewFilmBasis(); }}>{copy("Review Film inputs for this draft")}</button>}
        <StoryStage
          key={filmId}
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
          onStartManualPlan={startManualPlan}
          onRequestProposal={requestProposal}
          onSaveRevision={() => {
            try {
              mutate('revisions', saveStorySchema.parse({ ...token, content, expectedFilmBasis: storyBasis }));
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
          onGoToProduction={() => jumpToStage('production')}
        />
        </>
      )}

      <ReasonDialog
        open={dialogAction !== null}
        title={
          dialogAction?.kind === 'approve'
            ? copy(`Approve story revision ${dialogAction.revisionNo}`)
            : dialogAction?.kind === 'waive'
              ? copy("Waive continuity finding")
              : dialogAction?.kind === 'discard-story'
                ? copy("Discard local storyboard state")
                : dialogAction?.kind === 'discard-attempt'
                  ? copy("Discard pending attempt")
                  : dialogAction?.kind === 'reload-dirty'
                    ? copy("Discard unsaved edits")
                    : copy("Upgrade Story Bible to v2")
        }
        description={
          dialogAction?.kind === 'approve'
            ? copy(`Approve revision ${dialogAction.revisionNo}? This approves story intent (Gate 1); video and keyframe generation still require their own gates.`)
            : dialogAction?.kind === 'waive'
              ? `${dialogAction.message} (${dialogAction.path})`
              : dialogAction?.kind === 'discard-story'
                ? copy("Discard local work and pending request? An uncertain request may already have saved a revision on the server. Reload server state to reconcile.")
                : dialogAction?.kind === 'discard-attempt'
                  ? copy(`Discard pending attempt record (${dialogAction.attemptKind} · ${dialogAction.provider})? An uncertain request may already have committed on the ledger.`)
                  : dialogAction?.kind === 'reload-dirty'
                    ? copy("Discard unsaved edits and reload the current server revision?")
                    : copy("Binding a reference asset upgrades the Story Bible to v2, creates a new DRAFT StoryRevision when saved, and requires re-approval (existing selection badges will reset).")
        }
        confirmLabel={
          dialogAction?.kind === 'approve'
            ? copy("Confirm approval")
            : dialogAction?.kind === 'waive'
              ? copy("Confirm waiver")
              : dialogAction?.kind === 'reload-dirty'
                ? copy("Discard & reload")
                : dialogAction?.kind === 'upgrade-bible-v2'
                  ? copy("Upgrade & bind")
                  : copy("Confirm discard")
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
        reasonLabel={copy("Producer waiver reason")}
        reasonPlaceholder={copy("Reason for accepting this wardrobe/held-prop mismatch...")}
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

      {stage === 'production' && activeRevision && modalShotId && modalShotRev && (
        <>
          <KeyframeReviewModal
            filmId={filmId}
            shotId={modalShotId}
            shotRevisionId={modalShotRev.id}
            references={shotReferences}
            keyframeRequirement={modalShotRev.policy.effectiveRequirement}
            isOpen={keyframeModalOpen}
            onClose={() => setKeyframeModalOpen(false)}
            onReviewSubmitted={() => {
              void refreshShot(modalShotId, activeRevision.id, modalShotRev.id);
              void refreshBudget();
            }}
          />
          <VideoReviewModal
            filmId={filmId}
            shotId={modalShotId}
            shotRevisionId={modalShotRev.id}
            references={shotReferences}
            shotPrompt={productionShot?.spec.prompt ?? ''}
            isOpen={videoModalOpen}
            onClose={() => setVideoModalOpen(false)}
            onReviewSubmitted={() => {
              void refreshShot(modalShotId, activeRevision.id, modalShotRev.id);
              void refreshBudget();
            }}
          />
        </>
      )}
    </FilmShell>
  );
}

/** Three-pane Story & Production workstation wrapped in BudgetProvider and FilmShell (UI-04). */
export function StoryboardWorkspace({ filmId }: { filmId: string }) {
  return (
    <BudgetProvider filmId={filmId}>
      <StoryboardWorkspaceInner filmId={filmId} />
    </BudgetProvider>
  );
}
