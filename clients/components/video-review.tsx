'use client';
import { useWorkspaceLocale } from './workstation/workspace-locale';
import { useEffect, useState } from 'react';
import type { ShotAttemptDto } from '@nolen/contracts';
import { Button } from './ui/button';
import type { ReferenceAssetDto } from '@nolen/contracts';
import { ReferenceAnchor } from './workstation/reference-anchor';
import { AlertTriangleIcon, CheckIcon, XIcon } from './workstation/icons';
import { ReasonDialog } from './workstation/reason-dialog';
import { ASSET_REVIEW_MAX_REASON_LENGTH } from '../lib/reason-dialog';
import { readApiFailure, type WorkspaceErrorValue } from '../lib/api';
import { WorkspaceError } from './workstation/workspace-error';

export type AssetWithStatus = {
  id: string;
  filmId: string;
  attemptId: string;
  shotRevisionId: string;
  kind: 'IMAGE' | 'VIDEO';
  mediaUrl: string;
  sha256Hash: string;
  mimeType: string;
  byteSize: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  latestReviewDecision: 'APPROVED' | 'REJECTED' | null;
  latestReviewReason: string | null;
  reviewCount: number;
  isSelected: boolean;
};

interface VideoReviewProps {
  filmId: string;
  shotId: string;
  shotRevisionId: string;
  shotPrompt?: string;
  references?: ReferenceAssetDto[];
  isOpen: boolean;
  onClose: () => void;
  onReviewSubmitted?: () => void;
}

