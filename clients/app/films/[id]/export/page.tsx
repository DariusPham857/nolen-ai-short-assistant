'use client';

import { use } from 'react';
import { BudgetProvider } from '../../../../components/workstation/budget-context';
import { ExportWorkspace } from '../../../../components/workstation/export-workspace';

/** Open the film-scoped Producer export workspace. */
export default function ExportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <BudgetProvider key={id} filmId={id}>
      <ExportWorkspace filmId={id} />
    </BudgetProvider>
  );
}
