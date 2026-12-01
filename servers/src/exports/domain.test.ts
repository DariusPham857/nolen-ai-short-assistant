import { describe, expect, it } from 'vitest';
import { resolveExportSelection, type ExportCandidate } from './domain.js';

const candidate: ExportCandidate = {
  sceneId: 'scene', shotId: 'shot', shotRevisionId: 'revision', durationSeconds: 12,
  selectedAssetId: 'asset', selectedShotRevisionId: 'revision', assetId: 'asset',
  sha256Hash: 'a'.repeat(64), verified: true, reviewId: 'review', decision: 'APPROVED',
  attemptState: 'SUCCEEDED', executionMode: 'REPLAY',
};

describe('resolveExportSelection', () => {
  it('binds the fingerprint to canonical order, asset hash, and review evidence', () => {
    const next = { ...candidate, shotId: 'second' };
    const original = resolveExportSelection('story', [candidate, next]);
    expect(original.clips.map(clip => clip.position)).toEqual([0, 1]);
    expect(resolveExportSelection('story', [next, candidate]).selectedAssetsHash).not.toBe(original.selectedAssetsHash);
    expect(resolveExportSelection('story', [candidate, { ...next, sha256Hash: 'b'.repeat(64) }]).selectedAssetsHash)
      .not.toBe(original.selectedAssetsHash);
    expect(resolveExportSelection('story', [candidate, { ...next, reviewId: 'new-review' }]).selectedAssetsHash)
      .not.toBe(original.selectedAssetsHash);
  });

  it('reports all missing, pending and unverified shots in order', () => {
    expect(() => resolveExportSelection('story', [
      { ...candidate, shotId: 'missing', selectedAssetId: null },
      { ...candidate, shotId: 'pending', reviewId: null, decision: null },
      { ...candidate, shotId: 'unverified', verified: false },
    ])).toThrow(expect.objectContaining({
      code: 'ASSET_NOT_APPROVED',
      details: [
        { shotId: 'missing', reason: 'MISSING_SELECTION' },
        { shotId: 'pending', reason: 'PENDING_REVIEW' },
        { shotId: 'unverified', reason: 'UNVERIFIED_VIDEO' },
      ],
    }));
  });
});
