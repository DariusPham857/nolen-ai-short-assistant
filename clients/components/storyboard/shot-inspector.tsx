'use client';
import type { WorkspaceErrorValue } from '../../lib/api';
import { WorkspaceError } from '../workstation/workspace-error';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import { useState, type RefObject } from 'react';
import { formatMicros, type GenerationPreviewResponse, type Storyboard } from '@nolen/contracts';
import type { computeContinuityDiff } from '../../lib/gate1';
import {
  computeVideoProviderOptions, estimateRateCardCostMicros, pickRateCardForMode,
  type FlatShotRef, type ProductionLens, type VideoProviderId,
} from '../../lib/production-stage';
import { Button } from '../ui/button';
import { XIcon } from '../workstation/icons';
import { AssetReviewBadge, AttemptStateBadge, KeyframePolicyBadge } from '../workstation/state-badges';
import type { MatrixRowData } from './production-matrix';
import type { PendingAttempt, RateCardSummary } from './use-storyboard-state';

export interface ShotInspectorControls {
  disabled: boolean;
  selectedLens: ProductionLens;
  setSelectedLens: (lens: ProductionLens) => void;
  onSelectShot: (shotId: string, lens?: ProductionLens) => void;
  rateCards: RateCardSummary[];
  executionMode: 'REPLAY' | 'LIVE';
  setExecutionMode: React.Dispatch<React.SetStateAction<'REPLAY' | 'LIVE'>>;
  selectedVideoProvider: VideoProviderId;
  setSelectedVideoProvider: (provider: VideoProviderId) => void;
  imagePreview: GenerationPreviewResponse | null;
  videoPreview: GenerationPreviewResponse | null;
  previewError: WorkspaceErrorValue | null;
  previewLoadingKind: 'IMAGE' | 'VIDEO' | null;
  generatingKind: 'IMAGE' | 'VIDEO' | null;
  generatingProgress: string | null;
  generationError: WorkspaceErrorValue | null;
  setGenerationError: (err: string | null) => void;
  pendingAttempt: PendingAttempt | null;
  onFetchPreview: (kind: 'IMAGE' | 'VIDEO') => Promise<GenerationPreviewResponse | null>;
  onGenerate: (kind: 'IMAGE' | 'VIDEO', retryPending?: PendingAttempt) => Promise<void>;
  onDiscardPendingAttempt: (attemptKind: 'IMAGE' | 'VIDEO', provider: string) => void;
  onOpenKeyframeModal: () => void;
  onOpenVideoModal: () => void;
}

interface ShotInspectorProps extends ShotInspectorControls {
  mobileOpen: boolean;
  onClose: () => void;
  inspectorRef: RefObject<HTMLDivElement | null>;
  activeRow: MatrixRowData;
  activeShotRev: NonNullable<Storyboard['active']>['shotRevisions'][string] | undefined;
  activeContinuityRows: ReturnType<typeof computeContinuityDiff>;
  prevShot: FlatShotRef | null;
  nextShot: FlatShotRef | null;
  shotCount: number;
}

