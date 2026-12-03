import { Hono } from 'hono';
import { getEnv } from '../config/env.js';
import { assemblyFilename, sha256 } from '../exports/assembler.js';
import { assemblyDuration, assemblyInputSchema } from '../exports/assembly-input.js';
import { enqueueExport, exportProof, readExportJob, saveExportAudio } from '../exports/render-jobs.js';
import { previewExportSelection } from '../exports/repository.js';
import { usageManifest } from '../exports/usage-manifest.js';
import { storage } from '../lib/storage.js';
import { readStoryboard } from '../stories/repository.js';
import { boundedFormData, installBoundary, requireOperator, resourceId } from './boundary.js';
import { ApiFailure } from './errors.js';

const base = '/api/films/:filmId/export';

/** Route the Producer's preview, confirmation, status, and evidence downloads. */
export function createExportApi() {
  const api = new Hono();
  installBoundary(api);
  api.get(base, async c => {
    const operator = await requireOperator(c);
    const filmId = resourceId(c.req.param('filmId'));
    const { active } = await readStoryboard(filmId, operator);
    if (!active) throw new ApiFailure(409, 'CURRENT_APPROVAL_REQUIRED', 'Approve the active story before exporting');
    const selection = await previewExportSelection(filmId, operator, active.id);
    const latest = await readExportJob(filmId, operator, { revisionId: active.id });
    return c.json({ selection, durationSeconds: assemblyDuration(selection.clips), executionMode: getEnv().EXECUTION_MODE, latest });
  });

  api.post(base, async c => {
    const operator = await requireOperator(c);
    const filmId = resourceId(c.req.param('filmId'));
    const form = await boundedFormData(c.req.raw, 24 * 1024 * 1024 + 128 * 1024);
    const voiceover = form.get('voiceover');
    const music = form.get('music');
    const raw = form.get('settings');
    if (!(voiceover instanceof File) || !(music instanceof File) || typeof raw !== 'string' || raw.length > 64 * 1024 ||
        [...form.entries()].length !== 3) {
      throw new ApiFailure(422, 'EXPORT_INPUTS_REQUIRED', 'Provide two WAV tracks and export settings');
    }
    let submitted: unknown;
    try { submitted = JSON.parse(raw); }
    catch { throw new ApiFailure(400, 'INVALID_JSON', 'Malformed export settings'); }
    const input = assemblyInputSchema.parse(submitted);
    const voiceHash = await saveExportAudio(Buffer.from(await voiceover.arrayBuffer()));
    const musicHash = await saveExportAudio(Buffer.from(await music.arrayBuffer()));
    const id = await enqueueExport(filmId, operator, getEnv().EXECUTION_MODE, input, {
      voiceover: { ...input.voiceover, sha256: voiceHash },
      music: { ...input.music, sha256: musicHash },
      subtitles: input.subtitles,
    });
    return c.json({ id }, 202);
  });

  api.get(`${base}/:jobId`, async c => {
    const job = await readExportJob(resourceId(c.req.param('filmId')), await requireOperator(c), {
      jobId: resourceId(c.req.param('jobId')),
    });
    if (!job) throw new ApiFailure(404, 'EXPORT_NOT_FOUND', 'Export not found');
    return c.json(job);
  });

  api.get(`${base}/:jobId/download/:format`, async c => {
    const job = await readExportJob(resourceId(c.req.param('filmId')), await requireOperator(c), {
      jobId: resourceId(c.req.param('jobId')),
    });
    if (!job?.result) throw new ApiFailure(404, 'EXPORT_NOT_FOUND', 'Completed export not found');
    const format = c.req.param('format');
    if (format === 'manifest') {
      const prefix = job.executionMode === 'REPLAY' ? 'REPLAY-' : '';
      c.header('Content-Disposition', `attachment; filename="${prefix}ai-usage-manifest.json"`);
      c.header('Cache-Control', 'no-store');
      return c.json(await usageManifest(job));
    }
    if (format === 'proof') {
      c.header('Content-Disposition', 'attachment; filename="approval-proof.json"');
      return c.json(await exportProof(job));
    }
    if (format !== 'mp4' && format !== 'srt') throw new ApiFailure(404, 'EXPORT_NOT_FOUND', 'Export file not found');
    const checksum = format === 'mp4' ? job.result.mp4Sha256 : job.result.srtSha256;
    const data = await storage.read('exports', assemblyFilename(job.id, checksum, format)).catch(() => null);
    if (!data || sha256(data) !== checksum) {
      throw new ApiFailure(409, 'EXPORT_OUTPUT_UNAVAILABLE', 'The stored export could not be verified');
    }
    const prefix = job.executionMode === 'REPLAY' ? 'REPLAY-' : '';
    return new Response(new Uint8Array(data), { headers: {
      'Content-Type': format === 'mp4' ? 'video/mp4' : 'application/x-subrip; charset=utf-8',
      'Content-Disposition': `attachment; filename="${prefix}film.${format}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    } });
  });
  return api;
}
