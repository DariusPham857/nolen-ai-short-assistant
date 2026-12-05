'use client';
import { useWorkspaceLocale } from './workstation/workspace-locale';
import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import type { ReferenceAssetDto } from '@nolen/contracts';
import { ReferenceAnchor } from './workstation/reference-anchor';
import { AlertTriangleIcon, CheckIcon, XIcon } from './workstation/icons';
import { ExecutionModeBadge } from './workstation/state-badges';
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

interface KeyframeReviewProps {
  filmId: string;
  shotId: string;
  shotRevisionId: string;
  keyframeRequirement?: 'REQUIRED' | 'OPTIONAL';
  references?: ReferenceAssetDto[];
  isOpen: boolean;
  onClose: () => void;
  onReviewSubmitted?: () => void;
}

export function KeyframeReviewModal({
  filmId,
  shotId,
  shotRevisionId,
  keyframeRequirement = 'REQUIRED',
  references = [],
  isOpen,
  onClose,
  onReviewSubmitted,
}: KeyframeReviewProps) {
  const { copy } = useWorkspaceLocale();
  const [assets, setAssets] = useState<AssetWithStatus[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<WorkspaceErrorValue>('');
  const [submitting, setSubmitting] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectError, setRejectError] = useState<WorkspaceErrorValue | null>(null);

  async function loadAssets() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/films/${filmId}/shots/${shotId}/assets`, { cache: 'no-store' });
      if (!res.ok) {
        throw await readApiFailure(res);
      }
      const data = (await res.json()) as AssetWithStatus[];
      const imageAssets = data.filter(a => a.kind === 'IMAGE');
      setAssets(imageAssets);
      // Select currently selected asset, or first
      const selectedIdx = imageAssets.findIndex(a => a.isSelected);
      setSelectedIndex(selectedIdx >= 0 ? selectedIdx : 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err : 'Failed to load keyframe assets');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isOpen) {
      void loadAssets();
      setRejectDialogOpen(false);
      setRejectError(null);
    }
  }, [isOpen, filmId, shotId]);

  if (!isOpen) return null;

  const currentAsset = assets[selectedIndex];
  const canCompare = Boolean(references.length && currentAsset?.shotRevisionId === shotRevisionId);
  const hasApprovedKeyframe = assets.some(a => a.latestReviewDecision === 'APPROVED' && a.isSelected);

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
      await loadAssets();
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyframe-review-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4"
    >
      <div className={`flex max-h-[calc(100dvh-1rem)] w-full ${canCompare ? 'max-w-5xl' : 'max-w-2xl'} flex-col overflow-hidden rounded-lg border border-studio-800 bg-studio-950 text-studio-100 shadow-2xl sm:max-h-[90dvh]`}>
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-studio-800 px-4 py-2 sm:px-6">
          <div className="min-w-0">
            <h2 id="keyframe-review-title" className="text-lg font-bold">
              {copy("Keyframe Review & Approval")}</h2>
            <p className="text-xs text-studio-400">
              {copy("Policy: ")}<span className="font-semibold text-studio-200">{keyframeRequirement}</span> · Revision:{' '}
              <span className="font-mono text-studio-300">{shotRevisionId.slice(0, 8)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded text-studio-300 hover:bg-studio-800 focus-visible:outline-2 focus-visible:outline-lavender"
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
            <div role="status" className="mx-auto aspect-[9/16] w-full max-w-[min(180px,31dvh)] sm:max-w-[180px] animate-pulse rounded-md bg-studio-900"><span className="sr-only">{copy("Loading assets…")}</span></div>
          ) : assets.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-studio-300">{copy("No keyframe assets found for this shot revision.")}</p>
              <p className="text-xs text-studio-500">
                {copy("Generate a keyframe attempt from the Shot Inspector to review and approve reference frames.")}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Attempt thumbnail selector if multiple exist */}
              {assets.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {assets.map((asset, idx) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => {
                        setSelectedIndex(idx);
                        setRejectDialogOpen(false);
                        setRejectError(null);
                      }}
                      className={`relative h-20 w-12 flex-shrink-0 overflow-hidden rounded border text-xs ${
                        selectedIndex === idx ? 'border-amber-400 ring-2 ring-amber-400/20' : 'border-studio-800'
                      }`}
                    >
                      <img src={asset.mediaUrl} alt={copy(`Thumbnail ${idx + 1}`)} className="h-full w-full object-contain" />
                      {asset.isSelected && (
                        <span className="absolute bottom-0 inset-x-0 bg-emerald-500 text-[10px] text-black font-bold text-center">
                          {copy("Active")}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {currentAsset && currentAsset.shotRevisionId !== shotRevisionId && <p role="status" className="rounded border border-amber-800 p-2 text-xs text-amber-200">
                STALE · {copy('Output belongs to another shot revision')}
              </p>}
              {currentAsset && (
                <div className={canCompare ? 'review-compare grid grid-cols-2 gap-3 sm:grid-cols-[180px_180px_minmax(0,1fr)]' : 'grid grid-cols-1 gap-6 sm:grid-cols-[180px_1fr]'}>
                  {canCompare && <ReferenceAnchor references={references} compact />}
                  {/* 9:16 Keyframe Preview */}
                  <div className="flex min-w-0 flex-col items-center">
                    {canCompare && <div className="nle-media-heading w-full text-xs text-studio-300">{copy('Output preview')}</div>}
                    <div className="relative aspect-[9/16] w-full max-w-[min(180px,31dvh)] sm:max-w-[180px] overflow-hidden rounded-md border border-studio-800 bg-studio-900 shadow-inner">
                      <img
                        src={currentAsset.mediaUrl}
                        alt="Keyframe preview 9:16"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <span className="mt-2 text-[10px] font-mono text-studio-400">{copy('9:16 Vertical Keyframe')}</span>
                    {currentAsset.metadata.provenance === 'REPLAY_FIXTURE' && (
                      <div className="mt-2"><ExecutionModeBadge mode="REPLAY" /></div>
                    )}
                  </div>

                  {/* Metadata & Decision details */}
                  <div className={`${canCompare ? 'col-span-2 sm:col-span-1' : ''} min-w-0 space-y-3 text-sm`}>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-studio-400">{copy("Review status:")}</span>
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
                      {currentAsset.isSelected && (
                        <span className="rounded bg-studio-800 px-2 py-0.5 text-xs text-studio-300">
                          {copy("Selected for Video")}</span>
                      )}
                    </div>

                    {currentAsset.latestReviewReason && (
                      <div className="rounded bg-studio-900 p-2 text-xs text-studio-300">
                        <span className="font-semibold text-studio-400">{copy("Review note: ")}</span>
                        {currentAsset.latestReviewReason}
                      </div>
                    )}

                    <div className="space-y-1 text-xs text-studio-400 font-mono">
                      <p>
                        SHA-256:{' '}
                        <span className="text-studio-200">
                          {currentAsset.sha256Hash.slice(0, 16)}…{currentAsset.sha256Hash.slice(-8)}
                        </span>
                      </p>
                      <p>
                        {copy("File size:")}{' '}
                        <span className="text-studio-200">
                          {(Number(currentAsset.byteSize) / 1024).toFixed(1)} KB ({currentAsset.mimeType})
                        </span>
                      </p>
                      <p>
                        {copy("Reviews logged:")}{' '}
                        <span className="text-studio-200">{currentAsset.reviewCount}</span>
                      </p>
                      <p>
                        {copy("Attempt ID:")}{' '}
                        <span className="text-studio-200">{currentAsset.attemptId.slice(0, 8)}…</span>
                      </p>
                    </div>

                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="shrink-0 space-y-2 border-t border-studio-800 bg-studio-950 px-4 py-3 text-xs text-studio-400 sm:px-6">
          <div>
            {hasApprovedKeyframe ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400"><CheckIcon />{copy("Keyframe approved — video generation enabled")}</span>
            ) : keyframeRequirement === 'REQUIRED' ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300"><AlertTriangleIcon />{copy("Approval required before video generation")}</span>
            ) : (
              <span className="text-studio-400">{copy("Keyframe optional for this shot")}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!loading && currentAsset && (
              <>
                <Button
                  variant="default"
                  disabled={submitting}
                  onClick={() => void handleReview('APPROVED')}
                  className="h-11 flex-[1.35] px-3 sm:flex-none sm:px-4"
                >
                  {copy("Approve Keyframe")}</Button>
                <Button
                  variant="outline"
                  disabled={submitting}
                  onClick={() => {
                    setRejectError(null);
                    setRejectDialogOpen(true);
                  }}
                  className="h-11 flex-1 sm:flex-none border-rose-800 text-rose-300 hover:bg-rose-950/60"
                >
                  {copy("Reject…")}</Button>
              </>
            )}
            <Button variant="outline" onClick={onClose} className="ml-auto h-11 px-3">
              {copy("Done")}</Button>
          </div>
        </footer>
      </div>
      <ReasonDialog
        open={rejectDialogOpen}
        title={copy("Reject Keyframe")}
        description={copy("Rejecting records an immutable AssetReview entry and preserves all ledger attempt charges.")}
        confirmLabel={copy("Confirm Rejection")}
        tone="danger"
        requireReason
        maxReasonLength={ASSET_REVIEW_MAX_REASON_LENGTH}
        reasonLabel={copy("Rejection Reason (required)")}
        reasonPlaceholder={copy("State reason (e.g. character distortion, incorrect lighting, wrong wardrobe)...")}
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
