'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { filmDtoSchema, type FilmDto } from '@nolen/contracts';
import { errorMessage } from '../../../../lib/api';

/** Edit Film metadata using the server version read for this form. */
export default function EditFilm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [film, setFilm] = useState<FilmDto | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/films/${id}`, { cache: 'no-store', signal: controller.signal });
        if (response.status === 401) { router.push(`/unlock?next=/films/${id}/edit`); return; }
        if (!response.ok) { setError(await errorMessage(response)); return; }
        setFilm(filmDtoSchema.parse(await response.json()));
      } catch { if (!controller.signal.aborted) setError('Unable to load Film.'); }
    })();
    return () => controller.abort();
  }, [id, router]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!film) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/films/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: film.workspaceVersion, title: film.title, brief: film.brief, durationTargetSeconds: film.durationTargetSeconds, styleNotes: film.styleNotes }) });
      if (!response.ok) { setError(await errorMessage(response)); return; }
      router.push(`/films/${id}/brief`);
    } catch { setError('Unable to save Film. Please try again.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
    <Link href="/films">← All Films</Link><h1 className="text-2xl font-bold">Edit Film</h1>
    {error && <p role="alert">{error}</p>}
    {!film ? !error && <p role="status">Loading Film…</p> : <form className="space-y-5" onSubmit={event => { void save(event); }}>
      <div><label htmlFor="title">Film title</label><input id="title" required maxLength={255} value={film.title} onChange={event => setFilm({ ...film, title: event.target.value })} /></div>
      {film.activeStoryRevisionId && <p className="text-sm text-studio-400">Brief, duration and style are locked after a storyboard is created.</p>}
      <div><label htmlFor="brief">Production brief</label><textarea id="brief" required maxLength={10000} disabled={!!film.activeStoryRevisionId} value={film.brief} onChange={event => setFilm({ ...film, brief: event.target.value })} /></div>
      <div><label htmlFor="duration">Duration (seconds)</label><input id="duration" type="number" min={30} max={60} required disabled={!!film.activeStoryRevisionId} value={film.durationTargetSeconds} onChange={event => setFilm({ ...film, durationTargetSeconds: Number(event.target.value) })} /></div>
      <div><label htmlFor="style">Audience / visual style</label><textarea id="style" maxLength={2000} disabled={!!film.activeStoryRevisionId} value={film.styleNotes ?? ''} onChange={event => setFilm({ ...film, styleNotes: event.target.value || null })} /></div>
      <button type="submit" disabled={busy} className="cinema-button button-primary rounded-full px-4 py-2 font-medium text-white">{busy ? 'Saving…' : 'Save changes'}</button>
    </form>}
  </main>;
}
