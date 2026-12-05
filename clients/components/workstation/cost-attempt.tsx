'use client';
import { useWorkspaceLocale } from './workspace-locale';

import { useEffect, useState } from 'react';
import { attemptFinancialDtoSchema, type ledgerEventDtoSchema } from '@nolen/contracts';
import { formatSignedUsd } from '../../lib/format-usd';

type AttemptFinancial = ReturnType<typeof attemptFinancialDtoSchema.parse>;
export type CostLedgerEvent = ReturnType<typeof ledgerEventDtoSchema.parse>;

const eventLabels: Record<CostLedgerEvent['eventType'], string> = {
  RESERVATION_CREATED: 'Reservation created',
  CHARGE_POSTED: 'Charge posted',
  RESERVATION_RELEASED: 'Reservation released',
  CHARGE_CORRECTED: 'Charge corrected',
  RESERVATION_ADJUSTED: 'Reservation adjusted',
};

/** Read the selected attempt's current status independently of its immutable events. */
export function CostAttempt({ attemptId, filmId, events, onUnauthorized }: {
  attemptId: string;
  filmId: string;
  events: CostLedgerEvent[];
  onUnauthorized: () => void;
}) {
  const { copy } = useWorkspaceLocale();
  const [financial, setFinancial] = useState<AttemptFinancial | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/attempts/${attemptId}/financials`, { cache: 'no-store', signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          onUnauthorized();
          return;
        }
        if (!response.ok) throw new Error('Attempt financials unavailable');
        const parsed = attemptFinancialDtoSchema.parse(await response.json());
        if (controller.signal.aborted) return;
        if (parsed.filmId !== filmId || parsed.attemptId !== attemptId) throw new Error('Unexpected attempt identity');
        setFinancial(parsed);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => controller.abort();
  }, [attemptId, filmId, onUnauthorized]);

  return (
    <section aria-label={copy("Attempt ledger")} className="min-w-0 space-y-3 p-3 sm:p-4">
      <div>
        <h3 className="font-semibold text-studio-100">{copy("Attempt detail")}</h3>
        <p className="mt-1 break-all font-mono text-xs text-studio-400">{attemptId}</p>
      </div>
      <section aria-label={copy("Attempt financials")} className="text-sm">
        {financial ? (
          <dl className="grid grid-cols-2 gap-3 rounded border border-studio-800 bg-studio-950/60 p-3 sm:grid-cols-3">
            {[
              [copy("Attempt state"), financial.state],
              [copy("Billing status"), financial.billingStatus],
              [copy("Spent"), formatSignedUsd(financial.realizedUsdMicros)],
              [copy("Reserved"), formatSignedUsd(financial.reservationOpenUsdMicros)],
              [copy("Pending"), formatSignedUsd(financial.pendingLiabilityUsdMicros)],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-studio-400">{copy(label)}</dt>
                <dd className="break-words font-mono [overflow-wrap:anywhere] text-studio-100">{value}</dd>
              </div>
            ))}
          </dl>
        ) : error ? (
          <p role="status" className="text-studio-300">{copy("Attempt financials unavailable. Recorded ledger events are shown below.")}</p>
        ) : (
          <p role="status" className="text-studio-400">{copy("Loading attempt financials…")}</p>
        )}
      </section>
      <div role="region" aria-label={copy("Scrollable ledger events")} tabIndex={0}
        className="overflow-x-auto rounded border border-studio-800 focus-visible:outline-2 focus-visible:outline-lavender">
        <table className="w-full min-w-[36rem] text-left text-sm text-studio-300">
          <caption className="sr-only">{copy("Ledger events")}</caption>
          <thead className="bg-studio-950 text-xs text-studio-400">
            <tr>
              <th scope="col" className="px-3 py-2">{copy("Recorded at (UTC)")}</th>
              <th scope="col" className="px-3 py-2">{copy("Event")}</th>
              <th scope="col" className="px-3 py-2 text-right">{copy("Amount (USD)")}</th>
              <th scope="col" className="px-3 py-2">{copy("Billing status")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-studio-800">
            {events.map(event => (
              <tr key={event.id}>
                <td className="whitespace-nowrap px-3 py-2">
                  <time dateTime={event.createdAt} className="font-mono text-xs">{event.createdAt.slice(0, 19).replace('T', ' ')}</time>
                </td>
                <th scope="row" className="px-3 py-2 font-medium text-studio-100">{copy(eventLabels[event.eventType])}</th>
                <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-studio-100">{formatSignedUsd(event.amountUsdMicros)}</td>
                <td className="px-3 py-2 text-xs">{event.billingStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
