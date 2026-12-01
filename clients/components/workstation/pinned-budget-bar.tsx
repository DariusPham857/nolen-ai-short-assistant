'use client';
import Link from 'next/link';
import { formatMicros } from '@nolen/contracts';
import { computeBudgetSegments } from '../../lib/stage-lock';
import { useBudget } from './budget-context';
import { AlertTriangleIcon, WalletIcon } from './icons';

function formatSignedUsd(micros: string): string {
  const negative = micros.startsWith('-');
  const abs = negative ? micros.slice(1) : micros;
  return `${negative ? '-' : ''}$${formatMicros(abs)}`;
}

/** Pinned integer-micros budget bar across production workstation screens (DESIGN.md §4.1). */
export function PinnedBudgetBar({ filmId }: { filmId: string }) {
  const { snapshot, loading, error } = useBudget();

  if (loading && !snapshot) {
    return (
      <div
        data-testid="budget-bar"
        className="h-9 animate-pulse rounded border border-zinc-800 bg-zinc-900/70"
        aria-label="Loading budget projection"
      />
    );
  }

  if (!snapshot) {
    return (
      <div
        data-testid="budget-bar"
        className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs text-zinc-400"
      >
        <span className="inline-flex items-center gap-1.5">
          <WalletIcon className="size-3.5 text-zinc-500" />
          <span>{error || 'Budget snapshot unavailable'}</span>
        </span>
        <Link href={`/films/${filmId}/budget`} className="text-amber-300 hover:underline">
          Open budget
        </Link>
      </div>
    );
  }

  const seg = computeBudgetSegments(snapshot);

  return (
    <div
      data-testid="budget-bar"
      className={`rounded border px-3 py-2 text-xs space-y-1.5 ${
        seg.overBudget
          ? 'border-rose-700/80 bg-rose-950/30'
          : snapshot.warning
            ? 'border-amber-700/70 bg-amber-950/20'
            : 'border-zinc-800 bg-zinc-900/70'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-sans text-zinc-400">
            <WalletIcon className="size-3.5 text-zinc-400" />
            <span>Budget</span>
          </span>
          <span className="text-emerald-300">
            Spent {formatSignedUsd(snapshot.actualSpentUsdMicros)}
          </span>
          <span className="text-amber-300">
            Reserved {formatSignedUsd(snapshot.reservedOpenUsdMicros)}
          </span>
          {snapshot.pendingLiabilityUsdMicros !== '0' && (
            <span className="text-amber-200">
              Pending {formatSignedUsd(snapshot.pendingLiabilityUsdMicros)}
            </span>
          )}
          <span className={seg.overBudget ? 'text-rose-300 font-semibold' : 'text-zinc-300'}>
            Available {formatSignedUsd(snapshot.availableUsdMicros)}
          </span>
          <span className="text-zinc-500">
            Limit {formatSignedUsd(snapshot.budgetLimitUsdMicros)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {seg.overBudget ? (
            <Link
              href={`/films/${filmId}/budget`}
              className="inline-flex items-center gap-1 rounded border border-rose-600/80 bg-rose-950/80 px-2 py-0.5 font-medium text-rose-200 hover:bg-rose-900/60"
            >
              <AlertTriangleIcon className="size-3.5" />
              <span>Over budget ({formatSignedUsd(snapshot.headroomUsdMicros)}) · Increase Budget</span>
            </Link>
          ) : snapshot.warning ? (
            <Link
              href={`/films/${filmId}/budget`}
              className="inline-flex items-center gap-1 rounded border border-amber-600/70 bg-amber-950/70 px-2 py-0.5 text-amber-200 hover:bg-amber-900/50"
            >
              <AlertTriangleIcon className="size-3.5" />
              <span>80%+ committed · Adjust budget</span>
            </Link>
          ) : (
            <Link href={`/films/${filmId}/budget`} className="text-zinc-400 hover:text-amber-300 hover:underline">
              Adjust budget
            </Link>
          )}
        </div>
      </div>

      <div
        className="flex h-1.5 w-full overflow-hidden rounded-full bg-zinc-800"
        role="img"
        aria-label={`Budget bar: Spent ${formatSignedUsd(snapshot.actualSpentUsdMicros)}, Reserved ${formatSignedUsd(snapshot.reservedOpenUsdMicros)}, Available ${formatSignedUsd(snapshot.availableUsdMicros)}`}
      >
        {seg.spentPct > 0 && (
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${seg.spentPct}%` }} />
        )}
        {seg.reservedPct > 0 && (
          <div className="h-full bg-striped-amber transition-all" style={{ width: `${seg.reservedPct}%` }} />
        )}
        {seg.availablePct > 0 && (
          <div className="h-full bg-zinc-800 transition-all" style={{ width: `${seg.availablePct}%` }} />
        )}
      </div>
    </div>
  );
}
