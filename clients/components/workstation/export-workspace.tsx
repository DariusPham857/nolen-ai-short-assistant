'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../ui/button';
import { ExportBlockedShots, ExportTimeline, type ExportShotBlocker, type ExportTimelineClip } from './export-timeline';
import { FilmShell } from './film-shell';

type Job = {
  id: string;
  executionMode: 'LIVE' | 'REPLAY';
  state: 'QUEUED' | 'SUCCEEDED' | 'FAILED';
  settings: { voiceover: { source: string; license: string }; music: { source: string; license: string } };
  selectedAssetsHash: string;
  errorCode: string | null;
  result: { durationSeconds: number; mp4Sha256: string; srtSha256: string } | null;
};
type Preview = {
  executionMode: Job['executionMode'];
  durationSeconds: number;
  latest: Job | null;
  selection: { storyRevisionId: string; selectedAssetsHash: string; clips: ExportTimelineClip[] };
};
type SelectionState =
  | { status: 'loading' }
  | { status: 'unavailable'; error: Error }
  | { status: 'ready'; preview: Preview };

const inputClass = 'min-w-0 w-full rounded border border-zinc-700 bg-zinc-950 p-2.5 text-sm text-zinc-100';

class ExportRequestError extends Error {
  /** Keep the API code and ordered blockers available to the preview and confirmation flows. */
  constructor(message: string, readonly status: number, readonly code?: string, readonly blockers: ExportShotBlocker[] = []) {
    super(blockers.length ? `${message} (${blockers.length} shot(s) blocked)` : message);
  }
}

/** Surface the authoritative export error instead of inferring eligibility in the browser. */
async function readResponse<T>(response: Response): Promise<T> {
  if (response.ok) return await response.json() as T;
  const data = await response.json().catch(() => null) as { error?: { message?: string; code?: string; details?: unknown } } | null;
  const summary = data?.error?.message ?? 'Export request failed.';
  const details = data?.error?.details;
  const blockers: ExportShotBlocker[] = [];
  if (Array.isArray(details)) {
    for (const item of details as unknown[]) {
      if (!item || typeof item !== 'object' || !('shotId' in item) || !('reason' in item)) continue;
      if (typeof item.shotId !== 'string' || typeof item.reason !== 'string') continue;
      const position = 'position' in item && typeof item.position === 'number'
        && Number.isSafeInteger(item.position) && item.position >= 0 ? item.position : undefined;
      blockers.push({ shotId: item.shotId, reason: item.reason, position });
    }
  }
  throw new ExportRequestError(summary, response.status, data?.error?.code, blockers);
}

/** Collect source and commercial rights attestations for a single local track. */
function AudioFields({ name, label }: { name: 'voiceover' | 'music'; label: string }) {
  return (
    <fieldset className="min-w-0 space-y-3 rounded border border-zinc-800 p-3">
      <legend className="px-1 text-sm font-semibold text-zinc-100">{label}</legend>
      <label className="block text-sm">WAV file
        <input type="file" name={name} accept=".wav,audio/wav" className={inputClass} required />
      </label>
      <label className="block text-sm">Source
        <input name={`${name}Source`} className={inputClass} maxLength={500} required />
      </label>
      <label className="block text-sm">License or rights evidence
        <input name={`${name}License`} className={inputClass} maxLength={500} required />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name={`${name}Rights`} className="mt-1 accent-amber-400" required />
        I confirm commercial-use rights for this recording.
      </label>
    </fieldset>
  );
}

