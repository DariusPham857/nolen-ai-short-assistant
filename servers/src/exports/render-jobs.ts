import { randomUUID } from 'node:crypto';
import { link, unlink } from 'node:fs/promises';
import type { TransactionSql } from 'postgres';
import { pgClient } from '../db/index.js';
import { ApiFailure } from '../http/errors.js';
import { storage, type StorageAdapter } from '../lib/storage.js';
import { hash } from '../stories/domain.js';
import { assembleFilm, sha256, type AssemblyClip, type AssemblyResult } from './assembler.js';
import { assemblyDuration, assertExportLineage, makeSrt, type AssemblySettings } from './assembly-input.js';
import { persistExportSnapshot } from './repository.js';

type Mode = 'LIVE' | 'REPLAY';
type RenderJob = {
  id: string;
  snapshotId: string;
  storyRevisionId: string;
  selectedAssetsHash: string;
  operatorId: string;
  executionMode: Mode;
  settings: AssemblySettings;
  state: 'QUEUED' | 'SUCCEEDED' | 'FAILED';
  createdAt: Date;
  result: AssemblyResult | null;
  errorCode: string | null;
};
type FrozenClip = AssemblyClip & {
  position: number; shotId: string; shotRevisionId: string; assetId: string; reviewId: string;
  reviewer: string; reviewedAt: Date; executionMode: Mode; metadata: unknown; storagePath: string;
  hasLiveProviderStartFrame: boolean;
};

/** Atomically publish producer-supplied WAV bytes under their own checksum. */
export async function saveExportAudio(bytes: Buffer, target = storage) {
  if (bytes.length < 44 || bytes.length > 12 * 1024 * 1024 ||
      bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    throw new ApiFailure(422, 'EXPORT_AUDIO_INVALID', 'Upload a WAV file (up to 12 MiB per track)');
  }
  const checksum = sha256(bytes);
  const temp = await target.write('audio', `.upload-${randomUUID()}`, bytes);
  const filename = `${checksum}.wav`;
  try {
    await link(temp.path, target.resolve('audio', filename)).catch(async (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST' || !await target.verify('audio', filename, checksum)) throw error;
    });
  } finally {
    await unlink(temp.path);
  }
  return checksum;
}

/** Load immutable clip membership with the approval proof and input locator. */
async function frozenClips(tx: TransactionSql, snapshotId: string) {
  return tx<FrozenClip[]>`
    SELECT item.position, item.shot_id AS "shotId", item.shot_revision_id AS "shotRevisionId",
      item.asset_id AS "assetId", item.sha256_hash AS "sha256Hash", item.review_id AS "reviewId",
      item.execution_mode AS "executionMode", item.duration_seconds AS "durationSeconds",
      review.actor_id AS reviewer, review.created_at AS "reviewedAt",
      asset.storage_path AS "storagePath", asset.metadata,
      EXISTS (
        SELECT 1 FROM assets frame
        JOIN attempts frame_attempt ON frame_attempt.id = frame.attempt_id
        CROSS JOIN LATERAL jsonb_path_query(dispatch.payload,
          '$.request.inputAssets[*] ? (@.role == "START_FRAME" && @.source == "GENERATED_ASSET")') AS input(ref)
        WHERE dispatch.payload->'request'->>'schemaVersion' = '2'
          AND dispatch.payload->'request'->>'executionMode' = 'LIVE'
          AND frame.film_id = item.film_id AND frame.shot_revision_id = item.shot_revision_id
          AND frame.id::text = input.ref->>'assetId' AND frame.sha256_hash = input.ref->>'sha256Hash'
          AND frame.kind = 'IMAGE' AND frame.verified
          AND frame_attempt.execution_mode = 'LIVE' AND frame_attempt.state = 'SUCCEEDED'
          AND frame.metadata->>'provenance' = 'LIVE_PROVIDER'
      ) AS "hasLiveProviderStartFrame"
    FROM export_snapshot_items item
    JOIN assets asset ON asset.id = item.asset_id
    JOIN asset_reviews review ON review.id = item.review_id
    LEFT JOIN dispatch_outbox dispatch ON dispatch.attempt_id = asset.attempt_id
    WHERE item.export_id = ${snapshotId} ORDER BY item.position`;
}

