import type { ReactNode } from 'react';
import type { ShotSpec } from '@nolen/contracts';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import type { ShotMediaSummary } from '../../lib/production-stage';

/** Present shot intent, duration and available readiness evidence in storyboard order. */
export function StoryShotCard({ number, spec, media, blockers, selected, onSelect, actions }: {
  number: number;
  spec: ShotSpec;
  media?: ShotMediaSummary;
  blockers: number;
  selected: boolean;
  onSelect: () => void;
  actions: ReactNode;
}) {
  const { copy } = useWorkspaceLocale();
  return (
    <li className="relative">
      <button type="button" aria-pressed={selected} aria-label={`Shot ${number}`}
        onClick={onSelect}
        className={`block min-h-11 w-full space-y-1 rounded-md border p-2 pr-14 text-left focus-visible:outline-2 focus-visible:outline-cyan-400 ${
          selected ? 'border-cyan-400/50 bg-cyan-400/10' : 'border-studio-800 bg-studio-950/70 hover:border-studio-600'
        }`}>
        <span className="flex flex-wrap justify-between gap-x-2 text-xs text-studio-300">
          <span className="font-semibold text-studio-100">Shot {number}</span>
          <span>{spec.durationSeconds}s</span>
        </span>
        <span className="block break-words text-xs text-studio-400">{spec.camera.framing} · {spec.camera.movement}</span>
        <span className="line-clamp-2 break-words text-sm text-studio-200">{spec.prompt}</span>
        {blockers > 0 && <span className="block text-xs text-rose-300">{blockers} {copy(" blocking")}</span>}
        {(media?.keyframeApproved || media?.keyframePending) && (
          <span className="block text-xs text-studio-300">{media.keyframeApproved ? copy("Keyframe approved") : copy("Keyframe needs review")}</span>
        )}
        {(media?.videoApproved || media?.videoPending) && (
          <span className="block text-xs text-studio-300">{media.videoApproved ? copy("Video approved") : copy("Video needs review")}</span>
        )}
      </button>
      {actions}
    </li>
  );
}