/** Review the active selection, confirm export, and download verified media and proof. */
export function ExportWorkspace({ filmId }: { filmId: string }) {
  const endpoint = `/api/films/${filmId}/export`;
  const [selection, setSelection] = useState<SelectionState>({ status: 'loading' });
  const [refreshCount, setRefreshCount] = useState(0);
  const [reviewRefreshedSelection, setReviewRefreshedSelection] = useState(false);
  const [showInputs, setShowInputs] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const preview = selection.status === 'ready' ? selection.preview : null;

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(readResponse<Preview>)
      .then(data => {
        if (controller.signal.aborted) return;
        setSelection({ status: 'ready', preview: data });
        setShowInputs(true);
        if (data.latest?.selectedAssetsHash === data.selection.selectedAssetsHash) {
          setJob(data.latest);
          if (data.latest?.state === 'QUEUED') setJobId(data.latest.id);
        }
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setSelection({ status: 'unavailable', error: err });
      });
    return () => controller.abort();
  }, [endpoint, refreshCount]);

  useEffect(() => {
    if (!jobId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await fetch(`${endpoint}/${jobId}`, { cache: 'no-store', signal: controller.signal }).then(readResponse<Job>);
        if (controller.signal.aborted) return;
        setJob(next);
        if (next.state === 'QUEUED') timer = setTimeout(poll, 1500);
        else setJobId(null);
      } catch {
        if (!controller.signal.aborted) {
          setError('Could not refresh export status. Reload to resume tracking.');
          setJobId(null);
        }
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [endpoint, jobId]);

  /** Invalidate the previous selection while keeping the native form fields mounted. */
  function refreshSelection() {
    setError('');
    setJob(null);
    setSelection({ status: 'loading' });
    setRefreshCount(count => count + 1);
    setReviewRefreshedSelection(true);
  }

  /** Confirm only the selection visible at the time of this Producer action. */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview || busy || jobId) return;
    setBusy(true);
    setError('');
    const values = new FormData(event.currentTarget);
    const form = new FormData();
    const audio = (name: string) => ({
      source: values.get(`${name}Source`),
      license: values.get(`${name}License`),
      rightsConfirmed: values.get(`${name}Rights`) === 'on',
    });
    try {
      const subtitles = String(values.get('subtitles')).trim().split(/\r?\n/).map(line => {
        const match = /^(\d+)\s*-->\s*(\d+)\s+(.+)$/.exec(line.trim());
        if (!match) throw new Error('Use one subtitle per line in the format shown, with times in milliseconds.');
        return { startMs: Number(match[1]), endMs: Number(match[2]), text: match[3] };
      });
      form.set('voiceover', values.get('voiceover')!);
      form.set('music', values.get('music')!);
      form.set('settings', JSON.stringify({
        storyRevisionId: preview.selection.storyRevisionId,
        expectedSelectedAssetsHash: preview.selection.selectedAssetsHash,
        voiceover: audio('voiceover'), music: audio('music'), subtitles,
      }));
      const receipt = await fetch(endpoint, { method: 'POST', body: form }).then(readResponse<{ id: string }>);
      setReviewRefreshedSelection(false);
      setJob(null);
      setJobId(receipt.id);
    } catch (err) {
      if (err instanceof ExportRequestError && err.status === 409 && err.code === 'STALE_SELECTION') {
        refreshSelection();
      } else if (err instanceof ExportRequestError && (err.blockers.length > 0 ||
        err.code === 'STALE_REVISION' || err.code === 'CURRENT_APPROVAL_REQUIRED')) {
        setJob(null);
        setSelection({ status: 'unavailable', error: err });
      } else {
        setError(err instanceof Error ? err.message : 'Export request failed.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <FilmShell filmId={filmId} activeStage="export" executionMode={preview?.executionMode}>
      <section aria-label="Export" className="space-y-4 text-zinc-300">
        <h1 className="text-xl font-semibold text-zinc-100">Export</h1>
        {error && <p role="alert" className="rounded border border-amber-900 px-3 py-2 text-sm text-amber-200">{error}</p>}
        {selection.status === 'loading' && (
          <p role="status" className="text-sm">
            {refreshCount > 0 ? 'Refreshing clip selection…' : 'Checking the approved clip selection…'}
          </p>
        )}
        {selection.status === 'unavailable' && (
          <>
            <p role="alert" className="rounded border border-amber-900 px-3 py-2 text-sm text-amber-200">{selection.error.message}</p>
            {selection.error instanceof ExportRequestError && <ExportBlockedShots blockers={selection.error.blockers} />}
            <div className="flex flex-wrap items-center gap-3">
              <Link className="text-sm text-amber-400 underline" href={`/films/${filmId}/storyboard#production`}>Go to Production</Link>
              <Button type="button" variant="outline" onClick={refreshSelection}>Refresh clip selection</Button>
            </div>
          </>
        )}
        {preview && (
          <>
            {reviewRefreshedSelection && !jobId && (
              <p role="status" className="rounded border border-amber-900 px-3 py-2 text-sm text-amber-200">
                Clip selection refreshed. Review the timeline and confirm again.
              </p>
            )}
            <ExportTimeline clips={preview.selection.clips} durationSeconds={preview.durationSeconds} executionMode={preview.executionMode} />
            {jobId && <p role="status">Assembling the confirmed clips…</p>}
            {!jobId && job?.state === 'FAILED' && (
              <p role="alert">Assembly failed ({job.errorCode}). Confirm again to retry after checking the inputs.</p>
            )}
            {job?.result && (
              <section aria-label="Completed export" className="space-y-2 rounded border border-zinc-800 p-3 text-sm">
                <h2 className="font-medium text-zinc-100">{job.executionMode} export ready · {job.result.durationSeconds}s</h2>
                <p className="break-words">Voice-over · {job.settings.voiceover.source} · {job.settings.voiceover.license}</p>
                <p className="break-words">Music · {job.settings.music.source} · {job.settings.music.license}</p>
                <div className="flex flex-wrap gap-4 text-amber-400 underline">
                  {([['mp4', 'Download MP4'], ['srt', 'Download subtitles'], ['proof', 'Download approval proof'],
                    ['manifest', 'Download AI Usage Manifest']] as const)
                    .map(([format, label]) => <a key={format} href={`${endpoint}/${job.id}/download/${format}`}>{label}</a>)}
                </div>
              </section>
            )}
          </>
        )}
        {showInputs && (
          <form onSubmit={submit} className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <AudioFields name="voiceover" label="Voice-over" />
              <AudioFields name="music" label="Background music" />
            </div>
            <label className="block text-sm">Subtitles
              <span className="block text-zinc-400">One cue per line, in milliseconds. Example: 0 --&gt; 2400 The first line.</span>
              <textarea name="subtitles" className={inputClass} rows={4} maxLength={50_000} required />
            </label>
            <Button type="submit" disabled={!preview || busy || !!jobId} className="min-h-11">
              {busy ? 'Confirming…' : 'Confirm and export'}
            </Button>
          </form>
        )}
      </section>
    </FilmShell>
  );
}
