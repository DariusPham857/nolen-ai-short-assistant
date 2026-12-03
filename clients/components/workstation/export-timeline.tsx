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
  let offset = 0;
  const rows = clips.map(clip => {
    const start = offset;
    offset += clip.durationSeconds;
    return { clip, start, end: offset };
  });
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
      <h2 className="font-medium text-zinc-100">Approved clips</h2>
      <p className="text-sm text-zinc-400">{durationSeconds}s · 9:16 · {executionMode}</p>
      <ol aria-label="Clip timeline" className="mt-2 divide-y divide-zinc-800">
        {rows.map(({ clip, start, end }, index) => (
          <li key={clip.shotId} className="grid gap-x-4 gap-y-1 py-2 text-sm sm:grid-cols-[1fr_auto_auto]">
            <span>Shot {index + 1} · {clip.durationSeconds}s</span>
            <span className="font-mono text-zinc-100">{timecode(start)} – {timecode(end)}</span>
            <span className="text-zinc-400">Approved · {clip.executionMode}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** List shot-level reasons returned by the server, in canonical story order. */
export function ExportBlockedShots({ blockers }: { blockers: ExportShotBlocker[] }) {
  if (blockers.length === 0) return null;
  return (
    <section className="rounded-lg border border-rose-900/70 bg-zinc-900/50 p-3">
      <h2 className="font-medium text-zinc-100">Blocked shots</h2>
      <ul aria-label="Blocked shots" className="mt-2 divide-y divide-zinc-800">
        {blockers.map(({ shotId, position, reason }) => (
          <li key={shotId} className="flex flex-wrap gap-x-4 gap-y-1 py-2 text-sm">
            <span className="break-all font-medium text-zinc-100">
              {position === undefined ? `Shot ${shotId}` : `Shot ${position + 1}`}
            </span>
            <span className="text-rose-200">{blockerLabels[reason] ?? 'Review this shot in Production'}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
