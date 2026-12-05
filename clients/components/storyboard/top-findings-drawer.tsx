'use client';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import { useState } from 'react';
import type { Finding, Storyboard } from '@nolen/contracts';
import type { Gate1Result, GateFindingTargets, StoryEntityLink, StoryShotLink } from '../../lib/gate1';
import { Button } from '../ui/button';
import { AlertTriangleIcon, CheckCircleIcon, ChevronDownIcon, ChevronUpIcon } from '../workstation/icons';

interface TopFindingsDrawerProps {
  board: Storyboard | null;
  gate1: Gate1Result;
  disabled: boolean;
  dirty: boolean;
  historicalValidation: boolean;
  onWaiveFinding: (finding: Finding) => void;
  targetsByFingerprint: ReadonlyMap<string, GateFindingTargets>;
  onOpenShot: (target: StoryShotLink) => void;
  onOpenEntity: (target: StoryEntityLink) => void;
  shotInspectorId: string;
  entityIdPrefix: string;
}

/**
 * Collapsible top-level Gate 1 & continuity findings drawer (UI-03, UI-AT-05).
 * Open by default so validation evidence and `Waive finding` actions stay immediately visible.
 */
export function TopFindingsDrawer({
  board,
  gate1,
  disabled,
  dirty,
  historicalValidation,
  onWaiveFinding,
  targetsByFingerprint,
  onOpenShot,
  onOpenEntity,
  shotInspectorId,
  entityIdPrefix,
}: TopFindingsDrawerProps) {
  const { copy } = useWorkspaceLocale();
  const [open, setOpen] = useState(true);

  if (!board?.revision) return null;

  const findings = board.validation?.findings ?? [];
  const blockingFingerprints = new Set(gate1.blockingFindings.map(finding => finding.fingerprint));
  const orderedFindings = [
    ...gate1.blockingFindings,
    ...findings.filter(finding => !blockingFingerprints.has(finding.fingerprint)),
  ];
  const blockingCount = gate1.blockingFindings.length;
  const warningCount = gate1.warnings.length;
  const canWaiveInState = ['PLANNED', 'IN_REVIEW'].includes(board.active?.state ?? '');

  const borderTone =
    blockingCount > 0 || gate1.status === 'BLOCKED'
      ? 'border-rose-900/70 bg-studio-900/80'
      : warningCount > 0 || historicalValidation
        ? 'border-amber-800/60 bg-studio-900/70'
        : 'border-studio-800 bg-studio-900/60';

  return (
    <section
      data-testid="top-findings-drawer"
      aria-label={copy("Validation and Gate 1 readiness")}
      className={`rounded-lg border ${borderTone} p-3.5 space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          {blockingCount > 0 ? (
            <AlertTriangleIcon className="size-4 text-rose-400" />
          ) : warningCount > 0 ? (
            <AlertTriangleIcon className="size-4 text-amber-400" />
          ) : (
            <CheckCircleIcon className="size-4 text-emerald-400" />
          )}
          <h2 className="text-sm font-semibold text-studio-100">{copy("Validation & Gate 1 Readiness")}</h2>
          <span
            data-testid="gate1-status"
            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
              gate1.status === 'APPROVED'
                ? 'border-emerald-700/70 bg-emerald-950/60 text-emerald-300'
                : gate1.status === 'READY_TO_APPROVE'
                  ? 'border-amber-600/70 bg-amber-950/60 text-amber-200'
                  : gate1.status === 'BLOCKED'
                    ? 'border-rose-700/70 bg-rose-950/60 text-rose-300'
                    : 'border-studio-700 bg-studio-950 text-studio-300'
            }`}
          >
            {gate1.status}
          </span>
          {blockingCount > 0 && (
            <span className="font-mono text-xs text-rose-300">{blockingCount} {copy(" blocking")}</span>
          )}
          {warningCount > 0 && (
            <span className="font-mono text-xs text-amber-300">{warningCount} {copy(" warning(s)")}</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-1 rounded border border-studio-700 bg-studio-950 px-2.5 py-1 text-xs text-studio-300 hover:bg-studio-800"
        >
          <span>{open ? copy("Hide details") : copy("Show details")}</span>
          {open ? <ChevronUpIcon className="size-3.5" /> : <ChevronDownIcon className="size-3.5" />}
        </button>
      </div>

      {/* Compact computeGate1 checklist always visible */}
      <div data-testid="gate1-checklist" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {gate1.checklist.map(item => (
          <div
            key={item.id}
            className={`rounded border px-2.5 py-1.5 text-xs ${
              item.status === 'pass'
                ? 'border-emerald-900/60 bg-emerald-950/20 text-emerald-200'
                : item.status === 'warn'
                  ? 'border-amber-800/60 bg-amber-950/20 text-amber-200'
                  : 'border-rose-800/60 bg-rose-950/20 text-rose-200'
            }`}
          >
            <div className="flex items-center justify-between gap-1 font-medium">
              <span>{copy(item.label)}</span>
              <span className="font-mono text-[10px] uppercase">{item.status}</span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[11px] text-studio-300">{copy(item.detail)}</p>
          </div>
        ))}
      </div>

      {open && (
        <div className="space-y-2.5 border-t border-studio-800/80 pt-3 text-sm">
          {historicalValidation && (
            <p role="status" className="text-xs text-amber-300">
              {copy("Historical evidence uses ")}{board.validation?.ruleSetVersion}{copy("; current G1 requires")}{' '}
              {board.currentRuleSetVersion}{copy(". Create and approve a successor revision for current acceptance.")}</p>
          )}

          {findings.length === 0 && !historicalValidation && (
            <p className="text-xs text-emerald-300">
              {copy("No blocking findings under ")}{board.currentRuleSetVersion}.
            </p>
          )}

          {findings.length > 0 && blockingCount === 0 && !historicalValidation && (
            <p className="text-xs text-emerald-300">
              {copy("No blocking findings under ")}{board.currentRuleSetVersion}{copy(". Warnings below do not block Gate 1 approval.")}</p>
          )}

          {orderedFindings.map(f => {
            const waived = f.waivable && board.waivers.some(w => w.findingFingerprint === f.fingerprint);
            const { shot, entity } = targetsByFingerprint.get(f.fingerprint) ?? {};
            const entityName = entity && board.revision?.content.storyBible[entity.group].find(item => item.id === entity.id)?.name;
            return (
              <div
                key={f.fingerprint}
                data-testid="gate-finding"
                className="flex flex-wrap items-start justify-between gap-3 rounded border border-studio-800 bg-studio-950/80 px-3 py-2 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className={f.severity === 'ERROR' ? 'font-medium text-rose-300' : 'font-medium text-amber-300'}>
                    [{f.code}] {f.severity}: {f.message}
                  </p>
                  <p className="font-mono text-[11px] text-studio-500">{f.path}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {shot && (
                    <a href={`#${shotInspectorId}`} onClick={e => { e.preventDefault(); onOpenShot(shot); }}
                      className="inline-flex min-h-11 items-center rounded px-2 text-amber-300 underline focus-visible:outline-2">
                      {copy("Go to Shot ")}{shot.number}
                    </a>
                  )}
                  {entity && entityName && (
                    <a href={`#${entityIdPrefix}-${entity.group}-${entity.id}`} onClick={e => { e.preventDefault(); onOpenEntity(entity); }}
                      className="inline-flex min-h-11 items-center rounded px-2 text-amber-300 underline focus-visible:outline-2">
                      {copy("Go to ")}{entityName}
                    </a>
                  )}
                  {waived ? (
                    <span className="inline-flex items-center rounded border border-emerald-800/70 bg-emerald-950/60 px-2 py-0.5 text-[11px] text-emerald-300">
                      {copy("Waived with producer reason.")}</span>
                  ) : f.waivable ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={disabled || dirty || !canWaiveInState}
                      onClick={() => onWaiveFinding(f)}
                      className="h-7 px-2.5 text-xs"
                    >
                      {copy("Waive finding")}</Button>
                  ) : null}
                </div>
              </div>
            );
          })}

          {board.approval && (
            <p className={`text-xs ${historicalValidation ? 'text-amber-300' : 'text-emerald-300'}`}>
              {copy("Approval recorded for revision ")}{board.revision.revisionNo}.{' '}
              {historicalValidation
                ? copy("This remains historical audit evidence only.")
                : copy("Evidence is bound to this content, waiver set, and current ruleset.")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
