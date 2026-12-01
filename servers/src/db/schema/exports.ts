import { sql } from 'drizzle-orm';
import { check, foreignKey, integer, pgTable, primaryKey, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { assetReviews, assets } from './assets.js';
import { shotRevisions, storyRevisions } from './stories.js';

export const exportSnapshots = pgTable('export_snapshots', {
  id: uuid().primaryKey(),
  filmId: uuid('film_id').notNull(),
  storyRevisionId: uuid('story_revision_id').notNull(),
  selectedAssetsHash: varchar('selected_assets_hash', { length: 64 }).notNull(),
  clipCount: integer('clip_count').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [
  foreignKey({ name: 'export_snapshot_story_fk', columns: [t.filmId, t.storyRevisionId], foreignColumns: [storyRevisions.filmId, storyRevisions.id] }),
  unique('export_snapshot_selection_unique').on(t.filmId, t.storyRevisionId, t.selectedAssetsHash),
  unique('export_snapshot_size_unique').on(t.id, t.filmId, t.clipCount),
  check('export_snapshot_count_positive', sql`${t.clipCount} > 0`),
]);

export const exportSnapshotItems = pgTable('export_snapshot_items', {
  exportId: uuid('export_id').notNull(),
  filmId: uuid('film_id').notNull(),
  clipCount: integer('clip_count').notNull(),
  position: integer().notNull(),
  sceneId: uuid('scene_id').notNull(),
  shotId: uuid('shot_id').notNull(),
  shotRevisionId: uuid('shot_revision_id').notNull(),
  assetId: uuid('asset_id').notNull(),
  sha256Hash: varchar('sha256_hash', { length: 64 }).notNull(),
  reviewId: uuid('review_id').notNull().references(() => assetReviews.id),
  executionMode: varchar('execution_mode', { length: 6 }).notNull(),
  durationSeconds: integer('duration_seconds').notNull(),
}, t => [
  primaryKey({ columns: [t.exportId, t.position] }),
  unique('export_snapshot_shot_unique').on(t.exportId, t.shotId),
  foreignKey({ name: 'export_item_snapshot_fk', columns: [t.exportId, t.filmId, t.clipCount], foreignColumns: [exportSnapshots.id, exportSnapshots.filmId, exportSnapshots.clipCount] }),
  foreignKey({ name: 'export_item_shot_fk', columns: [t.filmId, t.shotId, t.shotRevisionId], foreignColumns: [shotRevisions.filmId, shotRevisions.shotId, shotRevisions.id] }),
  foreignKey({ name: 'export_item_asset_fk', columns: [t.filmId, t.assetId, t.shotRevisionId], foreignColumns: [assets.filmId, assets.id, assets.shotRevisionId] }),
  check('export_item_position_range', sql`${t.position} >= 0 AND ${t.position} < ${t.clipCount}`),
  check('export_item_mode_valid', sql`${t.executionMode} IN ('LIVE', 'REPLAY')`),
  check('export_item_duration_valid', sql`${t.durationSeconds} BETWEEN 1 AND 60`),
]);
