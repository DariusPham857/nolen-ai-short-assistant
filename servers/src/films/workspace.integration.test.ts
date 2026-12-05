import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { canonicalStoryV1, normalizeFilm, saveStorySchema } from '@nolen/contracts';
import { unlock } from '../auth/sessions.js';
import { pgClient } from '../db/index.js';
import { migrateDatabase } from '../db/migrate.js';
import { createFilmApi } from '../http/film-api.js';
import { createStoryApi } from '../http/story-api.js';
import { changeBudget } from '../financial/repository.js';
import { hash } from '../stories/domain.js';

const api = createFilmApi();
let cookie = '';

/** Exercise the authenticated Film API against a disposable PostgreSQL database. */
async function request(path: string, method = 'GET', body?: unknown) {
  return api.request(`http://127.0.0.1:3000${path}`, {
    method,
    headers: { Cookie: cookie, Origin: 'http://127.0.0.1:3000', 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeAll(async () => {
  const token = 'test-only-operator-token-32-bytes-minimum';
  process.env.OPERATOR_TOKEN = token;
  await migrateDatabase(process.env.DATABASE_URL!);
  cookie = `nolen_session=${await unlock(token)}`;
});
afterAll(async () => { await pgClient.end(); });

it('lists existing films with case-insensitive literal title search and authentication', async () => {
  const title = `Workspace ${randomUUID()} 100%`;
  const input = normalizeFilm({ title, brief: 'A test brief', budgetLimitUsdMicros: '0', durationTargetSeconds: 30, aspectRatio: '9:16' });
  const created = await request('/api/films', 'POST', input);
  expect(created.status).toBe(201);
  const film = await created.json() as { id: string };
  const response = await request(`/api/films?q=${encodeURIComponent(title.toLowerCase())}`);
  expect(response.status).toBe(200);
  const result = await response.json() as { films: { id: string }[] };
  expect(result.films.map(item => item.id)).toContain(film.id);
  expect((await api.request('http://127.0.0.1:3000/api/films')).status).toBe(401);
});

it('updates with optimistic concurrency and archives and restores without changing production status', async () => {
  const input = normalizeFilm({ title: `Edit ${randomUUID()}`, brief: 'Original brief', budgetLimitUsdMicros: '0', durationTargetSeconds: 30, aspectRatio: '9:16' });
  const created = await request('/api/films', 'POST', input);
  const film = await created.json() as { id: string; workspaceVersion: string; status: string };
  const updated = await request(`/api/films/${film.id}`, 'PATCH', { expectedVersion: film.workspaceVersion, title: 'Updated title', brief: 'Updated brief', durationTargetSeconds: 40, styleNotes: null });
  expect(updated.status).toBe(200);
  const next = await updated.json() as { workspaceVersion: string; status: string };
  expect((await request(`/api/films/${film.id}`, 'PATCH', { expectedVersion: film.workspaceVersion, title: 'Stale', brief: 'Original brief', durationTargetSeconds: 30, styleNotes: null })).status).toBe(409);
  const archive = await request(`/api/films/${film.id}/archive`, 'POST', { expectedVersion: next.workspaceVersion });
  expect(archive.status).toBe(200);
  const archived = await archive.json() as { workspaceVersion: string; status: string };
  expect(archived.status).toBe(film.status);
  const activeList = await request('/api/films?q=Updated%20title');
  expect((await activeList.json() as {films: {id: string}[]}).films.map(item => item.id)).not.toContain(film.id);
  const archivedList = await request('/api/films?q=Updated%20title&archived=true');
  expect((await archivedList.json() as {films: {id: string}[]}).films.map(item => item.id)).toContain(film.id);
  const restore = await request(`/api/films/${film.id}/restore`, 'POST', { expectedVersion: archived.workspaceVersion });
  expect(restore.status).toBe(200);
  expect((await restore.json() as {status: string}).status).toBe(film.status);
});

it('restricts ownership and allows only one concurrent update for a version', async () => {
  const input = normalizeFilm({ title: `Concurrent ${randomUUID()}`, brief: 'Brief', budgetLimitUsdMicros: '0', durationTargetSeconds: 30, aspectRatio: '9:16' });
  const created = await request('/api/films', 'POST', input);
  const film = await created.json() as { id: string; workspaceVersion: string };
  const update = { expectedVersion: film.workspaceVersion, title: 'Concurrent change', brief: 'Brief', durationTargetSeconds: 30, styleNotes: null };
  const responses = await Promise.all([request(`/api/films/${film.id}`, 'PATCH', update), request(`/api/films/${film.id}`, 'PATCH', update)]);
  expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
  await pgClient`UPDATE films SET operator_id='other-operator' WHERE id=${film.id}`;
  expect((await request(`/api/films/${film.id}`)).status).toBe(404);
  expect((await request(`/api/films/${film.id}`, 'PATCH', update)).status).toBe(404);
  expect((await request(`/api/films/${film.id}/archive`, 'POST', { expectedVersion: film.workspaceVersion })).status).toBe(404);
  const result = await request('/api/films?q=Concurrent%20change');
  expect((await result.json() as { films: { id: string }[] }).films.map(item => item.id)).not.toContain(film.id);
});

it('rejects invalid updates and preserves a non-draft production state on archive', async () => {
  const input = normalizeFilm({ title: `Validation ${randomUUID()}`, brief: 'Brief', budgetLimitUsdMicros: '0', durationTargetSeconds: 30, aspectRatio: '9:16' });
  const created = await request('/api/films', 'POST', input);
  const film = await created.json() as { id: string; workspaceVersion: string };
  const invalid = { expectedVersion: film.workspaceVersion, title: '', brief: 'Brief', durationTargetSeconds: 30, styleNotes: null };
  expect((await request(`/api/films/${film.id}`, 'PATCH', invalid)).status).toBe(422);
  await pgClient`UPDATE films SET status='PLANNING' WHERE id=${film.id}`;
  expect((await request(`/api/films/${film.id}/archive`, 'POST', { expectedVersion: film.workspaceVersion })).status).toBe(409);
  const current = await (await request(`/api/films/${film.id}`)).json() as { workspaceVersion: string };
  const archive = await request(`/api/films/${film.id}/archive`, 'POST', { expectedVersion: current.workspaceVersion });
  expect(archive.status).toBe(200);
  const archived = await archive.json() as {status: string; workspaceVersion: string};
  expect(archived.status).toBe('PLANNING');
  const restore = await request(`/api/films/${film.id}/restore`, 'POST', { expectedVersion: archived.workspaceVersion });
  expect((await restore.json() as {status: string}).status).toBe('PLANNING');
});

it('pages search results without overlap', async () => {
  const prefix = `Page ${randomUUID()}`;
  for (let index = 0; index < 26; index++) {
    const input = normalizeFilm({ title: `${prefix} ${index}`, brief: 'Brief', budgetLimitUsdMicros: '0', durationTargetSeconds: 30, aspectRatio: '9:16' });
    expect((await request('/api/films', 'POST', input)).status).toBe(201);
  }
  const first = await (await request(`/api/films?q=${encodeURIComponent(prefix)}`)).json() as { films: { id: string }[]; hasMore: boolean };
  const second = await (await request(`/api/films?q=${encodeURIComponent(prefix)}&offset=25`)).json() as { films: { id: string }[]; hasMore: boolean };
  expect(first.films).toHaveLength(25);
  expect(first.hasMore).toBe(true);
  expect(second.films).toHaveLength(1);
  expect(second.hasMore).toBe(false);
  expect(new Set([...first.films, ...second.films].map(film => film.id)).size).toBe(26);
});

it('rejects stale edits after a storyboard is saved and locks story-sensitive fields', async () => {
  const input = normalizeFilm({ title: `Story ${randomUUID()}`, brief: 'Original', budgetLimitUsdMicros: '0', durationTargetSeconds: 45, aspectRatio: '9:16' });
  const film = await (await request('/api/films', 'POST', input)).json() as { id: string; workspaceVersion: string };
  const story = await createStoryApi().request(`http://127.0.0.1:3000/api/films/${film.id}/storyboard/revisions`, {
    method: 'POST', headers: { Cookie: cookie, Origin: 'http://127.0.0.1:3000', 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({ expectedStoryRevisionId: null, expectedStateVersion: 0, content: canonicalStoryV1(), expectedFilmBasis: {brief: input.brief, durationTargetSeconds: input.durationTargetSeconds, aspectRatio: input.aspectRatio, styleNotes: input.styleNotes} }),
  });
  expect(story.status).toBe(201);
  const update = { expectedVersion: film.workspaceVersion, title: 'Renamed', brief: 'Changed', durationTargetSeconds: 45, styleNotes: null };
  expect((await request(`/api/films/${film.id}`, 'PATCH', update)).status).toBe(409);
  const current = await (await request(`/api/films/${film.id}`)).json() as {workspaceVersion: string};
  expect((await request(`/api/films/${film.id}`, 'PATCH', { ...update, expectedVersion: current.workspaceVersion })).status).toBe(409);
  expect((await request(`/api/films/${film.id}`, 'PATCH', { ...update, brief: 'Original', expectedVersion: current.workspaceVersion })).status).toBe(200);
});

it('rejects an unbound first Story but replays a previously committed legacy receipt', async () => {
  const input = normalizeFilm({ title: `Legacy ${randomUUID()}`, brief: 'Original', budgetLimitUsdMicros: '0', durationTargetSeconds: 45, aspectRatio: '9:16' });
  const film = await (await request('/api/films', 'POST', input)).json() as {id: string};
  const body = {expectedStoryRevisionId: null, expectedStateVersion: 0, content: canonicalStoryV1()};
  const key = randomUUID();
  const storyApi = createStoryApi();
  const send = (requestKey: string) => storyApi.request(`http://127.0.0.1:3000/api/films/${film.id}/storyboard/revisions`, {
    method: 'POST', headers: {Cookie: cookie, Origin: 'http://127.0.0.1:3000', 'Content-Type': 'application/json', 'Idempotency-Key': requestKey}, body: JSON.stringify(body),
  });
  expect((await send(randomUUID())).status).toBe(409);
  const receipt = {storyRevisionId: randomUUID(), state: 'DRAFT', stateVersion: 0, contentHash: 'legacy'};
  await pgClient`INSERT INTO story_mutation_receipts(id,film_id,operator_id,key,request_hash,response) VALUES(${randomUUID()},${film.id},'local-operator',${key},${hash({kind: 'save', input: saveStorySchema.parse(body)})},${JSON.stringify(receipt)}::jsonb)`;
  const replay = await send(key);
  expect(replay.status).toBe(201);
  expect(await replay.json()).toEqual(receipt);
});

/** Wait until PostgreSQL reports a specific test operation blocked on a row lock. */
async function waitForLock(fragment: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const rows = await pgClient<{ count: string }[]>`SELECT count(*)::text AS count FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND datname=current_database() AND wait_event_type='Lock' AND position(${fragment} in lower(query)) > 0`;
    if (Number(rows[0].count) > 0) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error(`Operation did not wait for lock: ${fragment}`);
}

/** Queue two real API operations in order behind a Film lock, then release them. */
async function orderedFilmRace<T, U>(id: string, first: () => Promise<T>, firstSql: string, second: () => Promise<U>, secondSql: string): Promise<[T, U]> {
  let unlock!: () => void;
  let locked!: () => void;
  const ready = new Promise<void>(resolve => { locked = resolve; });
  const release = new Promise<void>(resolve => { unlock = resolve; });
  const holding = pgClient.begin(async tx => { await tx`SELECT id FROM films WHERE id=${id} FOR UPDATE`; locked(); await release; });
  await ready;
  try {
    const one = first();
    await waitForLock(firstSql);
    const two = second();
    await waitForLock(secondSql);
    unlock();
    return await Promise.all([one, two]);
  } finally {
    unlock();
    await holding;
  }
}

it('serializes Film edit against story creation in either lock order', async () => {
  for (const storyFirst of [true, false]) {
    const input = normalizeFilm({ title: `Story race ${randomUUID()}`, brief: 'Original', budgetLimitUsdMicros: '0', durationTargetSeconds: 45, aspectRatio: '9:16' });
    const film = await (await request('/api/films', 'POST', input)).json() as {id: string; workspaceVersion: string};
    const edit = () => request(`/api/films/${film.id}`, 'PATCH', { expectedVersion: film.workspaceVersion, title: 'Changed', brief: 'Revised brief', durationTargetSeconds: 45, styleNotes: null });
    const saveStory = async () => createStoryApi().request(`http://127.0.0.1:3000/api/films/${film.id}/storyboard/revisions`, {
      method: 'POST', headers: {Cookie: cookie, Origin: 'http://127.0.0.1:3000', 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID()},
      body: JSON.stringify({expectedStoryRevisionId: null, expectedStateVersion: 0, content: canonicalStoryV1(), expectedFilmBasis: {brief: input.brief, durationTargetSeconds: input.durationTargetSeconds, aspectRatio: input.aspectRatio, styleNotes: input.styleNotes}}),
    });
    const [one, two] = storyFirst
      ? await orderedFilmRace(film.id, saveStory, 'select id,active_story_revision_id', edit, 'from "films"')
      : await orderedFilmRace(film.id, edit, 'from "films"', saveStory, 'select id,active_story_revision_id');
    expect([one.status, two.status]).toEqual(storyFirst ? [201, 409] : [200, 409]);
    const final = await (await request(`/api/films/${film.id}`)).json() as {title: string; activeStoryRevisionId: string | null};
    expect(final.title).toBe(storyFirst ? input.title : 'Changed');
    expect(Boolean(final.activeStoryRevisionId)).toBe(storyFirst);
    if (!storyFirst) {
      const rebound = await createStoryApi().request(`http://127.0.0.1:3000/api/films/${film.id}/storyboard/revisions`, {
        method: 'POST', headers: {Cookie: cookie, Origin: 'http://127.0.0.1:3000', 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID()},
        body: JSON.stringify({expectedStoryRevisionId: null, expectedStateVersion: 0, content: canonicalStoryV1(), expectedFilmBasis: {brief: 'Revised brief', durationTargetSeconds: 45, aspectRatio: '9:16', styleNotes: null}}),
      });
      expect(rebound.status).toBe(201);
    }
  }
});

it('serializes Film edit against an audited budget change in either lock order', async () => {
  for (const budgetFirst of [true, false]) {
    const input = normalizeFilm({ title: `Budget race ${randomUUID()}`, brief: 'Original', budgetLimitUsdMicros: '0', durationTargetSeconds: 30, aspectRatio: '9:16' });
    const film = await (await request('/api/films', 'POST', input)).json() as {id: string; workspaceVersion: string};
    const edit = () => request(`/api/films/${film.id}`, 'PATCH', {expectedVersion: film.workspaceVersion, title: 'Changed', brief: 'Original', durationTargetSeconds: 30, styleNotes: null});
    const budget = () => changeBudget(film.id, 'local-operator', randomUUID(), {expectedVersion: 0, budgetLimitUsdMicros: '1000000', reason: 'Concurrency test'});
    const [one, two] = budgetFirst
      ? await orderedFilmRace(film.id, budget, 'update films set budget_limit_usd_micros', edit, 'from "films"')
      : await orderedFilmRace(film.id, edit, 'from "films"', budget, 'update films set budget_limit_usd_micros');
    const editResponse = budgetFirst ? two as Response : one as Response;
    expect(editResponse.status).toBe(budgetFirst ? 409 : 200);
    const final = await (await request(`/api/films/${film.id}`)).json() as {title: string; budgetLimitUsdMicros: string};
    expect(final.title).toBe(budgetFirst ? input.title : 'Changed');
    expect(final.budgetLimitUsdMicros).toBe('1000000');
    const events = await pgClient<{count: string}[]>`SELECT count(*)::text AS count FROM budget_limit_events WHERE film_id=${film.id}`;
    expect(Number(events[0].count)).toBe(2);
  }
});
