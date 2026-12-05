'use client';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import type { EditImpactResult } from '../../lib/gate1';
import { GitBranchIcon } from '../workstation/icons';

interface ImpactPreviewBannerProps {
  impact: EditImpactResult;
  currentRevisionNo?: number | null;
}

/** Shows which shots, deletions, reorderings, and approved media are impacted by saving local edits (UI-03). */
export function ImpactPreviewBanner({ impact, currentRevisionNo }: ImpactPreviewBannerProps) {
  const { copy } = useWorkspaceLocale();
  if (!impact.hasChanges) return null;

  const nextRevisionNo = (currentRevisionNo ?? 0) + 1;

  return (
    <section
      data-testid="impact-preview-banner"
      aria-label={copy("Edit impact preview")}
      className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-1.5 ${
        impact.willForkApprovedRevision
          ? 'border-amber-700/80 bg-amber-950/25 text-amber-100'
          : 'border-studio-700 bg-studio-900/70 text-studio-200'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <GitBranchIcon className={`size-4 ${impact.willForkApprovedRevision ? 'text-amber-400' : 'text-studio-400'}`} />
          <span>
            {copy("Impact Preview · Saving creates Revision ")}{nextRevisionNo} (DRAFT)
          </span>
        </span>
        <span className="font-mono text-[11px] text-studio-300">
          {impact.affectedShots.length} {copy(" spec/Bible affected · ")}{impact.removedShots.length} {copy(" removed ·")}{' '}
          {impact.reorderedShots.length} {copy(" reordered · ")}{impact.unaffectedCount} {copy(" ShotRevision(s) reused")}</span>
      </div>

      {impact.willForkApprovedRevision && (
        <p className="text-amber-300">
          {copy("Active revision is APPROVED. Saving forks a new DRAFT revision and requires Gate 1 re-approval.")}{impact.approvedMediaAffectedCount > 0 && (
            <span>
              {' '}
              {impact.approvedMediaAffectedCount} {copy(" affected or removed shot(s) carry approved keyframe/video assets.")}</span>
          )}
        </p>
      )}

      {impact.reorderedShots.length > 0 && (
        <p className="text-studio-300">
          {copy("Order/scene changed for ")}{impact.reorderedShots.length} {copy(" shot(s) (")}{impact.reorderedShots.map(r => `${r.fromLabel} → ${r.toLabel}`).join(', ')}{copy(") — existing ShotRevisions can be reused, while saving creates a new DRAFT revision and re-checks adjacent continuity.")}</p>
      )}

      {(impact.affectedShots.length > 0 || impact.removedShots.length > 0) && (
        <ul className="flex flex-wrap gap-1.5 pt-0.5">
          {impact.affectedShots.map((item, idx) => (
            <li
              key={`mod-${item.shotId ?? item.label}-${idx}`}
              className="rounded border border-studio-700/80 bg-studio-950/80 px-2 py-0.5 font-mono text-[11px] text-studio-300"
            >
              {item.label}: {item.reasons.map(reason => copy(reason)).join(', ')}
              {item.hasApprovedMedia ? ' (has approved media)' : ''}
            </li>
          ))}
          {impact.removedShots.map((item, idx) => (
            <li
              key={`rem-${item.shotId ?? item.label}-${idx}`}
              className="rounded border border-rose-800/80 bg-rose-950/50 px-2 py-0.5 font-mono text-[11px] text-rose-200"
            >
              {item.label}: {item.reasons.map(reason => copy(reason)).join(', ')}
              {item.hasApprovedMedia ? ' (had approved media)' : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
