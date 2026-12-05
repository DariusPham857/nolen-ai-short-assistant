'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReferenceAssetDto, StoryContent } from '@nolen/contracts';
import { buildPreviewTimeline, locatePreviewTime, type ProductionLens } from '../../lib/production-stage';
import type { MatrixRowData } from './production-matrix';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import { Button } from '../ui/button';
import { ReferenceAnchor } from '../workstation/reference-anchor';
import { useVideoBuffers } from '../workstation/use-video-buffers';
import { ChevronRightIcon } from '../workstation/icons';

/** Media-first stage and read-only timeline; all approval and dispatch stay in the existing controller. */
export function NlePreview({ rows, scenes, activeRow, selectedLens, reviewOpen, referenceAssets, referenceIds, onSelectShot }: {
  rows: MatrixRowData[];
  scenes: StoryContent['scenes'];
  activeRow: MatrixRowData;
  selectedLens: ProductionLens;
  reviewOpen: boolean;
  referenceAssets: ReferenceAssetDto[];
  referenceIds: string[];
  onSelectShot: (id: string) => void;
}) {
  const { t } = useWorkspaceLocale();
  const timeline = useMemo(() => buildPreviewTimeline(rows.map(row => ({ shotId: row.shotId,
    durationSeconds: row.spec.durationSeconds, media: row.media }))), [rows]);
  const activeIndex = Math.max(0, rows.findIndex(row => row.shotId === activeRow.shotId));
  const item = timeline[activeIndex];
  const total = timeline[timeline.length - 1]?.endSeconds ?? 0;
  const [position, setPosition] = useState(item?.startSeconds ?? 0);
  const [playing, setPlaying] = useState(false);
  const [sequenceRequested, setSequenceRequested] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [compare, setCompare] = useState(false);
  const [clipDuration, setClipDuration] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const positionRef = useRef(position);
  const waitingRef = useRef(false);
  const expectedSelection = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectShot);
  onSelectRef.current = onSelectShot;
  const timelineElementRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const selectedRef = useRef(activeRow.shotId);
  selectedRef.current = activeRow.shotId;
  const references = referenceAssets.filter(asset => referenceIds.includes(asset.id));
  const source = !sequenceRequested && selectedLens === 'keyframe' ? activeRow.media.previewKeyframe : item?.source;
  const following = timeline[activeIndex + 1]?.source;
  const buffer = useVideoBuffers(source?.kind === 'VIDEO' ? source.url : null, following?.kind === 'VIDEO' ? following.url : null);
  const mediaFailed = error || buffer.error;
  const sourceKey = `${source?.url ?? ''}:${selectedLens}:${retry}`;
  const sequenceSignature = timeline.map(segment => `${segment.shotId}:${segment.source?.url ?? ''}:${segment.durationSeconds}`).join('|');

  /** Seek without mutating the authoritative selected assets. */
  function seek(seconds: number, stop = true) {
    const located = locatePreviewTime(timeline, seconds);
    if (!located) return;
    const target = timeline[located.index];
    const nextPosition = target.startSeconds + located.offsetSeconds;
    positionRef.current = nextPosition;
    setPosition(nextPosition);
    if (stop) { setPlaying(false); setSequenceRequested(false); }
    setError(false);
    if (target.shotId !== activeRow.shotId) {
      expectedSelection.current = target.shotId;
      onSelectShot(target.shotId);
    } else if (videoRef.current && Number.isFinite(videoRef.current.duration)) {
      videoRef.current.currentTime = Math.min(located.offsetSeconds, Math.max(0, videoRef.current.duration - 0.001));
    }
  }

  useEffect(() => {
    if (expectedSelection.current === activeRow.shotId) { expectedSelection.current = null; return; }
    setPlaying(false);
    setSequenceRequested(false);
    setError(false);
    positionRef.current = item.startSeconds;
    setPosition(item.startSeconds);
  // Selection is stable by shot identity; media refresh must not reset the playhead.
  }, [activeRow.shotId]);

  useEffect(() => { setPlaying(false); setSequenceRequested(false); }, [selectedLens, sequenceSignature]);
  useEffect(() => {
    const element = timelineElementRef.current;
    const selected = element?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!element || !selected) return;
    const relativeLeft = selected.offsetLeft - element.offsetLeft;
    if (relativeLeft < element.scrollLeft) element.scrollLeft = relativeLeft;
    else if (relativeLeft + selected.offsetWidth > element.scrollLeft + element.clientWidth)
      element.scrollLeft = relativeLeft + selected.offsetWidth - element.clientWidth;
  }, [activeIndex]);
  useEffect(() => {
    setError(false);
    setClipDuration(null);
    waitingRef.current = source?.kind === 'VIDEO';
  }, [sourceKey, source?.kind]);

  /** Seek once metadata is known; a seek beyond a short clip holds its final decoded frame. */
  function syncVideo(video: HTMLVideoElement) {
    if (!Number.isFinite(video.duration)) return;
    const offset = Math.max(0, positionRef.current - item.startSeconds);
    video.currentTime = Math.min(offset, Math.max(0, video.duration - 0.04));
    if (!playingRef.current || offset >= video.duration) {
      video.pause();
      waitingRef.current = false;
      return;
    }
    void video.play().catch(() => {
      if (videoRef.current !== video || !playingRef.current) return;
      setPlaying(false); setError(true);
    });
  }

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!playing) { video.pause(); return; }
    if (video.readyState >= 1) syncVideo(video);
    return () => video.pause();
  }, [playing, sourceKey, buffer.url]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let previous = performance.now();
    function tick(now: number) {
      const elapsed = (now - previous) / 1000;
      previous = now;
      if (!waitingRef.current) {
        const items = timelineRef.current;
        const duration = items[items.length - 1]?.endSeconds ?? 0;
        const next = Math.min(duration, positionRef.current + elapsed);
        positionRef.current = next;
        setPosition(next);
        const located = locatePreviewTime(items, next);
        const target = located && items[located.index];
        if (target && target.shotId !== selectedRef.current) {
          waitingRef.current = true;
          expectedSelection.current = target.shotId;
          onSelectRef.current(target.shotId);
        }
        if (next >= duration) { setPlaying(false); return; }
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  useEffect(() => { if (buffer.error || reviewOpen) setPlaying(false); }, [buffer.error, reviewOpen]);

  const displayPosition = Math.max(item.startSeconds, Math.min(position, item.endSeconds));
  const pending = source?.review === 'PENDING_REVIEW';
  return <div className="nle-preview-layout"><section className="nle-stage min-w-0" data-testid="nle-preview">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-studio-800 px-4 py-3">
      <div><h2 className="text-sm font-semibold">{t('preview')}</h2><p className="text-xs text-studio-400">{t('browserPreview')}</p></div>
      <Button type="button" variant="outline" aria-pressed={compare} onClick={() => setCompare(value => !value)}>{t('compare')}</Button>
    </div>
    <div className={`nle-viewer ${compare ? 'nle-compare' : ''}`}>
      {compare && <ReferenceAnchor references={references} />}
      <div className="min-w-0 space-y-2">
        <div className="nle-media-heading flex flex-wrap justify-center gap-2 text-xs">
          {source?.attemptState && <span className="text-studio-300">{source.attemptState}</span>}
          {source?.provider && <span className="text-studio-400">{source.provider} · {source.executionMode}</span>}
          {source?.attemptState === 'SUCCEEDED' && <span className={pending ? 'text-amber-300' : 'text-emerald-300'}>{source.review}</span>}
          {source?.selected && source.review === 'APPROVED' && source.shotRevisionId && <span className="text-studio-400">{t('selected')}</span>}
        </div>
        <div className="nle-frame" data-testid="nle-frame">
          {mediaFailed ? <div role="alert" className="space-y-3 p-4 text-center text-sm text-rose-200"><p>{t('mediaError')}</p>
            <Button type="button" variant="outline" onClick={() => { setError(false); setRetry(value => value + 1); buffer.retry(); }}>{t('retry')}</Button></div>
            : source?.kind === 'VIDEO' ? buffer.url ? <video key={sourceKey} ref={videoRef} src={buffer.url} preload="auto" playsInline
              aria-label={t('preview')} onError={() => { setPlaying(false); setError(true); }}
              onWaiting={() => { waitingRef.current = true; }} onCanPlay={() => { waitingRef.current = false; }}
              onEnded={() => { waitingRef.current = false; }} onLoadedMetadata={event => {
                const video = event.currentTarget;
                setClipDuration(video.duration);
                syncVideo(video);
              }} /> : <div role="status" className="h-full w-full animate-pulse bg-studio-900" aria-label={t('preview')} />
            : source ? <img key={source.url} src={source.url} alt={`Shot ${activeRow.flatIndex + 1}`}
              onError={() => { setPlaying(false); setError(true); }} />
            : <p className="p-4 text-center text-sm text-studio-400">{t('missing')}</p>}
        </div>
        <div className="text-center text-xs text-amber-200">
          {pending && <span>{t('pending')} · </span>}{source?.kind === 'IMAGE' ? t('keyframeOnly') : !source ? t('missing') : ''}
        </div>
      </div>
    </div>
    {clipDuration !== null && Math.abs(clipDuration - item.durationSeconds) > 0.15 && <p role="status" className="px-4 text-xs text-amber-200">{t('durationMismatch')}</p>}
    <div className="flex flex-wrap items-center justify-center gap-2 px-3 py-3">
      <Button type="button" variant="outline" disabled={activeIndex === 0} aria-label={t('previous')} onClick={() => seek(timeline[activeIndex - 1].startSeconds)}><ChevronRightIcon className="size-4 rotate-180" /></Button>
      <Button type="button" disabled={mediaFailed} onClick={() => { if (displayPosition >= total) seek(0, false); setSequenceRequested(true); setPlaying(value => !value); }}>{playing ? t('pause') : t('play')}</Button>
      <Button type="button" variant="outline" disabled={activeIndex === rows.length - 1} aria-label={t('next')} onClick={() => seek(timeline[activeIndex + 1].startSeconds)}><ChevronRightIcon className="size-4" /></Button>
      <output className="font-mono text-xs text-studio-300">{displayPosition.toFixed(2)} / {total.toFixed(2)}s</output>
    </div>
    <label className="sr-only" htmlFor="nle-seek">{t('seek')}</label>
    <input id="nle-seek" type="range" min={0} max={total} step={0.01} value={displayPosition} onChange={event => seek(Number(event.target.value))} className="nle-seek" />
    </section>
    <div ref={timelineElementRef} className="nle-timeline" role="group" aria-label={t('scenes')}
      onKeyDown={event => {
        const index = event.key === 'ArrowLeft' ? Math.max(0, activeIndex - 1)
          : event.key === 'ArrowRight' ? Math.min(rows.length - 1, activeIndex + 1)
          : event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : null;
        if (index === null) return;
        event.preventDefault(); seek(timeline[index].startSeconds);
        event.currentTarget.querySelectorAll<HTMLButtonElement>('button')[index]?.focus();
      }}>
      {timeline.map((segment, index) => <button key={segment.shotId} type="button" aria-pressed={activeIndex === index}
        aria-label={`Shot ${index + 1} · ${segment.durationSeconds}s`} onClick={() => seek(segment.startSeconds)}
        className={`nle-segment ${activeIndex === index ? 'nle-segment-active' : ''}`}
        style={{ flexBasis: `${segment.durationSeconds * 48}px` }}>
        <span className="text-xs text-studio-400">{scenes[rows[index].sceneIndex]?.title}</span>
        <span className="text-sm font-medium">S{String(index + 1).padStart(2, '0')} · {segment.durationSeconds}s</span>
        <span className="text-xs text-studio-400">{segment.source?.review ?? t('missing')}</span>
      </button>)}
    </div>

  </div>;
}
