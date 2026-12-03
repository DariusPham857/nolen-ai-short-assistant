'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ledgerEventDtoSchema, type MoneyProjection } from '@nolen/contracts';
import { errorMessage } from '../../lib/api';
import { formatSignedUsd } from '../../lib/format-usd';
import { Button } from '../ui/button';
import { useBudget } from './budget-context';
import { CostAttempt, type CostLedgerEvent } from './cost-attempt';
import { FilmShell } from './film-shell';

type LedgerState =
  | { status: 'loading' | 'unauthorized' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; events: CostLedgerEvent[] };

/** Display the server's projection without adding pending liability to reserved funds. */
function CostOverview({ snapshot }: { snapshot: MoneyProjection }) {
  const metrics = [
    ['Spent', snapshot.actualSpentUsdMicros],
    ['Reserved', snapshot.reservedOpenUsdMicros],
    ['Pending', snapshot.pendingLiabilityUsdMicros],
    ['Available', snapshot.availableUsdMicros],
    ['Limit', snapshot.budgetLimitUsdMicros],
  ];
  return (
    <section aria-label="Cost overview" className="space-y-2">
      <h2 className="font-semibold text-zinc-100">Cost overview</h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {metrics.map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-lg border border-zinc-800 bg-zinc-900 p-3">
            <dt className="text-xs text-zinc-400">{label}</dt>
            <dd className="mt-1 break-words font-mono text-sm [overflow-wrap:anywhere] text-zinc-100">{formatSignedUsd(value)}</dd>
          </div>
        ))}
      </dl>
      {snapshot.pendingLiabilityUsdMicros !== '0' && (
        <p className="text-xs text-amber-200">Pending liability is included in Reserved.</p>
      )}
    </section>
  );
}

/** Present the authorised cost projection and recorded ledger of one film. */
export function CostsWorkspace({ filmId }: { filmId: string }) {
  const router = useRouter();
  const { snapshot, loading, error: summaryError, unauthorized, refresh } = useBudget();
  const [ledger, setLedger] = useState<LedgerState>({ status: 'loading' });
  const [reload, setReload] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const accessExpired = unauthorized || ledger.status === 'unauthorized';
  const handleUnauthorized = useCallback(() => setLedger({ status: 'unauthorized' }), []);

  useEffect(() => {
    if (accessExpired) router.replace(`/unlock?next=/films/${filmId}/costs`);
  }, [accessExpired, filmId, router]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/films/${filmId}/costs/ledger`, { cache: 'no-store', signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          handleUnauthorized();
          return;
        }
        if (!response.ok) {
          const message = await errorMessage(response);
          if (!controller.signal.aborted) setLedger({ status: 'failed', message });
          return;
        }
        const events = ledgerEventDtoSchema.array().parse(await response.json());
        if (!controller.signal.aborted) setLedger({ status: 'ready', events });
      } catch {
        if (!controller.signal.aborted) setLedger({ status: 'failed', message: 'Unable to load cost ledger.' });
      }
    })();
    return () => controller.abort();
  }, [filmId, reload, handleUnauthorized]);

  const groups = useMemo(() => {
    const byAttempt = new Map<string, CostLedgerEvent[]>();
    if (ledger.status === 'ready') {
      for (const event of ledger.events) {
        const events = byAttempt.get(event.attemptId);
        if (events) events.push(event);
        else byAttempt.set(event.attemptId, [event]);
      }
    }
    return byAttempt;
  }, [ledger]);
  const attempts = [...groups.keys()].reverse();
  const selected = selectedId && groups.has(selectedId) ? selectedId : attempts[0];

  /** Refresh the shared projection and ledger before showing the workspace again. */
  function refreshCosts() {
    setLedger({ status: 'loading' });
    setReload(count => count + 1);
    void refresh();
  }

  if (accessExpired) return <p role="status">Unlock to view film costs…</p>;
  if (loading || ledger.status === 'loading') return <p role="status">Loading film costs…</p>;

  const unavailable = ledger.status === 'failed' ? ledger.message : summaryError;
  if (unavailable) {
    return (
      <section aria-label="Film costs" className="space-y-3">
        <h1 className="text-2xl font-bold">Costs</h1>
        <p role="alert" className="text-rose-200">{unavailable}</p>
        <Button type="button" variant="outline" onClick={refreshCosts}>Retry loading costs</Button>
      </section>
    );
  }
  if (!snapshot || ledger.status !== 'ready') return <p role="status">Loading film costs…</p>;

  return (
    <FilmShell filmId={filmId} activeStage="costs">
      <section aria-label="Film costs" className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">Costs</h1>
          <Button type="button" variant="outline" onClick={refreshCosts}>Refresh costs</Button>
        </div>
        <CostOverview snapshot={snapshot} />
        <section aria-label="Cost ledger" className="min-w-0 space-y-2">
          <h2 className="font-semibold text-zinc-100">Cost ledger by attempt</h2>
          {selected ? (
            <div className="grid min-w-0 gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 md:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)]">
              <ul aria-label="Attempts with ledger events" className="space-y-1 border-b border-zinc-800 p-3 md:border-b-0 md:border-r">
                {attempts.map(attemptId => (
                  <li key={attemptId}>
                    <Button type="button" variant="outline" aria-pressed={attemptId === selected} aria-label={`Attempt ${attemptId}`}
                      onClick={() => setSelectedId(attemptId)}
                      className={`h-auto min-h-11 w-full justify-between gap-2 px-2 text-left text-xs ${
                        attemptId === selected ? 'border-amber-700 bg-amber-500/10 text-amber-200' : ''
                      }`}>
                      <span className="font-mono">{attemptId.slice(0, 8)}</span>
                      <span>{groups.get(attemptId)?.length} events</span>
                    </Button>
                  </li>
                ))}
              </ul>
              <CostAttempt key={selected} attemptId={selected} filmId={filmId}
                events={groups.get(selected) ?? []} onUnauthorized={handleUnauthorized} />
            </div>
          ) : (
            <p className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-sm text-zinc-300">
              No cost ledger events for this film. REPLAY attempts do not create billable ledger events.
            </p>
          )}
        </section>
      </section>
    </FilmShell>
  );
}
