import { generationRequestSchema } from '@nolen/contracts';
import type { TransactionSql } from 'postgres';
import { pgClient } from '../db/index.js';
import type { readExportJob } from './render-jobs.js';

type ExportJob = NonNullable<Awaited<ReturnType<typeof readExportJob>>>;
type GenerationEvidence = {
  attemptId: string;
  filmId: string;
  shotRevisionId: string;
  kind: 'IMAGE' | 'VIDEO';
  provider: string;
  model: string;
  executionMode: 'LIVE' | 'REPLAY';
  attemptedAt: Date;
  assetCreatedAt: Date;
  provenance: string | null;
  modelVersion: string | null;
  request: unknown;
};
type ManifestInput = {
  source: 'GENERATED_ASSET' | 'REFERENCE_UPLOAD';
  role: string;
  assetId: string;
  sha256: string | null;
};

/** Accept only the frozen request belonging to this generating attempt. */
function frozenRequest(evidence: GenerationEvidence) {
  const result = generationRequestSchema.safeParse(evidence.request);
  if (!result.success) return null;
  const request = result.data;
  if (request.attemptId !== evidence.attemptId || request.filmId !== evidence.filmId ||
      request.shotRevisionId !== evidence.shotRevisionId || request.kind !== evidence.kind ||
      request.provider !== evidence.provider || request.executionMode !== evidence.executionMode ||
      ('modelId' in request && request.modelId !== evidence.model)) return null;
  return request;
}

/** Retain legacy start-frame IDs and mark that their request did not pin a checksum. */
function requestInputs(request: ReturnType<typeof frozenRequest>): ManifestInput[] | null {
  if (!request) return null;
  if ('inputAssets' in request) return request.inputAssets.map(({ role, source, assetId, sha256Hash }) =>
    ({ role, source, assetId, sha256: sha256Hash }));
  return request.keyframeAssetId
    ? [{ role: 'START_FRAME', source: 'GENERATED_ASSET', assetId: request.keyframeAssetId, sha256: null }]
    : null;
}

/** Resolve a reference only in the owning film and against the frozen checksum. */
async function uploadedEvidence(tx: TransactionSql, filmId: string, input: ManifestInput) {
  const [asset] = await tx`
    SELECT source_note AS source, license_url AS "licenseUrl", rights_confirmed_at AS "rightsConfirmedAt"
    FROM film_reference_assets WHERE film_id = ${filmId}
      AND id = ${input.assetId} AND sha256_hash = ${input.sha256}
  `;
  return { ...input, evidence: asset ?? null, missingEvidence: asset
    ? (asset.licenseUrl ? [] : ['LICENSE_URL']) : ['SOURCE_ASSET'] };
}

/** Project only public attribution fields from attempt and asset evidence. */
function attribution(evidence: GenerationEvidence, request: ReturnType<typeof frozenRequest>) {
  const { attemptId, provider, model, modelVersion, executionMode, attemptedAt, assetCreatedAt, provenance } = evidence;
  const missingEvidence = ['LICENSE'];
  if (!request) missingEvidence.push('FROZEN_REQUEST');
  if (!modelVersion) missingEvidence.push('MODEL_VERSION');
  if (!provenance) missingEvidence.push('PROVENANCE');
  if (request && requestInputs(request) === null) missingEvidence.push('FROZEN_INPUTS');
  return {
    attemptId, provider, model, modelVersion, executionMode, attemptedAt, assetCreatedAt, provenance,
    prompt: request?.prompt ?? null,
    negativePrompt: request && 'negativePrompt' in request ? request.negativePrompt : null,
    aiGenerated: executionMode === 'LIVE' && provenance === 'LIVE_PROVIDER' ? true : null,
    license: null,
    missingEvidence,
  };
}

