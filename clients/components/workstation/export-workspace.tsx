'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { FilmShell } from './film-shell';

type Clip = { shotId: string; durationSeconds: number; reviewId: string; executionMode: 'LIVE' | 'REPLAY' };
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
  selection: { storyRevisionId: string; selectedAssetsHash: string; clips: Clip[] };
};
const inputClass = 'min-w-0 w-full rounded border border-zinc-700 bg-zinc-950 p-2.5 text-sm text-zinc-100';

/** Surface the authoritative export error instead of inferring eligibility in the browser. */
async function readResponse<T>(response: Response): Promise<T> {
  if (response.ok) return await response.json() as T;
  const data = await response.json() as { error?: { message?: string; details?: unknown } };
  const summary = data.error?.message ?? 'Export request failed.';
  const blockers = data.error?.details;
  throw new Error(Array.isArray(blockers) ? `${summary} (${blockers.length} shot(s) blocked)` : summary);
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
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(readResponse<Preview>)
      .then(data => {
        if (controller.signal.aborted) return;
        setPreview(data);
        if (data.latest?.selectedAssetsHash === data.selection.selectedAssetsHash) {
          setJob(data.latest);
          if (data.latest?.state === 'QUEUED') setJobId(data.latest.id);
        }
      })
      .catch((err: Error) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [endpoint]);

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
      setJob(null);
      setJobId(receipt.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export request failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <FilmShell filmId={filmId} activeStage="export" executionMode={preview?.executionMode}>
      <section aria-label="Export" className="space-y-4 text-zinc-300">
        <h1 className="text-xl font-semibold text-zinc-100">Export</h1>
        {error && <p role="alert" className="rounded border border-amber-900 px-3 py-2 text-sm text-amber-200">{error}</p>}
        {!preview && (error ? (
          <Link className="text-sm text-amber-400 underline" href={`/films/${filmId}/storyboard#production`}>Go to Production</Link>
        ) : <p role="status">Checking the approved clip selection…</p>)}
        {preview && (
          <>
            <div className="rounded border border-zinc-800 p-3">
              <h2 className="font-medium text-zinc-100">Approved clips</h2>
              <p className="text-sm">{preview.durationSeconds}s · 9:16 · {preview.executionMode}</p>
              <ol className="mt-2 divide-y divide-zinc-800">
                {preview.selection.clips.map((clip, index) => (
                  <li key={clip.shotId} className="flex flex-wrap justify-between gap-1 py-1.5 text-sm">
                    <span>Shot {index + 1} · {clip.durationSeconds}s</span>
                    <span>Approved · {clip.executionMode}</span>
                  </li>
                ))}
              </ol>
            </div>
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
                  {([['mp4', 'Download MP4'], ['srt', 'Download subtitles'], ['proof', 'Download approval proof']] as const)
                    .map(([format, label]) => <a key={format} href={`${endpoint}/${job.id}/download/${format}`}>{label}</a>)}
                </div>
              </section>
            )}
            <form onSubmit={submit} className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <AudioFields name="voiceover" label="Voice-over" />
                <AudioFields name="music" label="Background music" />
              </div>
              <label className="block text-sm">Subtitles
                <span className="block text-zinc-400">One cue per line, in milliseconds. Example: 0 --&gt; 2400 The first line.</span>
                <textarea name="subtitles" className={inputClass} rows={4} maxLength={50_000} required />
              </label>
              <button disabled={busy || !!jobId} className="min-h-11 rounded bg-amber-400 px-4 text-sm font-semibold text-zinc-950 disabled:opacity-50">
                {busy ? 'Confirming…' : 'Confirm and export'}
              </button>
            </form>
          </>
        )}
      </section>
    </FilmShell>
  );
}
