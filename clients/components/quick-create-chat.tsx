'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  QUICK_CREATE_DEFAULT_MODEL, QUICK_CREATE_MODELS, quickCreateModelSchema,
  quickCreateModelsResponseSchema, quickCreateResponseSchema,
  type QuickCreateModel, type QuickCreateRequest, type QuickCreateResponse,
} from '@nolen/contracts';
import { errorMessage } from '../lib/api';
import { Button } from './ui/button';

export const quickCreateStorageKey = 'nolen-quick-create';
const modelLabels: Record<QuickCreateModel, string> = {
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite',
  'gemini-3.8-flash': 'Gemini 3.8 Flash',
  'gemini-4-hydrogen': 'Gemini 4 Hydrogen',
};

type ChatTurn = { request: string; title: string; model: QuickCreateModel };
type ChatDraft = {
  idea: string; message: string; model: QuickCreateModel;
  result: QuickCreateResponse | null; turns: ChatTurn[];
};
type Props = {
  initialIdea: string; busy: boolean; setBusy: (busy: boolean) => void;
  onIdeaChange: (idea: string) => void; onUseProposal: (result: QuickCreateResponse) => void;
  onPrepareManual: (idea: string) => void;
};

const fieldClass = 'w-full min-w-0 rounded-md border border-studio-700 bg-studio-950 px-3 py-2 text-sm text-studio-100 focus-visible:outline-2 focus-visible:outline-cyan-400';

/** Restore only validated proposals and compact turn summaries from this tab. */
function parseDraft(raw: string): ChatDraft {
  const draft = JSON.parse(raw) as ChatDraft;
  if (typeof draft.idea !== 'string' || typeof draft.message !== 'string' || !Array.isArray(draft.turns)) {
    throw new Error('Invalid Quick Create draft');
  }
  const turns = draft.turns.filter(turn => typeof turn?.request === 'string' && typeof turn.title === 'string'
    && quickCreateModelSchema.safeParse(turn.model).success);
  return {
    idea: draft.idea, message: draft.message, model: quickCreateModelSchema.parse(draft.model),
    result: draft.result === null ? null : quickCreateResponseSchema.parse(draft.result),
    turns,
  };
}

/** A single authenticated request returns every field needed to review or refine a proposal. */
export function QuickCreateChat({ initialIdea, busy, setBusy, onIdeaChange, onUseProposal, onPrepareManual }: Props) {
  const router = useRouter();
  const [ideaAtMount] = useState(initialIdea);
  const [draft, setDraft] = useState<ChatDraft>({
    idea: initialIdea, message: '', model: QUICK_CREATE_DEFAULT_MODEL, result: null, turns: [],
  });
  const [models, setModels] = useState<{ id: QuickCreateModel; enabled: boolean }[] | null>(null);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState('');

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(quickCreateStorageKey);
      if (raw) {
        const restored = parseDraft(raw);
        setDraft(restored);
        if (!ideaAtMount && restored.idea) onIdeaChange(restored.idea);
      }
    } catch {
      setStorageError('Quick Create could not restore the chat in this tab.');
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/quick-create/models', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error(await errorMessage(response));
        const { models } = quickCreateModelsResponseSchema.parse(await response.json());
        setModels(models);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setModels([]);
          setError(cause instanceof Error ? cause.message : 'Could not load Gemini models.');
        }
      }
    })();
    return () => controller.abort();
  }, [ideaAtMount, onIdeaChange]);

  const modelEnabled = models?.some(option => option.id === draft.model && option.enabled) ?? false;
  const message = draft.result ? draft.message : initialIdea;

  /** Keep the user's input and most recent complete proposal available after a reload. */
  function updateDraft(next: ChatDraft) {
    setDraft(next);
    try {
      sessionStorage.setItem(quickCreateStorageKey, JSON.stringify(next));
      setStorageError('');
    } catch {
      setStorageError('Quick Create could not save the chat in this tab.');
    }
  }

  /** Preserve the previous proposal and typed message on every unsuccessful request. */
  async function send() {
    const text = message.trim();
    if (busy || !modelEnabled || !text) return;
    const request: QuickCreateRequest = draft.result
      ? { action: 'refine', idea: draft.idea, instruction: text, model: draft.model, previousProposal: draft.result.proposal }
      : { action: 'generate', idea: text, model: draft.model };
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/quick-create/proposals', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      });
      if (response.status === 401) {
        router.push('/unlock?next=/films/new');
        return;
      }
      if (!response.ok) throw new Error(await errorMessage(response));
      const result = quickCreateResponseSchema.parse(await response.json());
      const turns = [...draft.turns, { request: text, title: result.proposal.title, model: result.provenance.model }].slice(-8);
      updateDraft({ ...draft, idea: request.idea, result, message: '', turns });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gemini could not prepare a proposal.');
    } finally {
      setBusy(false);
    }
  }

  const latest = draft.turns.at(-1);
  return <div className="space-y-5">
    {draft.turns.length > 1 && <details className="text-sm text-studio-400">
      <summary className="cursor-pointer">Earlier requests</summary>
      <ol className="mt-2 space-y-2 border-l border-studio-700 pl-3">
        {draft.turns.slice(0, -1).map((turn, index) => <li key={index} className="break-words">
          <p>{turn.request}</p>
          <p className="text-xs">{turn.title} · {modelLabels[turn.model]}</p>
        </li>)}
      </ol>
    </details>}
    {latest && <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-lg bg-studio-800 px-3 py-2 text-sm text-studio-100">
      {latest.request}
    </p>}
    {draft.result && <ProposalPreview result={draft.result} busy={busy} onUse={onUseProposal} />}
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); void send(); }}>
      <div>
        <label className="mb-2 block text-sm text-studio-200" htmlFor="film-idea">{draft.result ? 'Refine proposal' : 'Film idea'}</label>
        <textarea id="film-idea" className={fieldClass} rows={3} maxLength={draft.result ? 4000 : 10000}
          value={message} readOnly={busy}
          onChange={event => {
            const value = event.target.value;
            if (draft.result) updateDraft({ ...draft, message: value });
            else {
              updateDraft({ ...draft, idea: value });
              onIdeaChange(value);
            }
          }}
          placeholder={draft.result ? 'Keep the characters and set the scene at dusk.' : 'A quiet opening day at a takeaway coffee shop.'} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <label className="mb-1 block text-xs text-studio-400" htmlFor="quick-create-model">Gemini model</label>
          <select id="quick-create-model" className={fieldClass} value={draft.model}
            disabled={busy || models === null}
            onChange={event => updateDraft({ ...draft, model: quickCreateModelSchema.parse(event.target.value) })}>
            {QUICK_CREATE_MODELS.map(model => {
              const enabled = models?.some(option => option.id === model && option.enabled) ?? false;
              return <option key={model} value={model} disabled={!enabled}>
                {modelLabels[model]}{models && !enabled ? ' (unavailable)' : ''}
              </option>;
            })}
          </select>
        </div>
        <Button type="submit" className="min-h-11" disabled={busy || !modelEnabled || !message.trim()}>
          Send to Gemini
        </Button>
      </div>
      {!draft.result && <Button type="button" variant="outline" disabled={busy} onClick={() => onPrepareManual(message)}>
        Prepare draft
      </Button>}
      {busy && <p role="status" className="text-sm text-amber-300">Gemini is preparing your proposal…</p>}
      {models !== null && !models.some(option => option.enabled) && !error && (
        <p role="status" className="text-sm text-studio-400">Gemini is unavailable. You can still prepare a Film manually.</p>
      )}
      {error && <p role="alert" aria-label="Quick Create error" className="text-sm text-rose-300">{error}</p>}
      {storageError && <p role="status" className="text-sm text-amber-300">{storageError}</p>}
    </form>
  </div>;
}

