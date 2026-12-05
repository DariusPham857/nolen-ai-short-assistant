'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { filmDtoSchema, type FilmDto } from '@nolen/contracts';
import { Navigation } from '../../components/navigation';
import { errorMessage } from '../../lib/api';

/** Show the operator's Films and allow searching and paging through them. */
export default function FilmWorkspace() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [archived, setArchived] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState('');
  const [films, setFilms] = useState<FilmDto[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const load = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    setError('');
    setActionError('');
    setFilms([]);
    setHasMore(false);
    try {
      const params = new URLSearchParams({ q: search, offset: String(offset), archived: String(archived) });
      const response = await fetch(`/api/films?${params}`, { cache: 'no-store', signal });
      if (response.status === 401) { router.push('/unlock?next=/films'); return; }
      if (!response.ok) { setError(await errorMessage(response)); return; }
      const result: unknown = await response.json();
      if (typeof result !== 'object' || result === null || !('films' in result) || !Array.isArray(result.films) || !('hasMore' in result) || typeof result.hasMore !== 'boolean') throw new Error('Invalid Film list');
      setFilms(result.films.map(film => filmDtoSchema.parse(film)));
      setHasMore(result.hasMore);
    } catch {
      if (!signal.aborted) setError('Unable to load Films. Please try again.');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [archived, offset, refresh, router, search]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);

  /** Move a Film between workspace lists without changing its production state. */
  async function moveFilm(film: FilmDto) {
    if (!archived && !window.confirm(`Archive “${film.title}”?`)) return;
    setBusy(film.id);
    setActionError('');
    try {
      const response = await fetch(`/api/films/${film.id}/${archived ? 'restore' : 'archive'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: film.workspaceVersion }),
      });
      if (!response.ok) { setActionError(await errorMessage(response)); return; }
      setRefresh(value => value + 1);
    } catch { setActionError('Unable to update Film. Please try again.'); }
    finally { setBusy(''); }
  }

  return <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">
    <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-2xl font-bold">All Films</h1><Navigation /></div>
    <div className="flex gap-4"><button type="button" aria-pressed={!archived} onClick={() => { setOffset(0); setArchived(false); }}>Active</button><button type="button" aria-pressed={archived} onClick={() => { setOffset(0); setArchived(true); }}>Archived</button></div>
    <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setOffset(0); setSearch(query.trim()); }}>
      <div className="min-w-0 flex-1"><label htmlFor="film-search">Search films</label><input id="film-search" maxLength={255} value={query} onChange={event => setQuery(event.target.value)} /></div>
      <button className="cinema-button button-primary rounded-full px-4 py-2 font-medium text-white" type="submit">Search</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {actionError && <p role="alert">{actionError}</p>}
    {loading ? <p role="status">Loading films…</p> : error ? null : films.length === 0 ? <p>No films found.</p> :
      <ul className="divide-y divide-studio-800 rounded-lg border border-studio-800">{films.map(film => <li key={film.id}>
        <Link className="block p-4 hover:bg-studio-900" href={`/films/${film.id}/brief`}>
          <span className="block font-semibold">{film.title}</span><span className="text-sm text-studio-400">{film.status} · {film.durationTargetSeconds}s · {new Date(film.createdAt).toLocaleDateString()}</span>
        </Link>
        <div className="flex gap-4 px-4 pb-4"><Link href={`/films/${film.id}/edit`}>Edit</Link><button type="button" disabled={busy !== ''} onClick={() => { void moveFilm(film); }}>{archived ? 'Restore' : 'Archive'}</button></div>
      </li>)}</ul>}
    <div className="flex gap-3"><button type="button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</button><button type="button" disabled={!hasMore || loading} onClick={() => setOffset(offset + 25)}>Next</button></div>
  </main>;
}
