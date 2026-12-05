'use client';
import { useWorkspaceLocale } from '../workstation/workspace-locale';

import { useId, useRef, useState } from 'react';
import type { ShotSpec, StoryContent } from '@nolen/contracts';
import type { ProductionLens, ShotMediaSummary } from '../../lib/production-stage';
import { Button } from '../ui/button';
import { ChevronDownIcon, ChevronRightIcon, FilmIcon, ImageIcon, LockIcon } from '../workstation/icons';
import { AssetReviewBadge, AttemptStateBadge } from '../workstation/state-badges';

export interface MatrixRowData {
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

interface ProductionMatrixProps {
  scenes: StoryContent['scenes'];
  rows: MatrixRowData[];
  activeRow: MatrixRowData;
  lens: ProductionLens;
  onSelect: (shotId: string, lens?: ProductionLens) => void;
  onGoToKeyframe: (shotId: string) => void;
  videoEstimate: (row: MatrixRowData) => { provider: string; amount: string; available: boolean };
}

const columns = 'md:grid md:grid-cols-[minmax(0,0.85fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_minmax(0,1.25fr)] md:gap-2';
const cell = 'min-w-0 rounded-md border p-2 text-left text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400';

/** Give keyboard focus and the selected cell separate, visible treatments. */
function cellTone(selected: boolean) {
  return selected ? 'border-cyan-400/50 bg-cyan-400/10' : 'border-studio-800 bg-studio-950/50 hover:border-studio-600';
}

/** Mount only inline images in the matrix. Video playback belongs to the Inspector. */
function MediaTile({ shot, kind, image, selected, status, onClick, children }: {
  shot: number;
  kind: 'Keyframe' | 'Video';
  image?: string | null;
  selected: boolean;
  status: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const Icon = kind === 'Keyframe' ? ImageIcon : FilmIcon;
  return (
    <button
      type="button"
      className={`${cell} ${cellTone(selected)} flex min-h-14 w-full items-center gap-2`}
      aria-label={`${kind} for Shot ${shot}: ${status}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      <span className="relative flex h-12 w-8 shrink-0 items-center justify-center overflow-hidden rounded bg-studio-900 text-studio-400">
        <Icon className="size-4" aria-hidden="true" />
        {image && (
          <img
            src={image}
            alt=""
            loading="lazy"
            decoding="async"
            onError={event => { event.currentTarget.hidden = true; }}
            key={image}
            className="absolute inset-0 size-full object-cover"
          />
        )}
      </span>
      <span className="min-w-0 space-y-1 [overflow-wrap:anywhere]">{children}</span>
    </button>
  );
}

/** Present the three work areas for one saved shot and send selections to the workstation. */
function ShotMatrixRow({ row, activeRow, lens, onSelect, onGoToKeyframe, videoEstimate }: Pick<
  ProductionMatrixProps, 'activeRow' | 'lens' | 'onSelect' | 'onGoToKeyframe' | 'videoEstimate'
> & { row: MatrixRowData }) {
  const { copy } = useWorkspaceLocale();
  const { media } = row;
  const shot = row.flatIndex + 1;
  const selected = row.shotId === activeRow.shotId;
  const continuity = row.continuityMismatchCount > 0 ? `${row.continuityMismatchCount} mismatch`
    : row.continuityWaivedCount > 0 ? `${row.continuityWaivedCount} waived` : 'Aligned';
  const tone = row.continuityMismatchCount > 0 ? 'text-rose-300'
    : row.continuityWaivedCount > 0 ? 'text-amber-300' : 'text-emerald-300';
  const keyframeReview = media.keyframeApproved ? 'APPROVED' : media.keyframePending ? 'PENDING_REVIEW' : null;
  const videoReview = media.videoApproved ? 'APPROVED' : media.videoPending ? 'PENDING_REVIEW' : null;
  const videoBlocked = !media.keyframeApproved;
  const estimate = videoEstimate(row);
  const keyframeStatus = [keyframeReview, media.latestKeyframeAttemptState].filter(Boolean).join(', ') || copy("No keyframe");
  const videoReadiness = estimate.available ? 'Ready to dispatch' : 'No active rate card';
  const videoStatus = [
    videoBlocked ? copy("Requires approved keyframe") : null,
    videoReview,
    media.latestVideoAttemptState,
  ].filter(Boolean).join(', ') || videoReadiness;

  return (
    <li data-testid={`matrix-row-${row.shotId}`} className={`${columns} space-y-2 p-2 md:space-y-0 ${selected ? 'bg-studio-800/50' : ''}`}>
      <button type="button" aria-label={`Shot ${shot}`} aria-pressed={selected}
        className={`${cell} ${cellTone(selected)} w-full md:self-start`} onClick={() => onSelect(row.shotId)}>
        <span className="block font-semibold text-studio-100">Shot {shot}</span>
        <span className="block break-words text-studio-400">{row.spec.durationSeconds}s · {row.spec.shotType}</span>
      </button>
      <button type="button" aria-label={copy(`Continuity for Shot ${shot}: ${continuity}`)}
        aria-pressed={selected && lens === 'continuity'} onClick={() => onSelect(row.shotId, 'continuity')}
        className={`${cell} ${cellTone(selected && lens === 'continuity')} w-full min-h-11 md:self-start`}>
        <span className="mr-2 text-studio-400 md:hidden">{copy("Continuity")}</span>
        <span className={tone}>{continuity}</span>
      </button>
      <div>
        <MediaTile shot={shot} kind="Keyframe" image={media.keyframeMediaUrl ?? media.pendingKeyframeMediaUrl}
          status={keyframeStatus}
          selected={selected && lens === 'keyframe'} onClick={() => onSelect(row.shotId, 'keyframe')}>
          <span className="block font-medium md:sr-only">Keyframe</span>
          {keyframeReview && <AssetReviewBadge attemptState="SUCCEEDED" decision={keyframeReview} />}
          {media.latestKeyframeAttemptState && <AttemptStateBadge state={media.latestKeyframeAttemptState} />}
          {!keyframeReview && !media.latestKeyframeAttemptState && <span className="block text-studio-400">{copy("No keyframe")}</span>}
        </MediaTile>
      </div>
      <div className="min-w-0 space-y-1">
        <MediaTile shot={shot} kind="Video"
          status={videoStatus}
          selected={selected && lens === 'video'} onClick={() => onSelect(row.shotId, 'video')}>
          <span className="block font-medium md:sr-only">Video</span>
          {videoReview && <AssetReviewBadge attemptState="SUCCEEDED" decision={videoReview} />}
          {media.latestVideoAttemptState && <AttemptStateBadge state={media.latestVideoAttemptState} />}
          {videoBlocked ? (
            <span className="flex items-start gap-1 text-amber-300">
              <LockIcon className="mt-0.5 size-3" aria-hidden="true" />
              {copy("Requires approved keyframe")}</span>
          ) : (
            <span className="block break-words text-studio-400">
              {!videoReview && !media.latestVideoAttemptState && <span className="block">{videoReadiness}</span>}
              <span className="block">{estimate.provider}</span>
              <span className={estimate.provider === 'LOCAL_PAN_ZOOM' ? 'font-mono text-emerald-300' : 'font-mono'}>{estimate.amount}</span>
            </span>
          )}
        </MediaTile>
        {videoBlocked && (
          <Button type="button" variant="outline" onClick={() => onGoToKeyframe(row.shotId)}
            className="h-11 border-amber-700/60 px-2 text-xs text-amber-300 md:h-7">
            {copy("Go to Keyframe")}</Button>
        )}
      </div>
    </li>
  );
}

/** Keep scene collapse local to the matrix and reveal a newly selected scene. */
export function ProductionMatrix({ scenes, rows, activeRow, lens, onSelect, onGoToKeyframe, videoEstimate }: ProductionMatrixProps) {
  const { copy } = useWorkspaceLocale();
  const prefix = useId();
  const headers = useRef(new Map<string, HTMLButtonElement>());
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [previousShotId, setPreviousShotId] = useState(activeRow.shotId);
  const groups = scenes.map((scene, index) => ({
    id: scene.id ?? scene.clientRef,
    title: scene.title,
    duration: scene.shots.reduce((sum, shot) => sum + shot.spec.durationSeconds, 0),
    rows: rows.filter(row => row.sceneIndex === index),
    count: scene.shots.length,
  }));
  const activeScene = groups[activeRow.sceneIndex];
  const visibleGroups = groups.filter(group => group.rows.length > 0);

  if (previousShotId !== activeRow.shotId) {
    setPreviousShotId(activeRow.shotId);
    if (collapsed.has(activeScene.id)) {
      const next = new Set(collapsed);
      next.delete(activeScene.id);
      setCollapsed(next);
    }
  }

  /** Expand a scene and bring its header into view. */
  function jumpToScene(id: string) {
    setCollapsed(current => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    const header = headers.current.get(id);
    header?.scrollIntoView({ block: 'nearest' });
    header?.focus({ preventScroll: true });
  }

  return (
    <div className={`min-w-0 gap-3 ${visibleGroups.length > 1 ? 'min-[1400px]:grid min-[1400px]:grid-cols-[9rem_minmax(0,1fr)]' : ''}`}>
      {visibleGroups.length > 1 && (
        <nav aria-label={copy("Production scenes")} className="mb-2 flex flex-wrap gap-1 min-[1400px]:mb-0 min-[1400px]:flex-col">
          {visibleGroups.map(group => (
            <Button key={group.id} variant="outline" type="button" onClick={() => jumpToScene(group.id)}
              aria-current={group.id === activeScene.id ? 'location' : undefined}
              className="h-auto min-h-11 justify-start gap-2 px-2 text-left text-xs whitespace-normal">
              <span className="min-w-0 break-words">{group.title}</span>
              <span className="ml-auto text-studio-400">{group.rows.length}</span>
            </Button>
          ))}
        </nav>
      )}
      <div className="min-w-0 rounded-lg border border-studio-800 bg-studio-900/40" data-testid="production-matrix">
        <div className={`${columns} hidden border-b border-studio-800 bg-studio-950/80 px-3 py-2 text-xs font-semibold text-studio-300 md:grid`}>
          <span>Shot</span><span>{copy("Continuity")}</span><span>Keyframe</span><span>Video</span>
        </div>
        {!activeScene.rows.some(row => row.shotId === activeRow.shotId) && (
          <p role="status" className="px-3 py-2 text-xs text-studio-400">
            Shot {activeRow.flatIndex + 1} {copy(" in the Inspector is outside this filter.")}</p>
        )}
        {visibleGroups.length === 0 && <p className="p-4 text-sm text-studio-400">{copy("No shots match the selected filter.")}</p>}
        {visibleGroups.map(group => {
          const open = !collapsed.has(group.id);
          const listId = `${prefix}-${group.id}`;
          const Icon = open ? ChevronDownIcon : ChevronRightIcon;
          return (
            <section key={group.id} className="border-b border-studio-800 last:border-b-0">
              <button type="button" aria-expanded={open} aria-controls={listId}
                ref={element => { if (element) headers.current.set(group.id, element); else headers.current.delete(group.id); }}
                onClick={() => setCollapsed(current => {
                  const next = new Set(current);
                  if (open) next.add(group.id); else next.delete(group.id);
                  return next;
                })}
                className="flex min-h-11 w-full items-center gap-2 bg-studio-900 px-3 py-2 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-400">
                <Icon className="size-4 text-studio-400" aria-hidden="true" />
                <span className="min-w-0 flex-1 break-words">{group.title}</span>
                <span className="text-xs text-studio-400">
                  {group.rows.length < group.count ? `${group.rows.length}/` : ''}{group.count} shots · {group.duration}s
                </span>
              </button>
              <ul id={listId} hidden={!open} className="divide-y divide-studio-800/80">
                {open && group.rows.map(row => (
                  <ShotMatrixRow key={row.shotId} row={row} activeRow={activeRow} lens={lens}
                    onSelect={onSelect} onGoToKeyframe={onGoToKeyframe} videoEstimate={videoEstimate} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
