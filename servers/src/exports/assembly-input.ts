import { z } from 'zod';
import { ApiFailure } from '../http/errors.js';

export const shaSchema = z.string().regex(/^[a-f0-9]{64}$/);
const cueSchema = z.object({
  startMs: z.number().int().min(0).max(60_000),
  endMs: z.number().int().min(1).max(60_000),
  text: z.string().trim().min(1).max(400).regex(/^[^<>\u0000-\u001f\u007f]+$/u),
});
const provenanceSchema = z.object({
  source: z.string().trim().min(1).max(500),
  license: z.string().trim().min(1).max(500),
  rightsConfirmed: z.literal(true),
});
export const assemblyInputSchema = z.object({
  storyRevisionId: z.string().uuid(),
  expectedSelectedAssetsHash: shaSchema,
  voiceover: provenanceSchema,
  music: provenanceSchema,
  subtitles: z.array(cueSchema).min(1).max(120),
});
export type AssemblyAudio = z.infer<typeof provenanceSchema> & { sha256: string };
export type AssemblySettings = {
  voiceover: AssemblyAudio;
  music: AssemblyAudio;
  subtitles: z.infer<typeof cueSchema>[];
};

/** Reject replay-derived or unknown clip lineage in LIVE exports. */
export function assertExportLineage(
  mode: 'LIVE' | 'REPLAY', clipMode: string, metadata: unknown, hasLiveProviderStartFrame = false,
) {
  if (mode === 'REPLAY') return;
  const info = metadata as { provenance?: string; startFrameProvenance?: string } | null;
  if (clipMode === 'LIVE' && (
    (info?.provenance === 'LIVE_PROVIDER' && hasLiveProviderStartFrame &&
      (info.startFrameProvenance === undefined || info.startFrameProvenance === 'LIVE_PROVIDER')) ||
    (info?.provenance === 'LOCAL_PIPELINE' && info.startFrameProvenance === 'LIVE_PROVIDER')
  )) return;
  throw new ApiFailure(422, 'LIVE_EXPORT_LINEAGE_REQUIRED', 'LIVE export requires verified LIVE lineage for every clip');
}

/** Check the duration of the ordered, confirmed timeline. */
export function assemblyDuration(clips: { durationSeconds: number }[]) {
  const seconds = clips.reduce((sum, clip) => sum + clip.durationSeconds, 0);
  if (seconds < 30 || seconds > 60) {
    throw new ApiFailure(422, 'EXPORT_DURATION_INVALID', 'Export duration must be between 30 and 60 seconds');
  }
  return seconds;
}

/** Produce plain-text SubRip with ordered, nonoverlapping cues inside the timeline. */
export function makeSrt(rawCues: z.infer<typeof cueSchema>[], durationSeconds: number) {
  const timecode = (ms: number) => new Date(ms).toISOString().slice(11, 23).replace('.', ',');
  let previousEnd = 0;
  return rawCues.map((rawCue, index) => {
    const cue = cueSchema.parse(rawCue);
    if (cue.startMs < previousEnd || cue.endMs <= cue.startMs || cue.endMs > durationSeconds * 1000) {
      throw new ApiFailure(422, 'INVALID_SUBTITLE_TIMING', 'Subtitle cues must be ordered and inside the film duration');
    }
    previousEnd = cue.endMs;
    return `${index + 1}\n${timecode(cue.startMs)} --> ${timecode(cue.endMs)}\n${cue.text}\n`;
  }).join('\n');
}
