'use client';
import { WorkspaceError } from './workspace-error';
import { useWorkspaceLocale } from './workspace-locale';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ledgerEventDtoSchema, type MoneyProjection } from '@nolen/contracts';
import { readApiFailure, type WorkspaceErrorValue } from '../../lib/api';
import { formatSignedUsd } from '../../lib/format-usd';
import { Button } from '../ui/button';
import { useBudget } from './budget-context';
import { CostAttempt, type CostLedgerEvent } from './cost-attempt';
import { FilmShell } from './film-shell';

type LedgerState =
  | { status: 'loading' | 'unauthorized' }
  | { status: 'failed'; message: WorkspaceErrorValue }
  | { status: 'ready'; events: CostLedgerEvent[] };

/** Display the server's projection without adding pending liability to reserved funds. */
function CostOverview({ snapshot }: { snapshot: MoneyProjection }) {
  const { copy } = useWorkspaceLocale();
  const metrics = [
    [copy("Spent"), snapshot.actualSpentUsdMicros],
    [copy("Reserved"), snapshot.reservedOpenUsdMicros],
    [copy("Pending"), snapshot.pendingLiabilityUsdMicros],
    [copy("Available"), snapshot.availableUsdMicros],
    [copy("Limit"), snapshot.budgetLimitUsdMicros],
  ];
  return (
    <section aria-label={copy("Cost overview")} className="space-y-2">
      <h2 className="font-semibold text-studio-100">{copy("Cost overview")}</h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {metrics.map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-lg border border-studio-800 bg-studio-900 p-3">
            <dt className="text-xs text-studio-400">{copy(label)}</dt>
            <dd className="mt-1 break-words font-mono text-sm [overflow-wrap:anywhere] text-studio-100">{formatSignedUsd(value)}</dd>
          </div>
        ))}
      </dl>
      {snapshot.pendingLiabilityUsdMicros !== '0' && (
        <p className="text-xs text-amber-200">{copy("Pending liability is included in Reserved.")}</p>
      )}
    </section>
  );
}

/** Present the authorised cost projection and recorded ledger of one film. */
export function CostsWorkspace({ filmId }: { filmId: string }) {
  const { copy } = useWorkspaceLocale();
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
          const message = await readApiFailure(response);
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

  if (accessExpired) return <p role="status">{copy("Unlock to view film costs…")}</p>;
  if (loading || ledger.status === 'loading') return <FilmShell filmId={filmId} activeStage="costs"><p role="status">{copy("Loading film costs…")}</p></FilmShell>;

  const unavailable = ledger.status === 'failed' ? ledger.message : summaryError;
  if (unavailable) {
    return (
      <FilmShell filmId={filmId} activeStage="costs"><section aria-label={copy("Film costs")} className="space-y-3">
        <h1 className="text-2xl font-bold">{copy("Costs")}</h1>
        <p role="alert" className="text-rose-200"><WorkspaceError value={unavailable} /></p>
        <Button type="button" variant="outline" onClick={refreshCosts}>{copy("Retry loading costs")}</Button>
      </section></FilmShell>
    );
  }
  if (!snapshot || ledger.status !== 'ready') return <p role="status">{copy("Loading film costs…")}</p>;

  return (
    <FilmShell filmId={filmId} activeStage="costs">
      <section aria-label={copy("Film costs")} className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">{copy("Costs")}</h1>
          <Button type="button" variant="outline" onClick={refreshCosts}>{copy("Refresh costs")}</Button>
        </div>
        <CostOverview snapshot={snapshot} />
        <Link href={`/films/${filmId}/export`} className="inline-flex min-h-11 items-center text-sm text-amber-300 underline">{copy('Export & AI Usage Manifest')}</Link>
        <section aria-label={copy("Cost ledger")} className="min-w-0 space-y-2">
          <h2 className="font-semibold text-studio-100">{copy("Cost ledger by attempt")}</h2>
          {selected ? (
            <div className="grid min-w-0 gap-2 rounded-lg border border-studio-800 bg-studio-900/40 md:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)]">
              <ul aria-label={copy("Attempts with ledger events")} className="max-h-[32rem] space-y-1 overflow-y-auto border-b border-studio-800 p-3 md:border-b-0 md:border-r">
                {attempts.map(attemptId => (
                  <li key={attemptId}>
                    <Button type="button" variant="outline" aria-pressed={attemptId === selected} aria-label={copy(`Attempt ${attemptId}`)}
                      onClick={() => setSelectedId(attemptId)}
                      className={`h-auto min-h-11 w-full justify-between gap-2 px-2 text-left text-xs ${
                        attemptId === selected ? 'border-lavender/50 bg-lavender/10 text-studio-300' : ''
                      }`}>
                      <span className="font-mono">{attemptId.slice(0, 8)}</span>
                      <span>{groups.get(attemptId)?.length} {copy(" events")}</span>
                    </Button>
                  </li>
                ))}
              </ul>
              <CostAttempt key={selected} attemptId={selected} filmId={filmId}
                events={groups.get(selected) ?? []} onUnauthorized={handleUnauthorized} />
            </div>
          ) : (
            <p className="rounded-lg border border-studio-800 bg-studio-900/40 p-3 text-sm text-studio-300">
              {copy("No cost ledger events for this film. REPLAY attempts do not create billable ledger events.")}</p>
          )}
        </section>
      </section>
    </FilmShell>
  );
}
