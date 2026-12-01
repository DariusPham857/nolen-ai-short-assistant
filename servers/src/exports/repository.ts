import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { pgClient } from '../db/index.js';
import { ApiFailure } from '../http/errors.js';
import { RULESET } from '../stories/domain.js';
import { resolveExportSelection, type ExportCandidate, type ExportSelection } from './domain.js';

export interface ExportSnapshot extends ExportSelection {
  id: string;
}

/** Read approval and ordered shots from the same transaction as the Film pointer. */
async function resolveSelection(tx: TransactionSql, filmId: string, operatorId: string, storyRevisionId: string, lock: boolean) {
  const [film] = await tx<{ active_story_revision_id: string | null }[]>`
    SELECT active_story_revision_id FROM films
    WHERE id = ${filmId} AND operator_id = ${operatorId}
    ${lock ? tx`FOR UPDATE` : tx``}
  `;
  if (!film) throw new ApiFailure(404, 'FILM_NOT_FOUND', 'Film not found');
  if (film.active_story_revision_id !== storyRevisionId) {
    throw new ApiFailure(409, 'STALE_REVISION', 'Reload the active story before exporting');
  }

  const [approval] = await tx`
    SELECT sr.id FROM story_revisions sr
    JOIN story_approvals sa ON sa.story_revision_id = sr.id
    JOIN story_validations sv ON sv.story_revision_id = sr.id
      AND sv.id::text = sa.evidence->>'validationRunId'
      AND sv.context = 'STORY_APPROVAL'
      AND sv.dependency_hash = sa.evidence->>'dependencyHash'
      AND sv.rule_set_version = sa.evidence->>'ruleSetVersion'
    WHERE sr.film_id = ${filmId} AND sr.id = ${storyRevisionId} AND sr.state = 'APPROVED'
      AND sa.evidence->>'storyRevisionId' = sr.id::text
      AND sa.evidence->>'contentHash' = sr.content_hash
      AND sv.rule_set_version = ${RULESET}
  `;
  if (!approval) throw new ApiFailure(409, 'CURRENT_APPROVAL_REQUIRED', 'Export requires current approval for the active story');

  const rows = await tx<ExportCandidate[]>`
    SELECT shot.scene_id AS "sceneId", shot.shot_id AS "shotId", shot.shot_revision_id AS "shotRevisionId",
      (rev.spec->>'durationSeconds')::integer AS "durationSeconds",
      sel.asset_id AS "selectedAssetId", sel.shot_revision_id AS "selectedShotRevisionId",
      asset.id AS "assetId", asset.sha256_hash AS "sha256Hash", asset.verified,
      review.id AS "reviewId", review.decision, attempt.state AS "attemptState",
      attempt.execution_mode AS "executionMode"
    FROM story_revision_shots shot
    JOIN story_revision_scenes scene ON scene.film_id = shot.film_id
      AND scene.story_revision_id = shot.story_revision_id AND scene.scene_id = shot.scene_id
    JOIN shot_revisions rev ON rev.film_id = shot.film_id AND rev.id = shot.shot_revision_id
    LEFT JOIN shot_asset_selections sel ON sel.film_id = shot.film_id
      AND sel.story_revision_id = shot.story_revision_id AND sel.shot_id = shot.shot_id AND sel.kind = 'VIDEO'
    LEFT JOIN assets asset ON asset.film_id = shot.film_id AND asset.id = sel.asset_id
      AND asset.shot_revision_id = shot.shot_revision_id AND asset.kind = 'VIDEO'
    LEFT JOIN attempts attempt ON attempt.id = asset.attempt_id
    LEFT JOIN LATERAL (
      SELECT id, decision FROM asset_reviews
      WHERE film_id = shot.film_id AND shot_revision_id = shot.shot_revision_id AND asset_id = asset.id
      ORDER BY created_at DESC, id DESC LIMIT 1
    ) review ON true
    WHERE shot.film_id = ${filmId} AND shot.story_revision_id = ${storyRevisionId}
    ORDER BY scene.position, shot.position
  `;
  return resolveExportSelection(storyRevisionId, rows);
}

/** Read the exact ordered selection that the Producer can confirm. */
export async function previewExportSelection(filmId: string, operatorId: string, storyRevisionId: string): Promise<ExportSelection> {
  return pgClient.begin('isolation level repeatable read read only',
    tx => resolveSelection(tx, filmId, operatorId, storyRevisionId, false));
}

/** Revalidate under the Film lock and persist a complete immutable snapshot. */
export async function createExportSnapshot(
  filmId: string, operatorId: string, input: { storyRevisionId: string; expectedSelectedAssetsHash: string },
): Promise<ExportSnapshot> {
  return pgClient.begin(tx => persistExportSnapshot(tx, filmId, operatorId, input));
}

/** Freeze the selection inside the caller's admission transaction. */
export async function persistExportSnapshot(
  tx: TransactionSql, filmId: string, operatorId: string,
  input: { storyRevisionId: string; expectedSelectedAssetsHash: string },
): Promise<ExportSnapshot> {
  const selection = await resolveSelection(tx, filmId, operatorId, input.storyRevisionId, true);
  if (selection.selectedAssetsHash !== input.expectedSelectedAssetsHash) {
    throw new ApiFailure(409, 'STALE_SELECTION', 'Review the current clip selection before exporting');
  }
  const { storyRevisionId, selectedAssetsHash, clips } = selection;
  const [existing] = await tx<{ id: string }[]>`
    SELECT id FROM export_snapshots WHERE film_id = ${filmId}
    AND story_revision_id = ${storyRevisionId} AND selected_assets_hash = ${selectedAssetsHash}
  `;
  if (existing) return { id: existing.id, ...selection };
  const id = randomUUID();
  await tx`INSERT INTO export_snapshots (id, film_id, story_revision_id, selected_assets_hash, clip_count)
    VALUES (${id}, ${filmId}, ${storyRevisionId}, ${selectedAssetsHash}, ${clips.length})`;
  const rows = clips.map(clip => ({
    export_id: id,
    film_id: filmId,
    clip_count: clips.length,
    position: clip.position,
    scene_id: clip.sceneId,
    shot_id: clip.shotId,
    shot_revision_id: clip.shotRevisionId,
    asset_id: clip.assetId,
    sha256_hash: clip.sha256Hash,
    review_id: clip.reviewId,
    execution_mode: clip.executionMode,
    duration_seconds: clip.durationSeconds,
  }));
  await tx`INSERT INTO export_snapshot_items ${tx(rows)}`;
  return { id, ...selection };
}
