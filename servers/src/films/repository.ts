import { createHash, randomUUID } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { normalizeFilm, filmDtoSchema, type CreateFilm, type FilmDto, type UpdateFilm } from '@nolen/contracts';
import { db } from '../db/index.js';
import { films, type Film } from '../db/schema/films.js';
import { budgetLimitEvents, filmBudgetAccounts } from '../db/schema/financial.js';
import { ApiFailure } from '../http/errors.js';

/** Convert persisted bigint into the explicit browser-safe DTO; internal fields stay private. */
export function filmDto(row: Film): FilmDto {
  if (row.aspectRatio !== '9:16') {
    throw new Error('Film outside FC-001 contract');
  }
  return { id: row.id, title: row.title, brief: row.brief, budgetLimitUsdMicros: row.budgetLimitUsdMicros.toString(),
    durationTargetSeconds: row.durationTargetSeconds, aspectRatio: row.aspectRatio, styleNotes: row.styleNotes,
    status: row.status, activeStoryRevisionId: row.activeStoryRevisionId,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(), workspaceVersion: workspaceVersion(row) };
}

/** Identify the visible Film state, including story and budget changes from other workflows. */
function workspaceVersion(row: Film): string {
  return createHash('sha256').update(JSON.stringify({ title: row.title, brief: row.brief, duration: row.durationTargetSeconds,
    style: row.styleNotes, status: row.status, revision: row.activeStoryRevisionId, budget: row.budgetLimitUsdMicros.toString(),
    archived: row.workspaceArchived, updatedAt: row.updatedAt.toISOString() })).digest('hex');
}

/** Hash fixed-order validated/normalized content, never raw request JSON. */
export function requestHash(input: CreateFilm): string {
  return createHash('sha256').update(JSON.stringify(normalizeFilm(input))).digest('hex');
}

export class IdempotencyConflict extends Error {}

/** Commit-before-response; conflict SELECT is a NEW READ COMMITTED statement. */
export async function createFilm(input: CreateFilm, key: string, operatorId: string): Promise<FilmDto> {
  const hash = requestHash(input);
  return db.transaction(async tx => {
    const [inserted] = await tx.insert(films).values({ ...input,
      budgetLimitUsdMicros: BigInt(input.budgetLimitUsdMicros), operatorId, idempotencyKey: key, requestHash: hash,
    }).onConflictDoNothing({ target: [films.operatorId, films.idempotencyKey] }).returning();
    if (inserted) {
      await tx.insert(filmBudgetAccounts).values({filmId:inserted.id,operatorId,budgetLimitUsdMicros:inserted.budgetLimitUsdMicros});
      await tx.insert(budgetLimitEvents).values({id:randomUUID(),filmId:inserted.id,actorId:operatorId,
        priorLimitUsdMicros:inserted.budgetLimitUsdMicros,newLimitUsdMicros:inserted.budgetLimitUsdMicros,reason:'Film creation baseline'});
      const receipt=filmDto(inserted);
      await tx.update(films).set({createReceipt:receipt}).where(eq(films.id,inserted.id));
      return receipt;
    }
    const [existing] = await tx.select().from(films).where(and(eq(films.operatorId, operatorId), eq(films.idempotencyKey, key)));
    if (!existing) throw new Error('Idempotency row unavailable');
    if (existing.requestHash !== hash) throw new IdempotencyConflict();
    return filmDtoSchema.parse(existing.createReceipt);
  }, { isolationLevel: 'read committed' });
}

/** Read only the current operator's Film. */
export async function getFilm(id: string, operatorId: string): Promise<FilmDto | null> {
  const [row] = await db.select().from(films).where(and(eq(films.id, id), eq(films.operatorId, operatorId)));
  return row ? filmDto(row) : null;
}

/** Return a bounded, deterministically ordered page owned by the operator. */
export async function listFilms(operatorId: string, query: string, offset: number, limit: number, archived: boolean): Promise<{ films: FilmDto[]; hasMore: boolean }> {
  const rows = await db.select().from(films)
    .where(and(eq(films.operatorId, operatorId), eq(films.workspaceArchived, archived), sql`position(lower(${query}) in lower(${films.title})) > 0`))
    .orderBy(desc(films.createdAt), desc(films.id))
    .limit(limit + 1).offset(offset);
  return { films: rows.slice(0, limit).map(filmDto), hasMore: rows.length > limit };
}

/** Serialize workspace edits with story changes and reject outdated versions. */
export async function updateWorkspaceFilm(id: string, operatorId: string, expected: string, update: UpdateFilm | boolean): Promise<FilmDto> {
  return db.transaction(async tx => {
    const [row] = await tx.select().from(films).where(and(eq(films.id, id), eq(films.operatorId, operatorId))).for('update');
    if (!row) throw new ApiFailure(404, 'FILM_NOT_FOUND', 'Film not found');
    if (workspaceVersion(row) !== expected) throw new ApiFailure(409, 'VERSION_CONFLICT', 'Film changed. Reload and try again');
    if (typeof update !== 'boolean' && row.activeStoryRevisionId && (row.brief !== update.brief || row.durationTargetSeconds !== update.durationTargetSeconds || row.styleNotes !== update.styleNotes)) {
      throw new ApiFailure(409, 'STORY_EXISTS', 'Brief, duration and style cannot be changed after a storyboard is created');
    }
    const changes = typeof update === 'boolean'
      ? { workspaceArchived: update }
      : { title: update.title, brief: update.brief, durationTargetSeconds: update.durationTargetSeconds, styleNotes: update.styleNotes };
    const [updated] = await tx.update(films).set({ ...changes, updatedAt: sql`greatest(now(), ${films.updatedAt} + interval '1 millisecond')` }).where(eq(films.id, id)).returning();
    return filmDto(updated);
  });
}
