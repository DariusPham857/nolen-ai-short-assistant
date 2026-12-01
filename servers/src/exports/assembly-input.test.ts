import { describe, expect, it } from 'vitest';
import { assertExportLineage, makeSrt } from './assembly-input.js';

describe('assembly inputs', () => {
  it('rejects replay and unknown ancestry in LIVE, including local pan/zoom', () => {
    expect(() => assertExportLineage('LIVE', 'LIVE', {
      provenance: 'LOCAL_PIPELINE', startFrameProvenance: 'REPLAY_FIXTURE',
    })).toThrow('LIVE export');
    expect(() => assertExportLineage('LIVE', 'LIVE', { provenance: 'LOCAL_PIPELINE' })).toThrow('LIVE export');
    expect(() => assertExportLineage('LIVE', 'REPLAY', { provenance: 'LIVE_PROVIDER' })).toThrow('LIVE export');
    expect(() => assertExportLineage('LIVE', 'LIVE', {
      provenance: 'LOCAL_PIPELINE', startFrameProvenance: 'LIVE_PROVIDER',
    })).not.toThrow();
    expect(() => assertExportLineage('LIVE', 'LIVE', { provenance: 'LIVE_PROVIDER' }, false)).toThrow('LIVE export');
    expect(() => assertExportLineage('LIVE', 'LIVE', { provenance: 'LIVE_PROVIDER' }, true)).not.toThrow();
  });

  it('writes separate, bounded, plain-text subtitle cues', () => {
    expect(makeSrt([{ startMs: 250, endMs: 1220, text: 'Xin chào' }], 30))
      .toBe('1\n00:00:00,250 --> 00:00:01,220\nXin chào\n');
    expect(() => makeSrt([{ startMs: 0, endMs: 30_001, text: 'Too long' }], 30)).toThrow();
    expect(() => makeSrt([{ startMs: 0, endMs: 1000, text: '<b>Markup</b>' }], 30)).toThrow();
  });
});