export function VideoReviewModal({
  filmId,
  shotId,
  shotRevisionId,
  shotPrompt,
  references = [],
  isOpen,
  onClose,
  onReviewSubmitted,
}: VideoReviewProps) {
  const { copy } = useWorkspaceLocale();
  const [assets, setAssets] = useState<AssetWithStatus[]>([]);
  const [attempts, setAttempts] = useState<ShotAttemptDto[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<WorkspaceErrorValue>('');
  const [submitting, setSubmitting] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectError, setRejectError] = useState<WorkspaceErrorValue | null>(null);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [assetsRes, attemptsRes] = await Promise.all([
        fetch(`/api/films/${filmId}/shots/${shotId}/assets`, { cache: 'no-store' }),
        fetch(`/api/films/${filmId}/shots/${shotId}/attempts`, { cache: 'no-store' }),
      ]);

      if (!assetsRes.ok) {
        throw await readApiFailure(assetsRes);
      }
      const allAssets = (await assetsRes.json()) as AssetWithStatus[];
      const videoAssets = allAssets.filter(a => a.kind === 'VIDEO');
      setAssets(videoAssets);

      const selectedIdx = videoAssets.findIndex(a => a.isSelected);
      setSelectedIndex(selectedIdx >= 0 ? selectedIdx : 0);

      if (attemptsRes.ok) {
        const attemptsData = (await attemptsRes.json()) as ShotAttemptDto[];
        setAttempts(attemptsData.filter(a => a.kind === 'VIDEO'));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err : 'Failed to load video assets');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isOpen) {
      void loadData();
      setRejectDialogOpen(false);
      setRejectError(null);
    }
  }, [isOpen, filmId, shotId]);

  if (!isOpen) return null;

  const currentAsset = assets[selectedIndex];
  const canCompare = Boolean(references.length && currentAsset?.shotRevisionId === shotRevisionId);
  const hasApprovedVideo = assets.some(a => a.latestReviewDecision === 'APPROVED' && a.isSelected);

  async function handleReview(decision: 'APPROVED' | 'REJECTED', reason?: string) {
    if (!currentAsset) return;
    const trimmedReason = reason?.trim() ?? '';
    if (decision === 'REJECTED' && !trimmedReason) {
      setRejectError('A rejection reason is required.');
      return;
    }

    setSubmitting(true);
    if (decision === 'REJECTED') {
      setRejectError(null);
    } else {
      setError('');
    }
    try {
      const res = await fetch(`/api/assets/${currentAsset.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          reason: decision === 'REJECTED' ? trimmedReason : undefined,
          expectedShotRevisionId: shotRevisionId,
          expectedReviewCount: currentAsset.reviewCount,
        }),
      });

      if (!res.ok) {
        throw await readApiFailure(res);
      }

      if (decision === 'REJECTED') {
        setRejectDialogOpen(false);
        setRejectError(null);
      }
      await loadData();
      if (onReviewSubmitted) onReviewSubmitted();
    } catch (err: unknown) {
      const message = err instanceof Error ? err : 'Review submission failed';
      if (decision === 'REJECTED') {
        setRejectError(message);
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSelectActive() {
    if (!currentAsset) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/films/${filmId}/shots/${shotId}/selections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetId: currentAsset.id,
          kind: 'VIDEO',
        }),
      });

      if (!res.ok) {
        throw await readApiFailure(res);
      }

      await loadData();
      if (onReviewSubmitted) onReviewSubmitted();
    } catch (err: unknown) {
      setError(err instanceof Error ? err : 'Selection failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-review-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4"
    >
      <div className={`flex max-h-[calc(100dvh-1rem)] w-full ${canCompare ? 'max-w-5xl' : 'max-w-3xl'} flex-col overflow-hidden rounded-lg border border-studio-800 bg-studio-950 text-studio-100 shadow-2xl sm:max-h-[90dvh]`}>
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-studio-800 px-4 py-2 sm:px-6">
          <div className="min-w-0">
            <h2 id="video-review-title" className="text-lg font-bold">
              {copy("Shot Video Review & Asset Selection")}</h2>
            <p className="text-xs text-studio-400">
              {copy("Shot Revision: ")}<span className="font-mono text-studio-300">{shotRevisionId.slice(0, 8)}</span>
              {shotPrompt && <span className="block truncate italic text-studio-400">“{shotPrompt.slice(0, 50)}…”</span>}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded text-studio-300 hover:bg-studio-800 focus-visible:outline-2 focus-visible:outline-cyan-400"
            aria-label={copy("Close dialog")}
          >
            <XIcon />
          </button>
        </header>

        <div className="min-h-0 overflow-y-auto overscroll-contain space-y-4 px-4 py-3 sm:space-y-6 sm:px-6 sm:py-4">
          {error && (
            <p role="alert" className="rounded bg-rose-950/60 p-2 text-sm text-rose-300 border border-rose-800">
              <WorkspaceError value={error} />
            </p>
          )}

          {loading ? (
            <div role="status" className="mx-auto aspect-[9/16] w-full max-w-[min(220px,31dvh)] sm:max-w-[220px] animate-pulse rounded-md bg-studio-900"><span className="sr-only">{copy("Loading video assets…")}</span></div>
          ) : assets.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-studio-300 font-semibold">{copy("No video assets generated for this shot yet.")}</p>
              <p className="text-xs text-studio-500 max-w-md mx-auto">
                {copy("Ensure keyframe approval is satisfied (if required), then click “Generate Video” in the Shot Inspector.")}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Version / Attempt Selector Tabs */}
              {assets.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-2 border-b border-studio-800">
                  {assets.map((asset, idx) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => {
                        setSelectedIndex(idx);
                        setRejectDialogOpen(false);
                        setRejectError(null);
                      }}
                      className={`flex items-center gap-2 rounded px-3 py-1.5 text-xs font-medium border ${
                        selectedIndex === idx
                          ? 'bg-studio-800 border-amber-400 text-amber-300'
                          : 'border-studio-800 text-studio-400 hover:bg-studio-900'
                      }`}
                    >
                      <span>Attempt {assets.length - idx}</span>
                      {asset.isSelected && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300 border border-emerald-500/40">
                          {copy("Active")}</span>
                      )}
                      {asset.latestReviewDecision === 'APPROVED' && (
                        <CheckIcon className="size-4 text-emerald-400" />
                      )}
                      {asset.latestReviewDecision === 'REJECTED' && (
                        <XIcon className="size-4 text-rose-400" />
                      )}
                    </button>
                  ))}
                </div>
              )}

              {currentAsset && currentAsset.shotRevisionId !== shotRevisionId && <p role="status" className="rounded border border-amber-800 p-2 text-xs text-amber-200">
                STALE · {copy('Output belongs to another shot revision')}
              </p>}
              {currentAsset && (
                <div className={canCompare ? 'review-compare grid grid-cols-2 gap-3 sm:grid-cols-[180px_180px_minmax(0,1fr)]' : 'grid grid-cols-1 gap-6 sm:grid-cols-[220px_1fr]'}>
                  {canCompare && <ReferenceAnchor references={references} compact />}
                  {/* 9:16 Vertical Video Preview */}
                  <div className="flex min-w-0 flex-col items-center">
                    {canCompare && <div className="nle-media-heading w-full text-xs text-studio-300">{copy('Output preview')}</div>}
                    <div className="relative aspect-[9/16] w-full max-w-[min(220px,31dvh)] sm:max-w-[220px] overflow-hidden rounded-md border border-studio-800 bg-studio-900 shadow-inner">
                      <video
                        key={currentAsset.mediaUrl}
                        src={currentAsset.mediaUrl}
                        controls
                        autoPlay
                        loop
                        playsInline
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <span className="mt-2 text-[10px] font-mono text-studio-500">{copy('9:16 Vertical Video Preview')}</span>
                  </div>

                  {/* Details & Decision Panel */}
                  <div className={`${canCompare ? 'col-span-2 sm:col-span-1' : ''} min-w-0 space-y-4 text-sm`}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-studio-400">{copy("Decision:")}</span>
                      {currentAsset.latestReviewDecision === 'APPROVED' ? (
                        <span className="rounded bg-emerald-950 px-2 py-0.5 text-xs font-semibold text-emerald-300 border border-emerald-800">
                          APPROVED
                        </span>
                      ) : currentAsset.latestReviewDecision === 'REJECTED' ? (
                        <span className="rounded bg-rose-950 px-2 py-0.5 text-xs font-semibold text-rose-300 border border-rose-800">
                          REJECTED
                        </span>
                      ) : (
                        <span className="rounded bg-amber-950 px-2 py-0.5 text-xs font-semibold text-amber-300 border border-amber-800">
                          PENDING REVIEW
                        </span>
                      )}
                      {currentAsset.isSelected ? (
                        <span className="rounded bg-emerald-900/60 px-2 py-0.5 text-xs text-emerald-200 border border-emerald-700">
                          {copy("Selected for Timeline Assembly")}</span>
                      ) : currentAsset.latestReviewDecision === 'APPROVED' ? (
                        <Button
                          variant="outline"
                          disabled={submitting}
                          onClick={() => void handleSelectActive()}
                          className="text-xs h-6 px-2 border-studio-700 hover:bg-studio-800"
                        >
                          {copy("Set as Active")}</Button>
                      ) : null}
                    </div>

                    {currentAsset.latestReviewReason && (
                      <div className="rounded bg-studio-900 p-2 text-xs text-studio-300 border border-studio-800">
                        <span className="font-semibold text-studio-400">{copy("Review note: ")}</span>
                        {currentAsset.latestReviewReason}
                      </div>
                    )}

                    <div className="space-y-1 border-t border-studio-800 pt-3 text-xs text-studio-400 font-mono">
                      {typeof currentAsset.metadata?.provenance === 'string' && (
                        <p>
                          {copy("Provenance:")}{' '}
                          <span className="text-studio-200">{currentAsset.metadata.provenance}</span>
                          {typeof currentAsset.metadata?.provider === 'string' && (
                            <span className="ml-2 text-studio-400">({currentAsset.metadata.provider})</span>
                          )}
                        </p>
                      )}
                      {typeof currentAsset.metadata?.startFrameProvenance === 'string' && (
                        <p>
                          {copy("Start frame:")}{' '}
                          <span className="text-amber-300">{currentAsset.metadata.startFrameProvenance}</span>
                          {typeof currentAsset.metadata?.startFrameSha256 === 'string' && (
                            <span className="ml-2 text-studio-500">
                              ({currentAsset.metadata.startFrameSha256.slice(0, 12)}…)
                            </span>
                          )}
                        </p>
                      )}
                      <p>
                        SHA-256:{' '}
                        <span className="text-studio-200">
                          {currentAsset.sha256Hash.slice(0, 16)}…{currentAsset.sha256Hash.slice(-8)}
                        </span>
                      </p>
                      <p>
                        {copy("File size:")}{' '}
                        <span className="text-studio-200">
                          {(Number(currentAsset.byteSize) / (1024 * 1024)).toFixed(2)} MB ({currentAsset.mimeType})
                        </span>
                      </p>
                      <p>
                        {copy("Attempt ID:")}{' '}
                        <span className="text-studio-200">{currentAsset.attemptId.slice(0, 8)}…</span>
                      </p>
                      <p>
                        {copy("Generated:")}{' '}
                        <span className="text-studio-200">{new Date(currentAsset.createdAt).toLocaleString()}</span>
                      </p>
                    </div>

                  </div>
                </div>
              )}
            </div>
          )}

          {/* Attempt History List */}
          {attempts.length > 0 && (
            <section className="border-t border-studio-800 pt-3">
              <h3 className="text-xs font-semibold text-studio-400 uppercase tracking-wider mb-2">
                {copy("Attempt Execution History (")}{attempts.length})
              </h3>
              <div className="max-h-32 overflow-y-auto space-y-1.5 text-xs font-mono">
                {attempts.map(att => (
                  <div
                    key={att.id}
                    className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-studio-800 py-1.5 text-studio-300"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-studio-500">{att.id.slice(0, 8)}</span>
                      <span className="rounded bg-studio-800 px-1.5 py-0.2 text-[10px] text-studio-400">
                        {att.executionMode}
                      </span>
                      <span>{att.provider ?? 'PROVIDER'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-semibold ${
                          att.state === 'SUCCEEDED'
                            ? 'text-emerald-400'
                            : att.state === 'FAILED'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {att.state}
                      </span>
                      <span className="text-[10px] text-studio-500">
                        {new Date(att.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <footer className="shrink-0 space-y-2 border-t border-studio-800 bg-studio-950 px-4 py-3 text-xs text-studio-400 sm:px-6">
          <div>
            {hasApprovedVideo ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400"><CheckIcon />{copy("Approved video selected for timeline assembly")}</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-300"><AlertTriangleIcon />{copy("Requires producer approval before final export")}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!loading && currentAsset && (
              <>
                <Button
                  variant="default"
                  disabled={submitting || currentAsset.latestReviewDecision === 'APPROVED'}
                  onClick={() => void handleReview('APPROVED')}
                  className="h-11 flex-1 sm:flex-none"
                >
                  {copy("Approve Video")}</Button>
                <Button
                  variant="outline"
                  disabled={submitting}
                  onClick={() => {
                    setRejectError(null);
                    setRejectDialogOpen(true);
                  }}
                  className="h-11 flex-1 sm:flex-none border-rose-800 text-rose-300 hover:bg-rose-950/60"
                >
                  {copy("Reject Video…")}</Button>
              </>
            )}
            <Button variant="outline" onClick={onClose} className="ml-auto h-11 px-3">
              {copy("Done")}</Button>
          </div>
        </footer>
      </div>
      <ReasonDialog
        open={rejectDialogOpen}
        title={copy("Reject Video")}
        description={copy("Rejecting records an immutable AssetReview entry for the audit ledger and preserves all attempt charges.")}
        confirmLabel={copy("Confirm Rejection")}
        tone="danger"
        requireReason
        maxReasonLength={ASSET_REVIEW_MAX_REASON_LENGTH}
        reasonLabel={copy("Rejection Reason (required for audit ledger)")}
        reasonPlaceholder={copy("Explain visual flaws (motion blur, temporal flicker, identity drift, artifacting)...")}
        busy={submitting}
        error={rejectError}
        onCancel={() => {
          setRejectError(null);
          setRejectDialogOpen(false);
        }}
        onConfirm={reason => handleReview('REJECTED', reason)}
      />
    </div>
  );
}
