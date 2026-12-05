'use client';
import Link from 'next/link';
import { useWorkspaceLocale, WorkspaceLanguageSwitch } from './workspace-locale';
import { useEffect, useState } from 'react';
import { resolveStageBanner, stageLock, type LockCtx, type StageId } from '../../lib/stage-lock';
import { Navigation } from '../navigation';
import { PinnedBudgetBar } from './pinned-budget-bar';
import { ExecutionModeBadge } from './state-badges';
import { ChevronRightIcon, FilmIcon, LockIcon } from './icons';

interface StageDef {
  id: StageId;
  label: string;
  href?: string;
  available: boolean;
  onSelect?: () => void;
}

export interface FilmShellProps {
  filmId: string;
  title?: string;
  metaText?: string;
  activeStage: StageId;
  executionMode?: 'REPLAY' | 'LIVE';
  lockCtx?: LockCtx;
  onJumpToStage?: (stage: StageId) => void;
  children: React.ReactNode;
}

const LOADING_LOCK_CTX: LockCtx = {
  storyState: 'LOADING',
  shotsTotal: 0,
  shotsWithApprovedSelectedVideo: 0,
};

type StoryboardSummaryResponse = {
  active?: { state?: LockCtx['storyState'] } | null;
  revision?: {
    content?: {
      scenes?: Array<{ shots?: Array<{ id?: string }> }>;
    };
  } | null;
};

