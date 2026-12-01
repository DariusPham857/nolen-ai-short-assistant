import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { ApiFailure } from '../http/errors.js';
import type { StorageAdapter } from '../lib/storage.js';
import { assemblyDuration, makeSrt, type AssemblySettings } from './assembly-input.js';

const run = promisify(execFile);
const width = 720;
const height = 1280;
const maxOutputBytes = 64 * 1024 * 1024;

export type AssemblyClip = { filename: string; sha256Hash: string; durationSeconds: number };
export type AssemblyResult = { mp4Sha256: string; srtSha256: string; durationSeconds: number; width: number; height: number };

/** Name each stored output by its own checksum and its owning render job. */
export function assemblyFilename(jobId: string, checksum: string, format: 'mp4' | 'srt') {
  return `${jobId}-${checksum}.${format}`;
}

/** Hash bytes independently of their location or container format. */
export function sha256(bytes: Buffer | string) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Stage the exact verified bytes FFmpeg will consume. */
async function stage(
  storage: StorageAdapter, category: 'videos' | 'audio', filename: string, expected: string, target: string,
) {
  const source = storage.resolve(category, filename);
  const info = await stat(source).catch(() => null);
  if (!info?.isFile() || info.size > maxOutputBytes) {
    throw new ApiFailure(422, 'EXPORT_MEDIA_UNAVAILABLE', 'An export input is missing or exceeds the local media limit');
  }
  const bytes = await readFile(source);
  if (sha256(bytes) !== expected) {
    throw new ApiFailure(422, 'EXPORT_INPUT_HASH_MISMATCH', 'Stored media differs from the approved export input');
  }
  await writeFile(target, bytes);
}

/** Normalize each clip to its approved duration, then mux the audio and subtitles. */
export async function assembleFilm(
  storage: StorageAdapter, jobId: string, clips: AssemblyClip[], settings: AssemblySettings,
): Promise<AssemblyResult> {
  const seconds = assemblyDuration(clips);
  const srt = makeSrt(settings.subtitles, seconds);
  const dir = await mkdtemp(storage.resolve('exports', '.render-'));
  const ffmpeg = async (args: string[]) => {
    await run('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-filter_threads', '2', '-filter_complex_threads', '2', ...args],
      { cwd: dir, timeout: 90_000, maxBuffer: 128 * 1024, windowsHide: true });
  };
  try {
    await stage(storage, 'audio', `${settings.voiceover.sha256}.wav`, settings.voiceover.sha256, path.join(dir, 'voice.wav'));
    await stage(storage, 'audio', `${settings.music.sha256}.wav`, settings.music.sha256, path.join(dir, 'music.wav'));
    const normalized: string[] = [];
    for (const [index, clip] of clips.entries()) {
      await stage(storage, 'videos', clip.filename, clip.sha256Hash, path.join(dir, 'input.mp4'));
      const output = `shot-${index}.mp4`;
      await ffmpeg(['-y', '-protocol_whitelist', 'file', '-threads', '2', '-f', 'mov', '-i', 'input.mp4',
        '-map', '0:v:0', '-an', '-vf',
        `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,tpad=stop_mode=clone:stop_duration=${clip.durationSeconds}`,
        '-t', String(clip.durationSeconds), '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast',
        '-pix_fmt', 'yuv420p', '-maxrate', '8M', '-bufsize', '16M', output]);
      normalized.push(`file '${output}'`);
    }
    await writeFile(path.join(dir, 'timeline.txt'), normalized.join('\n'));
    await writeFile(path.join(dir, 'captions.srt'), srt);
    await ffmpeg(['-f', 'concat', '-safe', '1', '-protocol_whitelist', 'file', '-i', 'timeline.txt',
      '-f', 'wav', '-protocol_whitelist', 'file', '-i', 'voice.wav',
      '-f', 'wav', '-protocol_whitelist', 'file', '-i', 'music.wav',
      '-f', 'srt', '-i', 'captions.srt', '-filter_complex',
      '[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=0.85[vo];' +
      '[2:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=0.18[bgm];' +
      '[vo][bgm]amix=inputs=2:duration=longest:normalize=0,alimiter=latency=1,apad[audio]',
      '-map', '0:v:0', '-map', '[audio]', '-map', '3:s:0', '-t', String(seconds), '-c:v', 'copy',
      '-c:a', 'aac', '-c:s', 'mov_text', '-disposition:s:0', 'default', '-movflags', '+faststart',
      '-fs', String(maxOutputBytes), 'film.mp4']);
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format',
      '-of', 'json', 'film.mp4'], { cwd: dir, timeout: 10_000, maxBuffer: 64 * 1024, windowsHide: true });
    const probe = JSON.parse(stdout) as {
      streams: { codec_type: string; codec_name: string; width?: number; height?: number; duration?: string }[];
      format: { duration: string };
    };
    const video = probe.streams.find(stream => stream.codec_type === 'video');
    const audio = probe.streams.find(stream => stream.codec_type === 'audio');
    const duration = Number(probe.format.duration);
    const matches = (actual?: string) => Number.isFinite(Number(actual)) && Math.abs(Number(actual) - seconds) <= 0.1;
    if (!matches(probe.format.duration) || !matches(video?.duration) || !matches(audio?.duration) ||
        video?.codec_name !== 'h264' || video.width !== width || video.height !== height ||
        audio?.codec_name !== 'aac' || !probe.streams.some(stream => stream.codec_name === 'mov_text')) {
      throw new ApiFailure(422, 'EXPORT_OUTPUT_INVALID', 'Rendered MP4 failed duration or stream validation');
    }
    const mp4Sha256 = sha256(await readFile(path.join(dir, 'film.mp4')));
    const srtSha256 = sha256(srt);
    await rename(path.join(dir, 'film.mp4'), storage.resolve('exports', assemblyFilename(jobId, mp4Sha256, 'mp4')));
    await rename(path.join(dir, 'captions.srt'), storage.resolve('exports', assemblyFilename(jobId, srtSha256, 'srt')));
    return { mp4Sha256, srtSha256, durationSeconds: duration, width, height };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