/** Display creative content for review while leaving shot editing to Story & Bible. */
function ProposalPreview({ result, busy, onUse }: {
  result: QuickCreateResponse; busy: boolean; onUse: (result: QuickCreateResponse) => void;
}) {
  const { proposal, provenance, findings } = result;
  const { story } = proposal;
  const shotCount = story.scenes.reduce((count, scene) => count + scene.shots.length, 0);
  return <section aria-label="Gemini proposal" className="space-y-4 rounded-lg border border-studio-800 bg-studio-900 p-4 sm:p-5">
    <p className="text-xs text-studio-400">{modelLabels[provenance.model]}</p>
    <div>
      <h2 className="break-words text-lg font-semibold">{proposal.title}</h2>
      <p className="text-sm text-studio-400">{proposal.durationTargetSeconds}s · 9:16 · {story.scenes.length} {story.scenes.length === 1 ? 'scene' : 'scenes'} · {shotCount} shots</p>
    </div>
    <p className="whitespace-pre-wrap break-words text-sm text-studio-200">{proposal.brief}</p>
    <dl className="grid gap-3 break-words text-sm sm:grid-cols-2">
      <div className="min-w-0"><dt className="font-medium">Audience</dt><dd className="text-studio-400">{proposal.audience}</dd></div>
      <div className="min-w-0"><dt className="font-medium">Visual style</dt><dd className="text-studio-400">{proposal.visualStyle}</dd></div>
    </dl>
    <details className="border-t border-studio-800 pt-3 text-sm">
      <summary className="cursor-pointer font-medium">Script and Story Bible</summary>
      <p className="mt-3 whitespace-pre-wrap break-words text-studio-200">{story.script}</p>
      <p className="mt-3 break-words text-studio-400">{story.storyBible.narrative}</p>
      <dl className="mt-2 space-y-1">
        {Object.entries({
          Characters: story.storyBible.characters, Wardrobe: story.storyBible.wardrobes, Props: story.storyBible.props,
          Locations: story.storyBible.locations, 'Style references': story.storyBible.styleRefs,
        }).filter(([, entities]) => entities.length > 0).map(([label, entities]) => <div key={label} className="break-words">
          <dt className="font-medium">{label}</dt>
          {entities.map(entity => <dd key={entity.id} className="text-studio-400">{entity.name} · {entity.description}</dd>)}
        </div>)}
      </dl>
    </details>
    <details className="border-t border-studio-800 pt-3 text-sm">
      <summary className="cursor-pointer font-medium">Scenes and shots</summary>
      {story.scenes.map(scene => <div key={scene.clientRef} className="mt-3 break-words">
        <h3 className="font-medium">{scene.title}</h3>
        <ol className="ml-4 list-decimal space-y-2 text-studio-300">
          {scene.shots.map(shot => <li key={shot.clientRef}>
            <span className="text-studio-400">{shot.spec.durationSeconds}s · {shot.spec.camera.angle} · {shot.spec.camera.framing} · {shot.spec.camera.movement}</span>
            <p>{shot.spec.prompt}</p>
          </li>)}
        </ol>
      </div>)}
    </details>
    {findings.length > 0 && <p className="text-sm text-amber-300">{findings.length} continuity finding(s) to review in Story &amp; Bible.</p>}
    <Button type="button" className="min-h-11" disabled={busy} onClick={() => onUse(result)}>Use proposal</Button>
  </section>;
}