/** Inspect a saved shot using the existing review and dispatch callbacks. */
export function ShotInspector({
  disabled,
  selectedLens,
  setSelectedLens,
  onSelectShot,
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
  mobileOpen, onClose, inspectorRef, activeRow, activeShotRev, activeContinuityRows, prevShot, nextShot, shotCount,
}: ShotInspectorProps) {
  const { copy } = useWorkspaceLocale();
  const [panel, setPanel] = useState<'shot' | 'actions'>('actions');
  const section = selectedLens === 'continuity' ? 'continuity' : panel;

  /** Section changes only expose existing controls; they never submit a generation. */
  function selectSection(next: 'shot' | 'continuity' | 'actions') {
    if (next === 'continuity') setSelectedLens('continuity');
    else { setPanel(next); if (selectedLens === 'continuity') setSelectedLens('keyframe'); }
  }

  const { media, spec, shotId } = activeRow;
  const isVideo = selectedLens === 'video';
  const kind = isVideo ? 'VIDEO' : 'IMAGE';
  const label = isVideo ? 'Video' : 'Keyframe';
  const preview = isVideo ? videoPreview : imagePreview;
  const approved = isVideo ? media.videoApproved : media.keyframeApproved;
  const pending = isVideo ? media.videoPending : media.keyframePending;
  const selectedUrl = isVideo ? media.videoMediaUrl : media.keyframeMediaUrl;
  const pendingUrl = isVideo ? media.pendingVideoMediaUrl : media.pendingKeyframeMediaUrl;
  const mediaUrl = selectedUrl ?? pendingUrl;
  const attemptState = isVideo ? media.latestVideoAttemptState : media.latestKeyframeAttemptState;
  const provider = isVideo ? selectedVideoProvider : 'GEMINI';
  const rateCard = pickRateCardForMode(rateCards, kind, provider, executionMode);
  const estimate = estimateRateCardCostMicros(rateCard, 1);
  const requiresKeyframe = isVideo && !media.keyframeApproved;
  const generationBlocked = disabled || !activeShotRev || !rateCard || requiresKeyframe;
  const otherPendingAttempt = pendingAttempt && (pendingAttempt.shotId !== shotId || pendingAttempt.kind !== kind);
  const needsReview = pending || Boolean(pendingUrl);

  return (
    <div id="production-shot-inspector" ref={inspectorRef} tabIndex={-1} role="region" aria-label={copy("Shot inspector")} data-testid="production-inspector"
      data-attention-required={Boolean(pendingAttempt || generatingKind || generationError)}
      className={`production-inspector scroll-mt-56 space-y-4 focus-visible:outline-2 focus-visible:outline-lavender ${mobileOpen ? 'is-open' : ''}`}>
      {!pendingAttempt && !generatingKind && !generationError && <Button type="button" variant="outline" onClick={onClose} className="md:hidden">{copy("Close inspector")}</Button>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-studio-100">Shot {activeRow.flatIndex + 1} {copy(" of ")}{shotCount}</h2>
          <p className="text-xs text-studio-400">{spec.durationSeconds}s · {spec.shotType} · {media.attemptsCount} {copy(" attempts")}</p>
        </div>
        <div className="flex gap-1">
          <Button type="button" variant="outline" disabled={!prevShot} aria-label={copy("Previous shot")}
            onClick={() => prevShot && onSelectShot(prevShot.shotId)} className="h-11 px-2 text-xs">{copy("Previous")}</Button>
          <Button type="button" variant="outline" disabled={!nextShot} aria-label={copy("Next shot")}
            onClick={() => nextShot && onSelectShot(nextShot.shotId)} className="h-11 px-2 text-xs">{copy("Next")}</Button>
        </div>
      </div>

      <div className="inspector-sections grid grid-cols-3 gap-1" role="group" aria-label={copy("Inspector sections")}>
        {(['shot', 'continuity', 'actions'] as const).map(item => <Button key={item} type="button" variant="outline" aria-pressed={section === item}
          onClick={() => selectSection(item)}>{copy(item === 'shot' ? 'Shot' : item === 'continuity' ? 'Continuity' : 'Actions')}</Button>)}
      </div>
      <section data-testid="shot-intent" hidden={section !== 'shot'} className="space-y-3 text-sm">
        <p className="leading-relaxed text-studio-200">{spec.prompt}</p>
        <dl className="space-y-2 text-xs text-studio-400"><div>{copy("Duration")}: <span className="font-mono text-studio-100">{spec.durationSeconds}s</span></div>
          <div>{copy("Camera")}: <span className="text-studio-100">{spec.camera.framing} · {spec.camera.movement}</span></div></dl>
      </section>
      <div hidden={section !== 'actions'} className="grid grid-cols-2 gap-1" role="group" aria-label={copy("Inspector lens")}>
        {([
          { id: 'keyframe', label: 'Keyframe' },
          { id: 'video', label: 'Video' },
        ] as const).map(tab => (
          <Button key={tab.id} type="button" variant="outline" aria-pressed={selectedLens === tab.id}
            onClick={() => setSelectedLens(tab.id)}
            className={`h-11 px-1 text-xs ${selectedLens === tab.id ? 'border-lavender/50 bg-lavender/10 text-studio-300' : 'text-studio-300'}`}>
            {copy(tab.label)}
          </Button>
        ))}
      </div>

      <section data-testid="shot-continuity" hidden={section !== 'continuity'} className="border-b border-studio-800 pb-3 text-xs">
        <h3 className="py-1 font-medium text-studio-300">
          {copy("Shot intent & continuity · ")}{activeRow.continuityMismatchCount} {copy(" mismatch")}</h3>
        <p className="mt-2 break-words text-studio-300">{spec.prompt}</p>
        {activeContinuityRows.length > 0 && (
          <ul className="mt-2 space-y-1">
            {activeContinuityRows.map(row => (
              <li key={row.key} className="flex flex-wrap items-center justify-between gap-1 text-studio-400">
                <span>{copy(row.label)}</span>
                <span className={row.status === 'MISMATCH' ? 'text-rose-300' : 'text-studio-300'}>{row.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {section === 'actions' && (
        <section aria-label={copy("Media Generation & Review")} className="space-y-3"
          data-testid={isVideo ? 'inspector-video-card' : 'inspector-keyframe-card'} data-active-lens="true">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{label}</h3>
            <Button type="button" variant="outline" onClick={() => setExecutionMode(mode => mode === 'REPLAY' ? 'LIVE' : 'REPLAY')}
              className={`h-11 px-2 text-xs sm:h-8 ${executionMode === 'REPLAY' ? 'border-violet-800 text-violet-300' : 'border-emerald-800 text-emerald-300'}`}
              title={copy("Toggle between REPLAY fixtures and LIVE execution")}>
              {executionMode}
            </Button>
          </div>

          {mediaUrl && (
            isVideo ? (
              <video key={mediaUrl} src={mediaUrl} controls preload="none" playsInline
                aria-label={copy(`Video preview for Shot ${activeRow.flatIndex + 1}`)}
                className="max-h-52 w-full rounded-md bg-studio-950" />
            ) : (
              <img src={mediaUrl} alt={copy(`Keyframe preview for Shot ${activeRow.flatIndex + 1}`)}
                className="max-h-52 w-full rounded-md bg-studio-950 object-contain" />
            )
          )}
          <div className="space-y-1 text-xs">
            {attemptState && <p className="flex flex-wrap items-center gap-2 text-studio-300">{copy("Latest attempt ")}<AttemptStateBadge state={attemptState} /></p>}
            {approved && (
              <p className="flex flex-wrap items-center gap-2 text-studio-300">
                {isVideo ? copy("Selected for export") : copy("Selected reference")} <AssetReviewBadge attemptState="SUCCEEDED" decision="APPROVED" />
              </p>
            )}
            {needsReview && <p className="flex items-center gap-2 text-studio-300">{copy("Asset review ")}<AssetReviewBadge attemptState="SUCCEEDED" decision="PENDING_REVIEW" /></p>}
          </div>

          {isVideo ? (
            requiresKeyframe ? (
              <p className="rounded border border-amber-800 bg-amber-950/40 p-2 text-xs text-amber-300">
                {copy("An approved keyframe is required before video generation (all available video options are image-driven).")}</p>
            ) : (
              <>
                <label className="block text-xs text-studio-400">
                  {copy("Provider / Model")}<select className="mt-1 block h-11 w-full rounded border border-studio-700 bg-studio-950 px-2 text-studio-100 sm:h-8"
                    value={selectedVideoProvider} onChange={event => setSelectedVideoProvider(event.target.value as VideoProviderId)}>
                    <option value="RUNWAY">Runway Gen-4 Turbo (I2V)</option>
                    <option value="FAL_KLING">fal.ai Kling v3 Pro (I2V)</option>
                    <option value="LOCAL_PAN_ZOOM">{copy('Local Pan/Zoom (Cost-saving static)')}</option>
                  </select>
                </label>
              </>
            )
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-studio-400">
              <KeyframePolicyBadge requirement={activeRow.keyframeRequirement} />
              <span>{copy("Estimate ")}<span className="font-mono">{estimate === null ? '—' : `$${formatMicros(estimate)}`}</span></span>
            </div>
          )}
          {isVideo && (
            <ProviderEstimates rateCards={rateCards} mode={executionMode} provider={selectedVideoProvider}
              duration={spec.durationSeconds} keyframeApproved={media.keyframeApproved} />
          )}

          {!rateCard && !requiresKeyframe && (
            <p className="rounded border border-rose-900/60 bg-rose-950/30 p-2 text-xs text-rose-300">
              {isVideo && executionMode === 'LIVE' && selectedVideoProvider !== 'LOCAL_PAN_ZOOM'
                ? copy("LIVE mode supports verified LOCAL_PAN_ZOOM video synthesis only; select \"Local Pan/Zoom\" or switch to REPLAY.")
                : copy(`No active rate card for ${provider}. Generation disabled.`)}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" type="button" disabled={generationBlocked || previewLoadingKind === kind}
              onClick={() => void onFetchPreview(kind)} className="h-11 px-2 text-xs sm:h-8">
              {previewLoadingKind === kind ? copy("Previewing…") : copy(`Preview ${label}`)}
            </Button>
            <Button variant={needsReview ? 'outline' : 'default'} type="button"
              disabled={generationBlocked || Boolean(generatingKind) || Boolean(otherPendingAttempt)}
              onClick={() => void onGenerate(kind)} className="h-11 px-2 text-xs sm:h-8">
              {generatingKind === kind ? copy(`Generating (${generatingProgress})…`) : copy(`Generate ${label}`)}
            </Button>
            {activeShotRev && (
              <Button variant={needsReview ? 'default' : 'outline'} type="button"
                onClick={isVideo ? onOpenVideoModal : onOpenKeyframeModal} className="h-11 px-2 text-xs sm:h-8">
                {isVideo ? copy("Review Video") : copy("Review KF")}
              </Button>
            )}
          </div>

          {preview && <GenerationInputPreview preview={preview} isVideo={isVideo} />}
          {previewError && <p role="alert" className="text-xs text-rose-300"><WorkspaceError value={previewError} /></p>}
        </section>
      )}

      {/* Preserved Pending / Uncertain Attempt Recovery Widget */}
      {pendingAttempt && pendingAttempt.shotId === shotId && (
        <div
          className="p-2.5 rounded bg-amber-950/50 border border-amber-700/80 text-xs space-y-1.5"
          data-testid="pending-attempt-banner"
        >
          <div className="flex justify-between items-start">
            <span className="font-semibold text-amber-300">
              {copy("Uncertain Attempt (")}{pendingAttempt.kind} · {pendingAttempt.provider})
            </span>
            <span className="text-[10px] font-mono text-amber-400/80 bg-amber-900/60 px-1 py-0.5 rounded border border-amber-700/60">
              RETRY KEY PRESERVED
            </span>
          </div>
          <p className="text-[11px] text-studio-300">
            {copy("A prior attempt dispatch may have committed. Retry to preserve the exact request identity without duplicate billing.")}</p>
          <p className="text-[10px] text-studio-400 font-mono break-all">Key: {pendingAttempt.key}</p>
          <div className="flex gap-2 pt-1">
            <Button
              variant="outline"
              type="button"
              disabled={Boolean(generatingKind)}
              onClick={() => void onGenerate(pendingAttempt.kind, pendingAttempt)}
              className="flex-1 text-xs h-11 border-amber-600 text-amber-300 hover:bg-amber-900/50"
            >
              {copy("Retry same attempt")}</Button>
            <Button
              variant="outline"
              type="button"
              disabled={Boolean(generatingKind)}
              onClick={() => onDiscardPendingAttempt(pendingAttempt.kind, pendingAttempt.provider)}
              className="text-xs h-11 border-studio-700 text-studio-400 hover:text-studio-200"
            >
              {copy("Discard")}</Button>
          </div>
        </div>
      )}

      {/* Cross-Shot Pending Attempt Notice */}
      {pendingAttempt && pendingAttempt.shotId !== shotId && (
        <div
          className="p-2.5 rounded bg-amber-950/40 border border-amber-800 text-xs space-y-1"
          data-testid="cross-shot-pending-banner"
        >
          <div className="flex justify-between items-start">
            <span className="font-semibold text-amber-300">{copy("Unresolved Attempt on Another Shot")}</span>
            <span className="text-[10px] font-mono text-amber-400/80 bg-amber-900/60 px-1 py-0.5 rounded border border-amber-700/60">
              LOCKED
            </span>
          </div>
          <p className="text-[11px] text-studio-300">
            {copy("An attempt on another shot (")}{pendingAttempt.kind} · {pendingAttempt.provider}{copy(") is pending resolution. Please resolve or discard it before dispatching new attempts.")}</p>
        </div>
      )}

      {generatingKind && (
        <div className="flex items-center gap-2 p-2 bg-amber-950/20 border border-amber-800/40 rounded text-xs text-amber-300">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          <span>
            {copy("Generating ")}{generatingKind} {copy(" via ")}{executionMode} {copy(" mode: ")}{generatingProgress}…
          </span>
        </div>
      )}

      {generationError && (
        <div className="p-2 bg-rose-950/30 border border-rose-800/50 rounded text-xs text-rose-300">
          <div className="flex justify-between items-start">
            <span><WorkspaceError value={generationError} /></span>
            <button
              type="button"
              onClick={() => setGenerationError(null)}
              aria-label={copy("Dismiss generation error")}
              className="ml-2 flex size-11 shrink-0 items-center justify-center rounded text-studio-300 hover:bg-studio-800 focus-visible:outline-2 focus-visible:outline-lavender"
            >
              <XIcon />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Show estimates on request using the existing rate-card and provider eligibility rules. */
function ProviderEstimates({ rateCards, mode, provider, duration, keyframeApproved }: {
  rateCards: RateCardSummary[];
  mode: ShotInspectorControls['executionMode'];
  provider: VideoProviderId;
  duration: number;
  keyframeApproved: boolean;
}) {
  const { copy } = useWorkspaceLocale();
  const options = computeVideoProviderOptions({ rateCards, executionMode: mode, durationSeconds: duration,
    keyframeApproved, storyApproved: true });
  return (
    <details className="rounded border border-studio-800 p-2 text-xs" data-testid="provider-cost-comparison">
      <summary className="cursor-pointer text-studio-300 focus-visible:outline-2 focus-visible:outline-lavender">
        {copy("Estimated shot cost (")}{duration}s)
      </summary>
      <dl className="mt-2 space-y-1">
        {options.map(option => (
          <div key={option.provider} className={`flex flex-wrap justify-between gap-x-2 rounded px-1 ${option.provider === provider ? 'bg-studio-800' : ''}`}>
            <dt className="text-studio-300">{option.provider}{option.isCheapest && <span className="ml-1 text-emerald-300">{copy("Cheapest")}</span>}</dt>
            <dd className="font-mono text-studio-300">{option.formattedCost}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Render a compiled generation input after the producer requests a preview. */
function GenerationInputPreview({ preview, isVideo }: { preview: GenerationPreviewResponse; isVideo: boolean }) {
  const { copy } = useWorkspaceLocale();
  const { template, previewHash } = preview;
  return (
    <div className="space-y-1 rounded border border-studio-800 p-2 text-xs" data-testid={isVideo ? 'video-preview-panel' : 'image-preview-panel'}>
      <p className="text-studio-400">{copy("Preview ")}<span className="font-mono">{previewHash.slice(0, 12)}…</span> · {template.modelId}</p>
      {template.fixtureId && <p className="text-violet-300">Fixture {template.fixturePackVersion}/{template.fixtureId}</p>}
      <p className="max-h-28 overflow-auto whitespace-pre-wrap break-words text-studio-200">{template.prompt}</p>
      {template.negativePrompt && <p className="text-studio-400">{copy("Negative: ")}{template.negativePrompt}</p>}
      <p className="text-studio-400">{copy("Inputs: ")}{template.inputAssets.map(asset => `${asset.role}:${asset.assetId.slice(0, 8)}`).join(', ') || 'none'}</p>
    </div>
  );
}
