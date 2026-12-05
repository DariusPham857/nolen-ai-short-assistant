'use client';
import Link from 'next/link';
import { useWorkspaceLocale } from './workspace-locale';
export type ExportTimelineClip = {
  shotId: string;
  durationSeconds: number;
  executionMode: 'LIVE' | 'REPLAY';
};
export type ExportShotBlocker = { shotId: string; position?: number; reason: string };

const blockerLabels: Readonly<Record<string, string>> = {
  MISSING_SELECTION: 'Select an approved video',
  SHOT_REVISION_MISMATCH: 'Select a video for the current shot revision',
  PENDING_REVIEW: 'Selected video still needs approval',
  REJECTED: 'Selected video was rejected',
  UNVERIFIED_VIDEO: 'Selected video could not be verified',
};

/** Format a whole-second offset from the start of the exported timeline. */
function timecode(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Read clip order and durations from the preview that the Producer will confirm. */
export function ExportTimeline({ clips, durationSeconds, executionMode }: {
  clips: ExportTimelineClip[];
  durationSeconds: number;
  executionMode: ExportTimelineClip['executionMode'];
}) {
  const { copy } = useWorkspaceLocale();
  let offset = 0;
  const rows = clips.map(clip => {
    const start = offset;
    offset += clip.durationSeconds;
    return { clip, start, end: offset };
  });
  return (
    <section className="rounded-lg border border-studio-800 bg-studio-900/50 p-3">
      <h2 className="font-medium text-studio-100">{copy("Approved clips")}</h2>
      <p className="text-sm text-studio-400">{durationSeconds}s · 9:16 · {executionMode}</p>
      <ol aria-label={copy("Clip timeline")} className="mt-2 divide-y divide-studio-800">
        {rows.map(({ clip, start, end }, index) => (
          <li key={clip.shotId} className="grid gap-x-4 gap-y-1 py-2 text-sm sm:grid-cols-[1fr_auto_auto]">
            <span>Shot {index + 1} · {clip.durationSeconds}s</span>
            <span className="font-mono text-studio-100">{timecode(start)} – {timecode(end)}</span>
            <span className="text-studio-400">{copy("Approved · ")}{clip.executionMode}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** List shot-level reasons returned by the server, in canonical story order. */
export function ExportBlockedShots({ blockers, filmId }: { blockers: ExportShotBlocker[]; filmId: string }) {
  const { copy } = useWorkspaceLocale();
  if (blockers.length === 0) return null;
  return (
    <section className="rounded-lg border border-rose-900/70 bg-studio-900/50 p-3">
      <h2 className="font-medium text-studio-100">{copy("Blocked shots")}</h2>
      <ul aria-label={copy("Blocked shots")} className="mt-2 divide-y divide-studio-800">
        {blockers.map(({ shotId, position, reason }) => (
          <li key={shotId} className="flex flex-wrap gap-x-4 gap-y-1 py-2 text-sm">
            <Link href={`/films/${filmId}/storyboard?shotId=${encodeURIComponent(shotId)}#production`} className="break-all font-medium text-amber-300 underline">
              {position === undefined ? `Shot ${shotId}` : `Shot ${position + 1}`}
            </Link>
            <span className="text-rose-200">{copy(blockerLabels[reason] ?? 'Review this shot in Production')}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
