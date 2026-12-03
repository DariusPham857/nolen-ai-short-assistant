import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { canonicalStoryV2, type Expected } from '@nolen/contracts';
import { selectShotAsset } from '../assets/repository.js';
import { pgClient } from '../db/index.js';
import { migrateDatabase } from '../db/migrate.js';
import { createFilm } from '../films/repository.js';
import { command, readStoryboard } from '../stories/repository.js';
import { createExportSnapshot, previewExportSelection } from './repository.js';
import { enqueueExport, exportProof, processNextExport, readExportJob } from './render-jobs.js';

const operator = 'export-fixture-operator';
const rateId = randomUUID();
const imageRateId = randomUUID();
const fixtureHash = 'a'.repeat(64);

beforeAll(async () => {
  await migrateDatabase(process.env.DATABASE_URL!);
  await pgClient`INSERT INTO rate_card_snapshots
    (id, provider, model, operation, rate_type, unit_price_usd_micros, effective_at, expires_at, source_ref)
    VALUES (${rateId}, 'RUNWAY', 'fixture-model', 'VIDEO', 'PER_SECOND', 0, '2020-01-01', '2100-01-01', 'MODELED_ONLY'),
      (${imageRateId}, 'GEMINI', 'fixture-image', 'IMAGE', 'FIXED_PER_REQUEST', 0, '2020-01-01', '2100-01-01', 'MODELED_ONLY')`;
});

afterAll(async () => {
  await pgClient.end();
});

