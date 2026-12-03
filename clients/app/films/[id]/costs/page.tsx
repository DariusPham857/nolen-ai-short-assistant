'use client';

import { use } from 'react';
import { BudgetProvider } from '../../../../components/workstation/budget-context';
import { CostsWorkspace } from '../../../../components/workstation/costs-workspace';

/** Open the film-scoped cost summary and attempt ledger. */
export default function CostsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <BudgetProvider key={id} filmId={id} source="costs/summary">
      <CostsWorkspace filmId={id} />
    </BudgetProvider>
  );
}
