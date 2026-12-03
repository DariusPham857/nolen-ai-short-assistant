import { ApiFailure } from '../http/errors.js';
import { hash } from '../stories/domain.js';

export interface ExportClip {
  position: number;
  sceneId: string;
  shotId: string;
  shotRevisionId: string;
  assetId: string;
  sha256Hash: string;
  reviewId: string;
  executionMode: 'LIVE' | 'REPLAY';
  durationSeconds: number;
}

export interface ExportSelection {
  storyRevisionId: string;
  selectedAssetsHash: string;
  clips: ExportClip[];
}

export type ExportCandidate = Pick<ExportClip, 'sceneId' | 'shotId' | 'shotRevisionId' | 'durationSeconds'> & {
  selectedAssetId: string | null;
  selectedShotRevisionId: string | null;
  assetId: string | null;
  sha256Hash: string | null;
  verified: boolean | null;
  reviewId: string | null;
  decision: 'APPROVED' | 'REJECTED' | null;
  attemptState: string | null;
  executionMode: ExportClip['executionMode'] | null;
};

/** Resolve every ordered shot or reject the whole selection with specific blocking reasons. */
export function resolveExportSelection(storyRevisionId: string, candidates: ExportCandidate[]): ExportSelection {
  if (candidates.length === 0) throw new ApiFailure(422, 'EMPTY_STORY', 'Export requires at least one shot');
  const clips: ExportClip[] = [];
  const blockers: Array<{ shotId: string; position: number; reason: string }> = [];

  for (const [position, row] of candidates.entries()) {
    if (!row.selectedAssetId) {
      blockers.push({ shotId: row.shotId, position, reason: 'MISSING_SELECTION' });
    } else if (row.selectedShotRevisionId !== row.shotRevisionId || !row.assetId) {
      blockers.push({ shotId: row.shotId, position, reason: 'SHOT_REVISION_MISMATCH' });
    } else if (row.decision !== 'APPROVED' || !row.reviewId) {
      blockers.push({ shotId: row.shotId, position, reason: row.decision === 'REJECTED' ? 'REJECTED' : 'PENDING_REVIEW' });
    } else if (!row.verified || !row.sha256Hash || !/^[0-9a-f]{64}$/.test(row.sha256Hash) ||
        row.attemptState !== 'SUCCEEDED' || !row.executionMode) {
      blockers.push({ shotId: row.shotId, position, reason: 'UNVERIFIED_VIDEO' });
    } else {
      clips.push({
        position,
        sceneId: row.sceneId,
        shotId: row.shotId,
        shotRevisionId: row.shotRevisionId,
        assetId: row.assetId,
        sha256Hash: row.sha256Hash,
        reviewId: row.reviewId,
        executionMode: row.executionMode,
        durationSeconds: row.durationSeconds,
      });
    }
  }
  if (blockers.length > 0) {
    const code = blockers.some(x => x.reason === 'SHOT_REVISION_MISMATCH') ? 'REFERENCE_INCOMPATIBLE' : 'ASSET_NOT_APPROVED';
    throw new ApiFailure(422, code, 'Every shot requires a compatible, selected, approved video', blockers);
  }
  return { storyRevisionId, clips, selectedAssetsHash: hash({ storyRevisionId, clips }) };
}