/** Produce an approved 36-second fixture through the real Story lifecycle. */
async function fixture() {
  const film = await createFilm({
    title: 'Export fixture', brief: 'A lamp is restored in three shots.', budgetLimitUsdMicros: '0',
    durationTargetSeconds: 36, aspectRatio: '9:16', styleNotes: null,
  }, randomUUID(), operator);
  const content = canonicalStoryV2();
  const shots = content.scenes[0]!.shots.slice(0, 3);
  for (const shot of shots) shot.spec.durationSeconds = 12;
  content.scenes[0]!.shots = [shots[0]!];
  content.scenes.push({ clientRef: 'second-scene', title: 'Second scene', shots: shots.slice(1) });
  let expected: Expected = { expectedStoryRevisionId: null, expectedStateVersion: 0 };
  for (const action of ['save', 'mark-planned', 'submit-review', 'approve']) {
    const receipt = await command(film.id, operator, randomUUID(), action, { ...expected, content });
    if (!('stateVersion' in receipt)) throw new Error('Expected a Story command receipt');
    expected = { expectedStoryRevisionId: receipt.storyRevisionId, expectedStateVersion: receipt.stateVersion };
  }
  const story = (await readStoryboard(film.id, operator)).active!;
  return { filmId: film.id, story, shots: story.content.scenes.flatMap(scene => scene.shots) };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

/** Seed verified fixture metadata and review evidence without provider calls or rendering. */
async function clip(f: Fixture, index: number, shotRevisionId?: string, liveFrameMode?: 'LIVE' | 'REPLAY') {
  const shotId = f.shots[index]!.id!;
  const revisionId = shotRevisionId ?? f.story.shotRevisions[shotId]!.id;
  const attemptId = randomUUID();
  const assetId = randomUUID();
  await pgClient.begin(async tx => {
    await tx`INSERT INTO attempts (id, film_id, story_revision_id, shot_revision_id, kind, provider, model,
      rate_card_snapshot_id, pricing_units, reservation_usd_micros, execution_mode, state)
      VALUES (${attemptId}, ${f.filmId}, ${f.story.id}, ${revisionId}, 'VIDEO', 'RUNWAY', 'fixture-model',
        ${rateId}, 12, 0, ${liveFrameMode ? 'LIVE' : 'REPLAY'}, 'SUCCEEDED')`;
    await tx`INSERT INTO assets (id, film_id, attempt_id, shot_revision_id, kind, storage_path, sha256_hash, mime_type, byte_size, metadata)
      VALUES (${assetId}, ${f.filmId}, ${attemptId}, ${revisionId}, 'VIDEO', 'videos/fixture.mp4', ${fixtureHash}, 'video/mp4', 100,
        ${JSON.stringify({ provenance: liveFrameMode ? 'LIVE_PROVIDER' : 'REPLAY_FIXTURE' })}::jsonb)`;
    if (liveFrameMode) {
      const frameAttemptId = randomUUID();
      const frameId = randomUUID();
      await tx`INSERT INTO attempts (id, film_id, story_revision_id, shot_revision_id, kind, provider, model,
        rate_card_snapshot_id, pricing_units, reservation_usd_micros, execution_mode, state)
        VALUES (${frameAttemptId}, ${f.filmId}, ${f.story.id}, ${revisionId}, 'IMAGE', 'GEMINI', 'fixture-image',
          ${imageRateId}, 1, 0, ${liveFrameMode}, 'SUCCEEDED')`;
      await tx`INSERT INTO assets (id, film_id, attempt_id, shot_revision_id, kind, storage_path, sha256_hash, mime_type, byte_size, metadata)
        VALUES (${frameId}, ${f.filmId}, ${frameAttemptId}, ${revisionId}, 'IMAGE', 'keyframes/fixture.png', ${fixtureHash}, 'image/png',
          100, ${JSON.stringify({ provenance: liveFrameMode === 'LIVE' ? 'LIVE_PROVIDER' : 'REPLAY_FIXTURE' })}::jsonb)`;
      const payload = { request: { schemaVersion: '2', executionMode: 'LIVE', inputAssets: [
        { source: 'GENERATED_ASSET', role: 'START_FRAME', assetId: frameId, sha256Hash: fixtureHash },
      ] } };
      await tx`INSERT INTO dispatch_outbox (id, attempt_id, queue_name, payload, status, enqueue_outcome)
        VALUES (${randomUUID()}, ${attemptId}, 'live:generation:dispatch', ${JSON.stringify(payload)}::jsonb, 'DELIVERED', 'WORKER_CONFIRMED')`;
    }
    await tx`INSERT INTO asset_reviews (id, asset_id, film_id, shot_revision_id, actor_id, decision)
      VALUES (${randomUUID()}, ${assetId}, ${f.filmId}, ${revisionId}, ${operator}, 'APPROVED')`;
  });
  return { shotId, revisionId, assetId };
}

/** Explicitly select a fixture asset through the production selection command. */
async function select(f: Fixture, index: number) {
  const result = await clip(f, index);
  await selectShotAsset(f.filmId, result.shotId, operator, { kind: 'VIDEO', assetId: result.assetId });
  return result;
}

/** Assert no partial export survives a failed confirmation. */
async function expectNoSnapshot(f: Fixture) {
  const snapshots = await pgClient`SELECT id FROM export_snapshots WHERE film_id = ${f.filmId}`;
  expect(snapshots).toHaveLength(0);
}

describe('T-028 export snapshot', () => {
  it('freezes canonical scene and shot order, exact selected hashes, and reuses identical confirmations', async () => {
    const f = await fixture();
    const last = await select(f, 2);
    const first = await select(f, 0);
    const middle = await select(f, 1);
    await clip(f, 0);
    const preview = await previewExportSelection(f.filmId, operator, f.story.id);
    expect(preview.clips.map(item => [item.position, item.assetId, item.sha256Hash])).toEqual([
      [0, first.assetId, fixtureHash], [1, middle.assetId, fixtureHash], [2, last.assetId, fixtureHash],
    ]);
    const input = { storyRevisionId: f.story.id, expectedSelectedAssetsHash: preview.selectedAssetsHash };
    const [snapshot, retry] = await Promise.all([
      createExportSnapshot(f.filmId, operator, input),
      createExportSnapshot(f.filmId, operator, input),
    ]);
    expect(snapshot.clips).toEqual(preview.clips);
    expect(retry).toEqual(snapshot);

    await select(f, 0);
    await pgClient`INSERT INTO asset_reviews (id, asset_id, film_id, shot_revision_id, actor_id, decision, reason)
      VALUES (${randomUUID()}, ${first.assetId}, ${f.filmId}, ${first.revisionId}, ${operator}, 'REJECTED', 'Later review')`;
    const rows = await pgClient`SELECT asset_id, sha256_hash, review_id FROM export_snapshot_items
      WHERE export_id = ${snapshot.id} ORDER BY position`;
    expect(rows).toEqual(preview.clips.map(item => ({
      asset_id: item.assetId, sha256_hash: item.sha256Hash, review_id: item.reviewId,
    })));
    await expect(pgClient`DELETE FROM export_snapshot_items WHERE export_id = ${snapshot.id}`).rejects.toThrow();
    await expect(pgClient`DELETE FROM export_snapshots WHERE id = ${snapshot.id}`).rejects.toThrow();
  });

  it('blocks a missing selection even when an unselected approved clip exists', async () => {
    const f = await fixture();
    await select(f, 1);
    const missing = await clip(f, 2);
    await expect(createExportSnapshot(f.filmId, operator, {
      storyRevisionId: f.story.id, expectedSelectedAssetsHash: fixtureHash,
    })).rejects.toMatchObject({ status: 422, code: 'ASSET_NOT_APPROVED',
      details: [
        { shotId: f.shots[0]!.id, position: 0, reason: 'MISSING_SELECTION' },
        { shotId: missing.shotId, position: 2, reason: 'MISSING_SELECTION' },
      ] });
    await expectNoSnapshot(f);
  });

  it('blocks a selected clip whose latest review rejects it', async () => {
    const f = await fixture();
    await select(f, 0);
    await select(f, 1);
    const rejected = await select(f, 2);
    const preview = await previewExportSelection(f.filmId, operator, f.story.id);
    // Preserve the stale selection row to prove snapshot validation checks the latest review itself.
    await pgClient`INSERT INTO asset_reviews (id, asset_id, film_id, shot_revision_id, actor_id, decision, reason)
      VALUES (${randomUUID()}, ${rejected.assetId}, ${f.filmId}, ${rejected.revisionId}, ${operator}, 'REJECTED', 'Fixture rejection')`;
    await expect(createExportSnapshot(f.filmId, operator, {
      storyRevisionId: f.story.id, expectedSelectedAssetsHash: preview.selectedAssetsHash,
    })).rejects.toMatchObject({ status: 422, code: 'ASSET_NOT_APPROVED',
      details: [{ shotId: rejected.shotId, reason: 'REJECTED' }] });
    await expectNoSnapshot(f);
  });

  it('blocks an approved selection that points to a different ShotRevision', async () => {
    const f = await fixture();
    await select(f, 0);
    await select(f, 1);
    const shotId = f.shots[2]!.id!;
    const otherRevision = randomUUID();
    await pgClient`INSERT INTO shot_revisions (id, film_id, shot_id, spec, dependency_hash, policy)
      SELECT ${otherRevision}, film_id, shot_id, spec, 'different-dependency', policy FROM shot_revisions
      WHERE id = ${f.story.shotRevisions[shotId]!.id}`;
    const stale = await clip(f, 2, otherRevision);
    await pgClient`INSERT INTO shot_asset_selections (story_revision_id, shot_id, kind, shot_revision_id, asset_id, film_id, selected_by)
      VALUES (${f.story.id}, ${shotId}, 'VIDEO', ${otherRevision}, ${stale.assetId}, ${f.filmId}, ${operator})`;
    await expect(createExportSnapshot(f.filmId, operator, {
      storyRevisionId: f.story.id, expectedSelectedAssetsHash: fixtureHash,
    })).rejects.toMatchObject({ status: 422, code: 'REFERENCE_INCOMPATIBLE',
      details: [{ shotId, reason: 'SHOT_REVISION_MISMATCH' }] });
    await expectNoSnapshot(f);
  });

  it('rejects a fingerprint after another approved clip is selected and rejects a superseded story', async () => {
    const f = await fixture();
    for (const index of [0, 1, 2]) await select(f, index);
    const preview = await previewExportSelection(f.filmId, operator, f.story.id);
    const input = { storyRevisionId: f.story.id, expectedSelectedAssetsHash: preview.selectedAssetsHash };
    await select(f, 0);
    await expect(createExportSnapshot(f.filmId, operator, input)).rejects.toMatchObject({ status: 409, code: 'STALE_SELECTION' });
    for (const shot of f.shots) shot.expectedShotRevisionId = f.story.shotRevisions[shot.id!]!.id;
    await command(f.filmId, operator, randomUUID(), 'save', {
      expectedStoryRevisionId: f.story.id, expectedStateVersion: f.story.stateVersion, content: f.story.content,
    });
    await expect(createExportSnapshot(f.filmId, operator, input)).rejects.toMatchObject({ status: 409, code: 'STALE_REVISION' });
    const successor = (await readStoryboard(f.filmId, operator)).active!;
    await expect(previewExportSelection(f.filmId, operator, successor.id))
      .rejects.toMatchObject({ status: 409, code: 'CURRENT_APPROVAL_REQUIRED' });
    await expectNoSnapshot(f);
  });
});

describe('T-029–030 export render jobs', () => {
  const track = { source: 'Fixture', license: 'Synthetic test material', rightsConfirmed: true as const, sha256: fixtureHash };
  const settings = { voiceover: track, music: track, subtitles: [{ startMs: 0, endMs: 1000, text: 'Fixture' }] };

  it('atomically admits an eligible replay job, serves its exact proof, and rejects LIVE replay ancestry', async () => {
    const f = await fixture();
    await Promise.all([select(f, 0), select(f, 1), select(f, 2)]);
    const preview = await previewExportSelection(f.filmId, operator, f.story.id);
    const input = { storyRevisionId: f.story.id, expectedSelectedAssetsHash: preview.selectedAssetsHash };
    await expect(enqueueExport(f.filmId, operator, 'LIVE', input, settings))
      .rejects.toMatchObject({ code: 'LIVE_EXPORT_LINEAGE_REQUIRED' });
    await expectNoSnapshot(f);
    const [jobId, retry] = await Promise.all([
      enqueueExport(f.filmId, operator, 'REPLAY', input, settings),
      enqueueExport(f.filmId, operator, 'REPLAY', input, settings),
    ]);
    expect(retry).toBe(jobId);
    expect(await readExportJob(f.filmId, 'different-operator', { jobId })).toBeNull();
    let renderCalls = 0;
    const render: Parameters<typeof processNextExport>[0] = async (_storage, id, clips, frozenSettings) => {
      renderCalls++;
      expect(id).toBe(jobId);
      expect(clips.map(clip => clip.sha256Hash)).toEqual(preview.clips.map(clip => clip.sha256Hash));
      expect(frozenSettings).toEqual(settings);
      return { mp4Sha256: fixtureHash, srtSha256: 'b'.repeat(64), durationSeconds: 36, width: 720, height: 1280 };
    };
    expect(await Promise.all([processNextExport(render), processNextExport(render)])).toContain(true);
    expect(renderCalls).toBe(1);
    const job = (await readExportJob(f.filmId, operator, { jobId }))!;
    expect(job).toMatchObject({ state: 'SUCCEEDED', executionMode: 'REPLAY' });
    const proof = await exportProof(job);
    expect(proof.storyApproval.evidence.decision).toBe('APPROVED');
    expect(proof.clips.map(clip => clip.reviewId)).toEqual(preview.clips.map(clip => clip.reviewId));
  });

  it('takes remote LIVE clip ancestry from the frozen dispatch input', async () => {
    const f = await fixture();
    async function selectLiveVideo(index: number, frameMode: 'LIVE' | 'REPLAY') {
      const selected = await clip(f, index, undefined, frameMode);
      await selectShotAsset(f.filmId, selected.shotId, operator, { kind: 'VIDEO', assetId: selected.assetId });
    }
    async function enqueueLive() {
      const preview = await previewExportSelection(f.filmId, operator, f.story.id);
      return enqueueExport(f.filmId, operator, 'LIVE', {
        storyRevisionId: f.story.id, expectedSelectedAssetsHash: preview.selectedAssetsHash,
      }, settings);
    }
    await selectLiveVideo(0, 'LIVE');
    await selectLiveVideo(1, 'LIVE');
    await selectLiveVideo(2, 'REPLAY');
    await expect(enqueueLive()).rejects.toMatchObject({ code: 'LIVE_EXPORT_LINEAGE_REQUIRED' });
    await expectNoSnapshot(f);
    await selectLiveVideo(2, 'LIVE');
    const jobId = await enqueueLive();
    expect(await readExportJob(f.filmId, operator, { jobId })).toMatchObject({ executionMode: 'LIVE', state: 'QUEUED' });
    // Settle the test job so subsequent suites cannot pick it up in this database.
    await processNextExport(async () => { throw new Error('fixture stops before FFmpeg'); });
  });
});
