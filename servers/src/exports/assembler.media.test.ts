import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { StorageAdapter } from '../lib/storage.js';
import { assembleFilm, assemblyFilename, sha256 } from './assembler.js';

let dir: string;
let target: StorageAdapter;
let clipHash: string;
let settings: Parameters<typeof assembleFilm>[3];

/** Generate short synthetic inputs with real FFmpeg. */
function ffmpeg(...args: string[]) {
  return execFileSync('ffmpeg', ['-nostdin', '-v', 'error', ...args], { cwd: dir, timeout: 15_000 });
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'export-media-'));
  target = new StorageAdapter(dir);
  ffmpeg('-f', 'lavfi', '-i', 'color=blue:s=160x90:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'clip.mp4');
  const video = await readFile(path.join(dir, 'clip.mp4'));
  clipHash = (await target.write('videos', 'clip.mp4', video)).sha256;
  const track = async (name: string, duration: number) => {
    ffmpeg('-f', 'lavfi', '-i', `sine=frequency=480:duration=${duration}`, `${name}.wav`);
    const bytes = await readFile(path.join(dir, `${name}.wav`));
    const checksum = sha256(bytes);
    await target.write('audio', `${checksum}.wav`, bytes);
    return { source: name, license: 'Synthetic fixture', rightsConfirmed: true as const, sha256: checksum };
  };
  settings = { voiceover: await track('voice', 1), music: await track('music', 20),
    subtitles: [{ startMs: 0, endMs: 2000, text: 'Fixture' }] };
});

afterAll(async () => { if (dir) await rm(dir, { force: true, recursive: true }); });

it('publishes a verified 9:16 MP4 with music beyond the short voice-over and distinct subtitle hashes', async () => {
  const clips = [10, 10, 10].map(durationSeconds => ({ filename: 'clip.mp4', sha256Hash: clipHash, durationSeconds }));
  const result = await assembleFilm(target, 'one', clips, settings);
  const other = await assembleFilm(target, 'two', clips, {
    ...settings, subtitles: [{ startMs: 0, endMs: 2000, text: 'Different caption' }],
  });
  expect(result).toMatchObject({ durationSeconds: 30, width: 720, height: 1280 });
  expect(other.srtSha256).not.toBe(result.srtSha256);
  const output = target.resolve('exports', assemblyFilename('one', result.mp4Sha256, 'mp4'));
  expect(sha256(await readFile(output))).toBe(result.mp4Sha256);
  expect(await target.verify('exports', assemblyFilename('one', result.srtSha256, 'srt'), result.srtSha256)).toBe(true);
  const samples = ffmpeg('-ss', '8', '-i', output, '-t', '1', '-map', '0:a', '-ac', '1', '-f', 's16le', 'pipe:1');
  expect(samples.some(sample => sample !== 0)).toBe(true);
}, 120_000);

it('rejects tampered clip bytes before running FFmpeg on them', async () => {
  await expect(assembleFilm(target, 'tampered', [{ durationSeconds: 30, filename: 'clip.mp4', sha256Hash: 'a'.repeat(64) }], settings))
    .rejects.toMatchObject({ code: 'EXPORT_INPUT_HASH_MISMATCH' });
});
