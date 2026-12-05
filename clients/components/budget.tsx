'use client';
import { WorkspaceError } from './workstation/workspace-error';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatMicros, moneyProjectionSchema, updateBudgetSchema, usdToMicros } from '@nolen/contracts';
import { Button } from './ui/button';
import { BudgetProvider, useBudget } from './workstation/budget-context';
import { FilmShell } from './workstation/film-shell';
import { readApiFailure, type WorkspaceErrorValue } from '../lib/api';
import { useWorkspaceLocale } from './workstation/workspace-locale';

function usd(value:string){return `${value.startsWith('-')?'-':''}$${formatMicros(value.startsWith('-')?value.slice(1):value)}`;}

function BudgetWorkspaceInner({filmId}:{filmId:string}){
  const router=useRouter();
  const { copy }=useWorkspaceLocale();
  const {snapshot:budget,error:budgetError,unauthorized,refresh,setSnapshotDirect}=useBudget();
  const [submitError,setSubmitError]=useState<WorkspaceErrorValue>('');const [busy,setBusy]=useState(false);

  useEffect(()=>{if(unauthorized){router.push(`/unlock?next=/films/${filmId}/budget`);}},[filmId,router,unauthorized]);

  if(!budget)return <div role="status"><WorkspaceError value={budgetError||'Loading budget…'} /></div>;
  const error=submitError||budgetError;
  const cards=[['Limit',budget.budgetLimitUsdMicros],['Spent',budget.actualSpentUsdMicros],['Reserved',budget.reservedOpenUsdMicros],['Pending',budget.pendingLiabilityUsdMicros],['Available',budget.availableUsdMicros]];
  return (
    <FilmShell filmId={filmId} activeStage="budget">
      <div className="flex justify-between flex-wrap gap-4 mb-8">
        <div><p className="text-xs uppercase tracking-widest text-studio-400">{copy('Financial Core · G2')}</p><h1 className="text-2xl font-bold">{copy('Budget status')}</h1></div>
        <Link href={`/films/${filmId}/storyboard`} className="self-start cinema-button button-primary rounded-full px-3 py-2 text-sm font-medium text-white hover:bg-blue-500">{copy('Next: Story & Bible →')}</Link>
      </div>
      {budget.warning&&<p role="status" className="border border-amber-600 rounded p-3 mb-5 text-amber-200">{copy('Budget exposure reached the 80% warning threshold.')}</p>}
      <div className="grid sm:grid-cols-5 gap-3 mb-8">{cards.map(([label,value])=><section key={label} className="border border-studio-700 rounded p-4"><h2 className="text-xs uppercase text-studio-400">{copy(label)}</h2><p className="font-mono mt-2">{usd(value)}</p></section>)}</div>
      <form className="glass-panel mx-auto w-full max-w-[640px] space-y-4 p-6" onSubmit={event=>{event.preventDefault();const formEl=event.currentTarget;setBusy(true);setSubmitError('');void(async()=>{try{const form=new FormData(formEl);const input=updateBudgetSchema.parse({budgetLimitUsdMicros:usdToMicros(String(form.get('limit'))),reason:form.get('reason'),expectedVersion:budget.version});const response=await fetch(`/api/films/${filmId}/budget`,{method:'PATCH',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(input)});if(!response.ok){setSubmitError(await readApiFailure(response));if(response.status===409)void refresh();return;}const updated=moneyProjectionSchema.parse(await response.json());setSnapshotDirect(updated);formEl.reset();}catch{setSubmitError('Enter an exact nonnegative USD limit and a reason.');}finally{setBusy(false);}})();}}>
        <h2 className="font-semibold">{copy('Change budget limit')}</h2><div><label htmlFor="limit">{copy('New limit (USD)')}</label><input id="limit" name="limit" inputMode="decimal" required defaultValue={formatMicros(budget.budgetLimitUsdMicros)}/></div><div><label htmlFor="reason">{copy('Audit reason')}</label><textarea id="reason" name="reason" required maxLength={1000} rows={3}/></div><Button type="submit" disabled={busy}>{copy(busy?'Saving…':'Update limit')}</Button>
      </form>{error&&<p role="alert" className="mx-auto mt-4 w-full max-w-[640px] text-rose-300"><WorkspaceError value={error} /></p>}
    </FilmShell>
  );
}

/** Exact budget projection; the browser never performs financial arithmetic. */
export function BudgetWorkspace({filmId}:{filmId:string}){
  return <BudgetProvider filmId={filmId}><BudgetWorkspaceInner filmId={filmId}/></BudgetProvider>;
}