/** Persistent Film Workstation header: title, mode badge, clickable Pipeline Stepper, and PinnedBudgetBar. */
export function FilmShell({
  filmId,
  title,
  metaText,
  activeStage,
  executionMode,
  lockCtx,
  onJumpToStage,
  children,
}: FilmShellProps) {
  const { t , copy } = useWorkspaceLocale();
  const [inspectedStage, setInspectedStage] = useState<StageId | null>(null);
  const [fetchedLockCtx, setFetchedLockCtx] = useState<LockCtx | null>(null);

  useEffect(() => {
    setInspectedStage(null);
    setFetchedLockCtx(null);
  }, [filmId]);

  useEffect(() => {
    if (lockCtx !== undefined) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch(`/api/films/${filmId}/storyboard`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok || controller.signal.aborted) return;
        const data = (await res.json()) as StoryboardSummaryResponse;
        if (controller.signal.aborted) return;

        const storyState = data.active?.state ?? null;
        const shots = data.revision?.content?.scenes?.flatMap(s => s.shots ?? []) ?? [];

        // Immediately unlock/update Gate 1 state as soon as storyboard returns; do not wait for asset fetches.
        setFetchedLockCtx({
          storyState,
          shotsTotal: shots.length,
          shotsWithApprovedSelectedVideo: 0,
        });

        if (storyState === 'APPROVED' && shots.length > 0) {
          const validIds = shots.map(s => s.id).filter((id): id is string => Boolean(id));
          const results = await Promise.all(
            validIds.map(async shotId => {
              try {
                const aRes = await fetch(`/api/films/${filmId}/shots/${shotId}/assets`, {
                  cache: 'no-store',
                  signal: controller.signal,
                });
                if (!aRes.ok) return false;
                const assets = (await aRes.json()) as Array<{
                  kind: string;
                  latestReviewDecision: string | null;
                  isSelected: boolean;
                }>;
                return assets.some(
                  a => a.kind === 'VIDEO' && a.latestReviewDecision === 'APPROVED' && a.isSelected,
                );
              } catch {
                return false;
              }
            }),
          );
          const approvedVideos = results.filter(Boolean).length;
          if (!controller.signal.aborted) {
            setFetchedLockCtx(prev =>
              prev ? { ...prev, shotsWithApprovedSelectedVideo: approvedVideos } : prev,
            );
          }
        }
      } catch {
        // Non-blocking for shell header
      }
    })();
    return () => controller.abort();
  }, [filmId, lockCtx]);

  const effectiveLockCtx = lockCtx ?? fetchedLockCtx ?? LOADING_LOCK_CTX;

  const stages: StageDef[] = [
    { id: 'brief', label: '1. ' + t('brief'), href: `/films/${filmId}/brief`, available: true },
    { id: 'budget', label: '2. ' + t('budget'), href: `/films/${filmId}/budget`, available: true },
    {
      id: 'story',
      label: '3. ' + t('story'),
      href: onJumpToStage ? undefined : `/films/${filmId}/storyboard`,
      onSelect: onJumpToStage ? () => onJumpToStage('story') : undefined,
      available: true,
    },
    {
      id: 'production',
      label: '4. ' + t('production'),
      href: onJumpToStage ? undefined : `/films/${filmId}/storyboard#production`,
      onSelect: onJumpToStage ? () => onJumpToStage('production') : undefined,
      available: true,
    },
    { id: 'export', label: '5. ' + t('export'), href: `/films/${filmId}/export`, available: true },
    { id: 'costs', label: '6. ' + t('costs'), href: `/films/${filmId}/costs`, available: true },
  ];

  const inspectedDef = inspectedStage ? stages.find(s => s.id === inspectedStage) : undefined;
  const displayedLockNotice =
    inspectedStage && inspectedDef
      ? resolveStageBanner(inspectedStage, effectiveLockCtx, inspectedDef.available)
      : null;

  useEffect(() => {
    if (inspectedStage && !displayedLockNotice) {
      setInspectedStage(null);
    }
  }, [displayedLockNotice, inspectedStage]);

  function handleStageClick(stage: StageDef, lockReason: string | null) {
    if (!stage.available || lockReason) {
      setInspectedStage(stage.id);
      return;
    }

    setInspectedStage(null);
    if (stage.onSelect) {
      stage.onSelect();
    }
  }

  return (
    <div data-workstation-shell className="space-y-6">
      <header className="sticky top-0 z-20 -mx-2 border-b border-zinc-800 bg-zinc-950/95 px-2 py-3 backdrop-blur space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-100 truncate">
              <FilmIcon className="size-4 text-amber-400" />
              <span className="truncate">{title ?? t('filmWorkspace')}</span>
            </span>
            {metaText && <span className="font-mono text-xs text-zinc-400">{metaText}</span>}
            {executionMode && <ExecutionModeBadge mode={executionMode} />}
          </div>
          <div className="flex items-center gap-3"><WorkspaceLanguageSwitch /><Navigation /></div>
        </div>

        <nav aria-label={copy("Film pipeline")} data-testid="pipeline-stepper" className="flex flex-wrap items-center gap-1.5">
          {stages.map((stage, idx) => {
            const isActive = stage.id === activeStage;
            const lockReason = stageLock(stage.id, effectiveLockCtx);
            const isLocked = Boolean(lockReason) || !stage.available;
            const pillClass = isActive
              ? 'border-amber-500/80 bg-amber-500/15 text-amber-200 font-semibold'
              : isLocked
                ? 'border-zinc-800 bg-zinc-900/50 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-zinc-100';

            const content = (
              <>
                {isLocked && <LockIcon className="size-3.5 text-zinc-500" />}
                <span>{stage.label}</span>
              </>
            );

            return (
              <div key={stage.id} className="flex items-center gap-1.5">
                {stage.href && !lockReason && stage.available ? (
                  <Link
                    href={stage.href}
                    aria-current={isActive ? 'step' : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${pillClass}`}
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    type="button"
                    aria-current={isActive ? 'step' : undefined}
                    title={lockReason ? copy(lockReason) : (!stage.available ? copy("Upcoming stage") : undefined)}
                    onClick={() => handleStageClick(stage, lockReason)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${pillClass}`}
                  >
                    {content}
                  </button>
                )}
                {idx < stages.length - 1 && <ChevronRightIcon className="size-3.5 text-zinc-700" />}
              </div>
            );
          })}
        </nav>

        {displayedLockNotice && (
          <div
            data-testid="stage-lock-reason"
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-700/60 bg-amber-950/30 px-3 py-1.5 text-xs text-amber-200"
          >
            <span>{copy(displayedLockNotice.reason)}</span>
            <div className="flex items-center gap-2">
              {displayedLockNotice.blocker === 'story' &&
                (onJumpToStage ? (
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedStage(null);
                      onJumpToStage('story');
                    }}
                    className="font-medium text-amber-300 underline"
                  >
                    {copy("Go to Story & Bible")}</button>
                ) : (
                  <Link
                    href={`/films/${filmId}/storyboard`}
                    onClick={() => setInspectedStage(null)}
                    className="font-medium text-amber-300 underline"
                  >
                    {copy("Go to Story & Bible")}</Link>
                ))}
              {displayedLockNotice.blocker === 'production' &&
                (onJumpToStage ? (
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedStage(null);
                      onJumpToStage('production');
                    }}
                    className="font-medium text-amber-300 underline"
                  >
                    {copy("Go to Production")}</button>
                ) : (
                  <Link
                    href={`/films/${filmId}/storyboard#production`}
                    onClick={() => setInspectedStage(null)}
                    className="font-medium text-amber-300 underline"
                  >
                    {copy("Go to Production")}</Link>
                ))}
              <button
                type="button"
                onClick={() => setInspectedStage(null)}
                className="text-zinc-400 hover:text-zinc-200"
                aria-label={copy("Dismiss stage notice")}
              >
                {copy("Dismiss")}</button>
            </div>
          </div>
        )}

        <PinnedBudgetBar filmId={filmId} />
      </header>

      <div>{children}</div>
    </div>
  );
}