/** Admit exactly the active revision and confirmed clip fingerprint into the durable queue. */
export async function enqueueExport(
  filmId: string, operatorId: string, mode: Mode,
  selection: { storyRevisionId: string; expectedSelectedAssetsHash: string },
  settings: AssemblySettings,
) {
  return pgClient.begin(async tx => {
    const snapshot = await persistExportSnapshot(tx, filmId, operatorId, selection);
    makeSrt(settings.subtitles, assemblyDuration(snapshot.clips));
    for (const clip of await frozenClips(tx, snapshot.id)) {
      assertExportLineage(mode, clip.executionMode, clip.metadata, clip.hasLiveProviderStartFrame);
    }
    const settingsHash = hash(settings);
    const [inserted] = await tx<{ id: string }[]>`
      INSERT INTO export_render_jobs (id, snapshot_id, operator_id, execution_mode, settings_hash, settings)
      VALUES (${randomUUID()}, ${snapshot.id}, ${operatorId}, ${mode}, ${settingsHash}, ${JSON.stringify(settings)}::jsonb)
      ON CONFLICT (snapshot_id, execution_mode, settings_hash) DO NOTHING RETURNING id`;
    if (inserted) return inserted.id;
    const [job] = await tx<{ id: string; state: RenderJob['state'] }[]>`
      SELECT id, state FROM export_render_jobs WHERE snapshot_id = ${snapshot.id}
        AND execution_mode = ${mode} AND settings_hash = ${settingsHash}`;
    if (job.state === 'FAILED') {
      await tx`UPDATE export_render_jobs SET state = 'QUEUED', error_code = NULL WHERE id = ${job.id} AND state = 'FAILED'`;
    }
    return job.id;
  });
}

/** Read a job or the latest job for a revision through the owning Film. */
export async function readExportJob(filmId: string, operatorId: string, filters: { jobId?: string; revisionId?: string }) {
  const [job] = await pgClient<RenderJob[]>`
    SELECT job.id, job.snapshot_id AS "snapshotId", job.operator_id AS "operatorId",
      job.execution_mode AS "executionMode", job.settings, job.state, job.created_at AS "createdAt",
      job.result, job.error_code AS "errorCode", snap.story_revision_id AS "storyRevisionId",
      snap.selected_assets_hash AS "selectedAssetsHash"
    FROM export_render_jobs job
    JOIN export_snapshots snap ON snap.id = job.snapshot_id
    JOIN films film ON film.id = snap.film_id
    WHERE film.id = ${filmId} AND film.operator_id = ${operatorId}
    ${filters.jobId ? pgClient`AND job.id = ${filters.jobId}` : pgClient``}
    ${filters.revisionId ? pgClient`AND snap.story_revision_id = ${filters.revisionId}` : pgClient``}
    ORDER BY job.created_at DESC, job.id DESC LIMIT 1`;
  return job ?? null;
}

/** Build approval evidence from frozen job settings and the exact reviewed clip rows. */
export async function exportProof(job: RenderJob) {
  return pgClient.begin('isolation level repeatable read read only', async tx => {
    const [storyApproval] = await tx<{ id: string; evidence: { decision: 'APPROVED' } }[]>`SELECT id, evidence
      FROM story_approvals WHERE story_revision_id = ${job.storyRevisionId}`;
    const clips = (await frozenClips(tx, job.snapshotId)).map(clip => ({
      position: clip.position, shotId: clip.shotId, shotRevisionId: clip.shotRevisionId, assetId: clip.assetId,
      sha256: clip.sha256Hash, reviewId: clip.reviewId, reviewer: clip.reviewer, reviewedAt: clip.reviewedAt,
      executionMode: clip.executionMode, durationSeconds: clip.durationSeconds,
    }));
    return { ...job, storyApproval, clips };
  });
}

/** Claim one local render under its job lock. Process death releases the claim for another worker. */
export async function processNextExport(render = assembleFilm) {
  return pgClient.begin(async tx => {
    const [job] = await tx<{ id: string; snapshot_id: string; execution_mode: Mode; settings: AssemblySettings }[]>`
      SELECT id, snapshot_id, execution_mode, settings FROM export_render_jobs WHERE state = 'QUEUED'
      ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`;
    if (!job) return false;
    const clips = await frozenClips(tx, job.snapshot_id);
    let result: AssemblyResult;
    try {
      for (const clip of clips) {
        assertExportLineage(job.execution_mode, clip.executionMode, clip.metadata, clip.hasLiveProviderStartFrame);
        const match = /^videos\/([a-zA-Z0-9_.-]+\.mp4)$/.exec(clip.storagePath);
        if (!match) throw new ApiFailure(422, 'EXPORT_MEDIA_UNAVAILABLE', 'A clip has an invalid local locator');
        clip.filename = match[1];
      }
      result = await render(storage, job.id, clips, job.settings);
    } catch (error) {
      const code = error instanceof ApiFailure ? error.code : 'EXPORT_RENDER_FAILED';
      await tx`UPDATE export_render_jobs SET state = 'FAILED', error_code = ${code} WHERE id = ${job.id}`;
      return true;
    }
    await tx`UPDATE export_render_jobs SET state = 'SUCCEEDED', result = ${JSON.stringify(result)}::jsonb WHERE id = ${job.id}`;
    return true;
  });
}