/** Trace a frozen start frame to its own attempt and uploaded reference inputs. */
async function generatedEvidence(tx: TransactionSql, clip: GenerationEvidence, input: ManifestInput) {
  const [frame] = await tx<(GenerationEvidence & { hash: string })[]>`
    SELECT asset.sha256_hash AS hash, asset.created_at AS "assetCreatedAt",
      asset.metadata->>'provenance' AS provenance, asset.metadata->>'modelVersion' AS "modelVersion",
      attempt.id AS "attemptId", attempt.film_id AS "filmId", attempt.shot_revision_id AS "shotRevisionId",
      attempt.kind, attempt.provider, attempt.model, attempt.execution_mode AS "executionMode",
      attempt.created_at AS "attemptedAt", dispatch.payload->'request' AS request
    FROM assets asset JOIN attempts attempt ON attempt.id = asset.attempt_id AND attempt.film_id = asset.film_id
    LEFT JOIN dispatch_outbox dispatch ON dispatch.attempt_id = attempt.id
    WHERE asset.film_id = ${clip.filmId} AND asset.shot_revision_id = ${clip.shotRevisionId}
      AND asset.id = ${input.assetId} AND asset.kind = 'IMAGE' AND asset.verified
      AND attempt.kind = 'IMAGE' AND attempt.state = 'SUCCEEDED'
      ${input.sha256 ? tx`AND asset.sha256_hash = ${input.sha256}` : tx``}
  `;
  if (!frame) return { ...input, missingEvidence: ['SOURCE_ASSET'] };
  const request = frozenRequest(frame);
  const refs = requestInputs(request);
  const evidence = attribution(frame, request);
  return {
    ...input, ...evidence, sha256: frame.hash,
    missingEvidence: input.sha256 ? evidence.missingEvidence : [...evidence.missingEvidence, 'FROZEN_SOURCE_HASH'],
    inputs: refs && await Promise.all(refs.map(ref => ref.source === 'REFERENCE_UPLOAD'
      ? uploadedEvidence(tx, frame.filmId, ref)
      : { ...ref, missingEvidence: ['SOURCE_ASSET'] })),
  };
}

/** Build a versioned manifest for a completed, ownership-checked export job. */
export async function usageManifest(job: ExportJob) {
  return pgClient.begin('isolation level repeatable read read only', async tx => {
    const rows = await tx<(GenerationEvidence & {
      position: number; sceneId: string; shotId: string; assetId: string; sha256: string;
      reviewId: string; reviewedAt: Date; durationSeconds: number;
    })[]>`
      SELECT item.position, item.scene_id AS "sceneId", item.shot_id AS "shotId",
        item.shot_revision_id AS "shotRevisionId", item.asset_id AS "assetId", item.sha256_hash AS sha256,
        item.review_id AS "reviewId", item.duration_seconds AS "durationSeconds", review.created_at AS "reviewedAt",
        asset.created_at AS "assetCreatedAt", asset.metadata->>'provenance' AS provenance,
        asset.metadata->>'modelVersion' AS "modelVersion", attempt.id AS "attemptId",
        attempt.kind, attempt.provider, attempt.model, attempt.created_at AS "attemptedAt",
        item.film_id AS "filmId", item.execution_mode AS "executionMode", dispatch.payload->'request' AS request
      FROM export_snapshot_items item
      JOIN asset_reviews review ON review.id = item.review_id
      JOIN assets asset ON asset.id = item.asset_id AND asset.film_id = item.film_id
      JOIN attempts attempt ON attempt.id = asset.attempt_id AND attempt.film_id = item.film_id
      LEFT JOIN dispatch_outbox dispatch ON dispatch.attempt_id = attempt.id
      WHERE item.export_id = ${job.snapshotId} ORDER BY item.position
    `;
    const clips = await Promise.all(rows.map(async clip => {
      const { position, sceneId, shotId, shotRevisionId, assetId, sha256, reviewId, reviewedAt, durationSeconds } = clip;
      const request = frozenRequest(clip);
      const refs = requestInputs(request);
      const inputs = refs && await Promise.all(refs.map(ref => ref.source === 'REFERENCE_UPLOAD'
        ? uploadedEvidence(tx, clip.filmId, ref) : generatedEvidence(tx, clip, ref)));
      const evidence = attribution(clip, request);
      return {
        position, sceneId, shotId, shotRevisionId, assetId, sha256, reviewId, reviewedAt, durationSeconds,
        ...evidence, inputs,
        aiGenerated: evidence.aiGenerated ?? (clip.provenance === 'LOCAL_PIPELINE' &&
          inputs?.some(input => 'aiGenerated' in input && input.aiGenerated === true) ? true : null),
      };
    }));
    return {
      schemaVersion: '1', exportJobId: job.id, snapshotId: job.snapshotId, storyRevisionId: job.storyRevisionId,
      selectedAssetsHash: job.selectedAssetsHash, executionMode: job.executionMode, confirmedAt: job.createdAt,
      output: job.result, clips, audio: { voiceover: job.settings.voiceover, music: job.settings.music },
    };
  });
}
