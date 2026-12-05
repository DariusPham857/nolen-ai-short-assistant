'use client';
import { WorkspaceError } from './workspace-error';
import { useWorkspaceLocale } from './workspace-locale';
import Link from 'next/link';
import { formatSignedUsd } from '../../lib/format-usd';
import { computeBudgetSegments } from '../../lib/stage-lock';
import { useBudget } from './budget-context';
import { AlertTriangleIcon, WalletIcon } from './icons';

/** Pinned integer-micros budget bar across production workstation screens (DESIGN.md §4.1). */
export function PinnedBudgetBar({ filmId }: { filmId: string }) {
  const { copy } = useWorkspaceLocale();
  const { snapshot, loading, error } = useBudget();

  if (loading && !snapshot) {
    return (
      <div
        data-testid="budget-bar"
        className="h-9 animate-pulse rounded border border-studio-800 bg-studio-900/70"
        aria-label={copy("Loading budget projection")}
      />
    );
  }

  if (!snapshot) {
    return (
      <div
        data-testid="budget-bar"
        className="flex items-center justify-between rounded border border-studio-800 bg-studio-900/60 px-3 py-1.5 text-xs text-studio-400"
      >
        <span className="inline-flex items-center gap-1.5">
          <WalletIcon className="size-3.5 text-studio-500" />
          <span><WorkspaceError value={error || copy("Budget snapshot unavailable")} /></span>
        </span>
        <Link href={`/films/${filmId}/budget`} className="text-amber-300 hover:underline">
          {copy("Open budget")}</Link>
      </div>
    );
  }

  const seg = computeBudgetSegments(snapshot);

  return (
    <div
      data-testid="budget-bar"
      className={`budget-projection border px-3 py-2 text-xs space-y-1.5 ${
        seg.overBudget
          ? 'border-rose-700/80 bg-rose-950/30'
          : snapshot.warning
            ? 'border-amber-700/70 bg-amber-950/20'
            : 'border-studio-800 bg-studio-900/70'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-sans text-studio-400">
            <WalletIcon className="size-3.5 text-studio-400" />
            <span>{copy("Budget")}</span>
          </span>
          <span className="text-emerald-300">
            {copy("Spent ")}{formatSignedUsd(snapshot.actualSpentUsdMicros)}
          </span>
          <span className="text-amber-300">
            {copy("Reserved ")}{formatSignedUsd(snapshot.reservedOpenUsdMicros)}
          </span>
          <span className="text-amber-200">
            {copy("Pending ")}{formatSignedUsd(snapshot.pendingLiabilityUsdMicros)}
          </span>
          <span className={seg.overBudget ? 'text-rose-300 font-semibold' : 'text-studio-300'}>
            {copy("Available ")}{formatSignedUsd(snapshot.availableUsdMicros)}
          </span>
          <span className="text-studio-500">
            {copy("Limit ")}{formatSignedUsd(snapshot.budgetLimitUsdMicros)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {seg.overBudget ? (
            <Link
              href={`/films/${filmId}/budget`}
              className="inline-flex items-center gap-1 rounded border border-rose-600/80 bg-rose-950/80 px-2 py-0.5 font-medium text-rose-200 hover:bg-rose-900/60"
            >
              <AlertTriangleIcon className="size-3.5" />
              <span>{copy("Over budget (")}{formatSignedUsd(snapshot.headroomUsdMicros)}{copy(") · Increase Budget")}</span>
            </Link>
          ) : snapshot.warning ? (
            <Link
              href={`/films/${filmId}/budget`}
              className="inline-flex items-center gap-1 rounded border border-amber-600/70 bg-amber-950/70 px-2 py-0.5 text-amber-200 hover:bg-amber-900/50"
            >
              <AlertTriangleIcon className="size-3.5" />
              <span>{copy("80%+ committed · Adjust budget")}</span>
            </Link>
          ) : (
            <Link href={`/films/${filmId}/budget`} className="text-studio-400 hover:text-studio-300 hover:underline">
              {copy("Adjust budget")}</Link>
          )}
        </div>
      </div>

      <div
        className="flex h-1.5 w-full overflow-hidden rounded-full bg-studio-800"
        role="img"
        aria-label={`${copy('Budget')}: ${copy('Spent')} ${formatSignedUsd(snapshot.actualSpentUsdMicros)}, ${copy('Reserved')} ${formatSignedUsd(snapshot.reservedOpenUsdMicros)}, ${copy('Pending')} ${formatSignedUsd(snapshot.pendingLiabilityUsdMicros)}, ${copy('Available')} ${formatSignedUsd(snapshot.availableUsdMicros)}`}
      >
        {seg.spentPct > 0 && (
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${seg.spentPct}%` }} />
        )}
        {seg.reservedPct > 0 && (
          <div className="h-full bg-striped-amber transition-all" style={{ width: `${seg.reservedPct}%` }} />
        )}
        {seg.availablePct > 0 && (
          <div className="h-full bg-studio-800 transition-all" style={{ width: `${seg.availablePct}%` }} />
        )}
      </div>
    </div>
  );
}
