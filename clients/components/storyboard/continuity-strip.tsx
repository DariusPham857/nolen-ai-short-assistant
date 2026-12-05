'use client';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import type { ContinuityDiffRow } from '../../lib/gate1';
import { Button } from '../ui/button';

interface ContinuityStripProps {
  flatShotIndex: number;
  rows: ContinuityDiffRow[];
  disabled: boolean;
  onSyncFromPreviousEnd?: () => void;
}

/**
 * Displays N-1 end -> N start visual continuity comparison and a selective sync helper (UI-03)
 * that updates only `MISMATCH` fields while preserving `INTENDED_TRANSITION` and `WAIVED` entries.
 */
export function ContinuityStrip({
  flatShotIndex,
  rows,
  disabled,
  onSyncFromPreviousEnd,
}: ContinuityStripProps) {
  const { copy } = useWorkspaceLocale();
  if (flatShotIndex === 0) {
    return (
      <div
        data-testid="continuity-strip"
        className="rounded border border-studio-800 bg-studio-900/50 px-3 py-2 text-xs text-studio-400"
      >
        {copy("Opening Shot 1 · Establishes baseline location, lighting, and character state for Shot 2.")}</div>
    );
  }

  const mismatchCount = rows.filter(r => r.status === 'MISMATCH').length;
  const locationWillSync = rows.some(r => r.field === 'location' && r.status === 'MISMATCH');

  return (
    <section
      data-testid="continuity-strip"
      aria-label={copy(`Continuity comparison Shot ${flatShotIndex} to Shot ${flatShotIndex + 1}`)}
      className={`rounded-lg border p-3 text-xs space-y-2 ${
        mismatchCount > 0
          ? 'border-rose-900/70 bg-rose-950/15'
          : 'border-studio-800 bg-studio-900/50'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-studio-200">
          Shot {flatShotIndex} {copy(" End → Shot ")}{flatShotIndex + 1} {copy(" Start")}</span>
        <div className="flex items-center gap-2">
          <span
            className={`font-mono text-[10px] rounded border px-1.5 py-0.5 ${
              mismatchCount > 0
                ? 'border-rose-700/70 bg-rose-950/60 text-rose-300'
                : 'border-emerald-700/70 bg-emerald-950/60 text-emerald-300'
            }`}
          >
            {mismatchCount > 0 ? `${mismatchCount} MISMATCH` : 'ALIGNED'}
          </span>
          {onSyncFromPreviousEnd && mismatchCount > 0 && (
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={onSyncFromPreviousEnd}
              title={
                locationWillSync
                  ? copy("Syncs only MISMATCH fields; syncing Location also updates this shot’s location and end state.")
                  : copy("Syncs only MISMATCH fields; intended transitions and waivers are preserved.")
              }
              className="h-6 px-2 text-[11px]"
            >
              {copy("Sync mismatches from Shot ")}{flatShotIndex} {copy(" end")}</Button>
          )}
        </div>
      </div>

      {locationWillSync && (
        <p className="text-[11px] text-amber-300">
          {copy("Location mismatch: syncing will also change this shot’s location and end location to satisfy the shot-location invariant.")}</p>
      )}

      <div className="space-y-1">
        {rows.map(row => {
          const badgeClass =
            row.status === 'MATCH'
              ? 'border-emerald-800/70 bg-emerald-950/50 text-emerald-300'
              : row.status === 'INTENDED_TRANSITION' || row.status === 'WAIVED'
                ? 'border-amber-800/70 bg-amber-950/50 text-amber-300'
                : 'border-rose-800/70 bg-rose-950/50 text-rose-300';

          return (
            <div
              key={row.key}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-studio-800/80 bg-studio-950/70 px-2 py-1"
            >
              <div className="min-w-0">
                <span className="font-medium text-studio-300">{copy(row.label)}:</span>{' '}
                <span className="font-mono text-[11px] text-studio-400">
                  {row.previousValue} → {row.nextValue}
                </span>
                {row.detail && (
                  <p className="text-[10px] text-studio-500">{row.detail}</p>
                )}
              </div>
              <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] shrink-0 ${badgeClass}`}>
                {row.status}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
