'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  normalizeFilm, usdToMicros, formatMicros, filmDtoSchema, proposalToStoryContentV2, storyDraftEnvelopeSchema,
  type CreateFilm, type QuickCreateResponse,
} from '@nolen/contracts';
import { Button } from './ui/button';
import { Navigation } from './navigation';
import { ReasonDialog } from './workstation/reason-dialog';
import { errorMessage } from '../lib/api';
import { storyStorageKey } from '../lib/story-storage';
import { QuickCreateChat, quickCreateStorageKey } from './quick-create-chat';

const storageKey='nolen-pending-film';
type StoryDraft = ReturnType<typeof storyDraftEnvelopeSchema.parse>;
type Pending = { key: string; payload: CreateFilm; storyDraft?: StoryDraft };
type AppliedProposal = { duration: number; draft: StoryDraft };
const initialFields = { title: '', brief: '', duration: '30', budget: '0.000000', style: '' };

/** Persist uncertainty before dispatch; only retry the same canonical request until resolved. */
export function CreateFilmForm() {
  const router=useRouter();
  const [pending,setPending]=useState<Pending|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [ready,setReady]=useState(false);
  const [storageBlocked,setStorageBlocked]=useState(false);
  const [fields, setFields] = useState(initialFields);
  const [mode, setMode] = useState<'quick' | 'detailed'>('quick');
  const [prepared, setPrepared] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [applied, setApplied] = useState<AppliedProposal | null>(null);
  const [confirmAction,setConfirmAction]=useState<'cancel-pending'|'discard-unreadable'|null>(null);
  useEffect(()=>{
    try { const stored=sessionStorage.getItem(storageKey);
      if(stored){const parsed:unknown=JSON.parse(stored);
        if(typeof parsed==='object'&&parsed!==null&&'key' in parsed&&typeof parsed.key==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parsed.key)&&'payload' in parsed){
          const payload = normalizeFilm(parsed.payload);
          const storyDraft = 'storyDraft' in parsed ? storyDraftEnvelopeSchema.parse(parsed.storyDraft) : undefined;
          setPending({ key: parsed.key, payload, storyDraft });
          if (storyDraft) setApplied({ duration: payload.durationTargetSeconds, draft: storyDraft });
          setFields({
            title: payload.title, brief: payload.brief, style: payload.styleNotes ?? '',
            duration: String(payload.durationTargetSeconds), budget: formatMicros(payload.budgetLimitUsdMicros),
          });
          setMode('detailed');
        }
        else {setStorageBlocked(true);setError('Stored create request could not be read. Cancel it before creating a new Film.');}
      }
    } catch {setStorageBlocked(true);setError('Pending request storage is unavailable or invalid. Resolve it before submitting.');}
    setReady(true);
  },[]);

  async function send(request:Pending) {
    setBusy(true);setError('');
    try {
      const response=await fetch('/api/films',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':request.key},body:JSON.stringify(request.payload),signal:AbortSignal.timeout(15000)});
      if (response.status === 201) {
        const film = filmDtoSchema.parse(await response.json());
        if (request.storyDraft) {
          // Keep the original create key until the Film ID and browser handoff are both recoverable.
          sessionStorage.setItem(`${storyStorageKey(film.id)}-draft`, JSON.stringify(request.storyDraft));
        }
        sessionStorage.removeItem(quickCreateStorageKey);
        sessionStorage.removeItem(storageKey);
        setPending(null);
        router.push(`/films/${film.id}/${request.storyDraft ? 'storyboard' : 'brief'}`);
        return;
      }
      if(response.status===401){router.push('/unlock?next=/films/new');return;}
      setError(await errorMessage(response));
      if(response.status>=400&&response.status<500){sessionStorage.removeItem(storageKey);setPending(null);}
    } catch {setError('Creation is not confirmed. Retry the saved request to avoid a duplicate Film.');}
    finally {setBusy(false);}
  }

  function editField(field: keyof typeof initialFields, value: string) {
    setFields(current => ({ ...current, [field]: value }));
    setError('');
  }

  /** The chat idea is also the manual brief until the producer applies a proposal. */
  const updateIdea = useCallback((brief: string) => {
    setFields(current => ({ ...current, brief }));
    setError('');
  }, []);

  /** Keep the local preview available for manually created Films. */
  function prepareDraft(idea: string) {
    const brief = idea.trim();
    if (!brief) {
      setError('Enter a film idea.');
      return;
    }
    const suggestedTitle = Array.from(brief.split(/\r?\n/, 1)[0]).slice(0, 80).join('').trim();
    setFields(current => ({ ...current, title: current.title.trim() ? current.title : suggestedTitle, brief }));
    setApplied(null);
    setPrepared(true);
    setError('');
  }

  /** Apply a proposal to the existing form and keep its storyboard as an unsaved draft. */
  function applyProposal(result: QuickCreateResponse) {
    const { proposal, findings, provenance } = result;
    setFields(current => ({
      ...current,
      title: proposal.title,
      brief: proposal.brief,
      duration: String(proposal.durationTargetSeconds),
      style: `Audience: ${proposal.audience}\nVisual style: ${proposal.visualStyle}`,
    }));
    setApplied({
      duration: proposal.durationTargetSeconds,
      draft: {
        draftVersion: 1,
        expectedStoryRevisionId: null,
        expectedStateVersion: 0,
        expectedFilmBasis: { brief: proposal.brief.trim(), durationTargetSeconds: proposal.durationTargetSeconds, aspectRatio: '9:16', styleNotes: `Audience: ${proposal.audience}\nVisual style: ${proposal.visualStyle}`.trim() },
        content: proposalToStoryContentV2(proposal.story),
        proposalMeta: { findings, provenance, findingsStale: false },
      },
    });
    setPrepared(false);
    setMode('detailed');
    setError('');
  }

  const durationChanged = applied !== null && applied.duration !== Number(fields.duration);

  /** Both modes use the same validation and durable retry identity. */
  function submitDraft() {
    if (!ready || busy || planning || storageBlocked || pending) return;
    if (durationChanged) {
      setError('Update the proposal in Quick Create to match the new film duration.');
      return;
    }
    setError('');
    let payload: CreateFilm;
    try {
      payload = normalizeFilm({
        title: fields.title, brief: fields.brief, styleNotes: fields.style,
        durationTargetSeconds: Number(fields.duration), budgetLimitUsdMicros: usdToMicros(fields.budget), aspectRatio: '9:16',
      });
    } catch {
      setError('Check all fields in Detailed setup. Budget must be within the supported limit, with up to six decimal places.');
      return;
    }
    const request: Pending = { key: crypto.randomUUID(), payload, storyDraft: applied?.draft };
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(request));
    } catch {
      setStorageBlocked(true);
      setError('Browser storage unavailable. Enable session storage to create a Film.');
      return;
    }
    setPending(request);
    void send(request);
  }

  return <><div className="flex flex-wrap justify-between gap-4 mb-10"><div><p className="text-xs uppercase tracking-widest text-studio-400 mb-2">Film / Brief</p><h1 className="text-2xl font-bold">Create Film</h1></div><Navigation/></div>
    {pending?<section className="border border-amber-700 bg-studio-900 rounded-lg p-6 space-y-4"><h2 className="font-semibold">Unconfirmed create request</h2><p className="text-sm text-studio-300">{pending.payload.title} · ${formatMicros(pending.payload.budgetLimitUsdMicros)}</p><p className="text-sm text-studio-400">A Film may already exist. Retry this request to retrieve the same Film.</p><div className="flex gap-3"><Button disabled={busy} onClick={()=>{void send(pending);}}>{busy?'Confirming…':'Retry saved request'}</Button><Button variant="outline" disabled={busy} onClick={()=>setConfirmAction('cancel-pending')}>Cancel saved request</Button></div></section>:
    <div className="glass-panel max-w-2xl space-y-6 p-6 sm:p-8">
      <div role="group" aria-label="Film setup mode" className="flex flex-wrap gap-2 border-b border-studio-800 pb-4">
        <Button type="button" variant="outline" disabled={planning} aria-pressed={mode === 'quick'}
          className="min-h-11 aria-pressed:border-amber-500 aria-pressed:bg-studio-900"
          onClick={() => setMode('quick')}>Quick Create</Button>
        <Button type="button" variant="outline" disabled={planning} aria-pressed={mode === 'detailed'}
          className="min-h-11 aria-pressed:border-amber-500 aria-pressed:bg-studio-900"
          onClick={() => setMode('detailed')}>Detailed setup</Button>
      </div>
      {mode === 'quick' ? (
        prepared ? (
            <section aria-label="Draft preview" className="space-y-4 rounded-lg border border-studio-800 bg-studio-900 p-4">
              <div>
                <p className="text-sm text-studio-400">Draft preview</p>
                <h2 className="break-words text-lg font-semibold">{fields.title || 'Untitled'}</h2>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm text-studio-300">{fields.brief}</p>
              <dl className="grid grid-cols-2 gap-3 border-t border-studio-800 pt-3 text-sm sm:grid-cols-3">
                <div><dt className="text-studio-400">Duration</dt><dd>{fields.duration || '–'} seconds</dd></div>
                <div className="min-w-0"><dt className="text-studio-400">Budget limit</dt><dd className="break-all">${fields.budget || '–'}</dd></div>
                <div><dt className="text-studio-400">Aspect ratio</dt><dd>9:16</dd></div>
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="min-h-11" disabled={!ready || busy || storageBlocked} onClick={submitDraft}>Create draft Film</Button>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => { setPrepared(false); setError(''); }}>Edit idea</Button>
              </div>
            </section>
        ) : (
          <QuickCreateChat initialIdea={fields.brief} busy={planning} setBusy={setPlanning}
            onIdeaChange={updateIdea}
            onUseProposal={applyProposal} onPrepareManual={prepareDraft} />
        )
      ) : (
        <form className="space-y-6" onSubmit={event => { event.preventDefault(); submitDraft(); }}>
          <div><label htmlFor="title">Film title</label><input id="title" name="title" required maxLength={255}
            value={fields.title} onChange={event => editField('title', event.target.value)}/></div>
          <div><label htmlFor="brief">Production brief</label><textarea id="brief" name="brief" required maxLength={10000} rows={6}
            value={fields.brief} onChange={event => editField('brief', event.target.value)}/></div>
          <div className="grid gap-5 sm:grid-cols-3">
            <div><label htmlFor="duration">Duration (seconds)</label><input id="duration" name="duration" type="number" min={30} max={60} step={1} required
              value={fields.duration} onChange={event => editField('duration', event.target.value)}/></div>
            <div><label htmlFor="budget">Budget limit (USD)</label><input id="budget" name="budget" inputMode="decimal" required
              value={fields.budget} onChange={event => editField('budget', event.target.value)}/></div>
            <div><label htmlFor="ratio">Aspect ratio</label><input id="ratio" value="9:16" readOnly/></div>
          </div>
          <div><label htmlFor="style">Audience / visual style (optional)</label><textarea id="style" name="style" maxLength={2000} rows={3}
            value={fields.style} onChange={event => editField('style', event.target.value)}/></div>
          {applied && <p role="status" className={durationChanged ? 'text-amber-300' : 'text-studio-400'}>
            {durationChanged ? 'Update the proposal in Quick Create to match the new film duration.'
              : 'The Gemini storyboard will open as an unsaved draft after Film creation.'}
          </p>}
          <Button type="submit" className="min-h-11" disabled={!ready || busy || storageBlocked || durationChanged}>Create draft Film</Button>
        </form>
      )}
    </div>}
    {error&&<p role="alert" aria-label="Create Film error" className="text-sm text-rose-300 mt-5">{error}</p>}
    {storageBlocked&&<Button variant="outline" onClick={()=>setConfirmAction('discard-unreadable')}>Discard unreadable pending request</Button>}
    <ReasonDialog
      open={confirmAction!==null}
      title={confirmAction==='cancel-pending'?'Cancel saved Film request':'Discard unreadable pending request'}
      description={confirmAction==='cancel-pending'?'A Film may already have been created on the server. Cancelling removes only the local retry record and does not delete any created Film.':'A Film may already exist on the server. Discard unreadable pending data from tab storage?'}
      confirmLabel="Confirm discard"
      tone="danger"
      onCancel={()=>setConfirmAction(null)}
      onConfirm={()=>{
        if(confirmAction==='cancel-pending'){
          sessionStorage.removeItem(storageKey);
          setPending(null);
          setError('');
        } else if(confirmAction==='discard-unreadable'){
          try {
            sessionStorage.removeItem(storageKey);
            setStorageBlocked(false);
            setError('');
          } catch {
            setError('Browser storage unavailable. Enable session storage to create a Film.');
          }
        }
        setConfirmAction(null);
      }}
    />
  </>;
}
