'use client';
import { useEffect, useRef, useState } from 'react';

type VideoBuffer = { controller: AbortController; objectUrl: string | null; failed: boolean; promise: Promise<void> };

/** Buffer only the current and next local video; Blob URLs provide seeking without changing whole-file API responses. */
export function useVideoBuffers(current: string | null, next: string | null = null) {
  const entries = useRef(new Map<string, VideoBuffer>());
  const [, refresh] = useState(0);
  const [retryVersion, setRetryVersion] = useState(0);

  useEffect(() => {
    let active = true;
    const wanted = new Set([current, next].filter((url): url is string => Boolean(url)));
    for (const [url, entry] of entries.current) {
      if (wanted.has(url)) continue;
      entry.controller.abort();
      if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);
      entries.current.delete(url);
    }
    for (const url of wanted) {
      let entry = entries.current.get(url);
      if (!entry) {
        const buffer: VideoBuffer = { controller: new AbortController(), objectUrl: null, failed: false, promise: Promise.resolve() };
        buffer.promise = (async () => {
          try {
            const response = await fetch(url, { signal: buffer.controller.signal });
            if (!response.ok) throw new Error('Video unavailable');
            const blob = await response.blob();
            if (!blob.size || !blob.type.startsWith('video/')) throw new Error('Invalid video media');
            if (!buffer.controller.signal.aborted) buffer.objectUrl = URL.createObjectURL(blob);
          } catch {
            if (!buffer.controller.signal.aborted) buffer.failed = true;
          }
        })();
        entries.current.set(url, buffer);
        entry = buffer;
      }
      void entry.promise.then(() => { if (active) refresh(value => value + 1); });
    }
    return () => { active = false; };
  }, [current, next, retryVersion]);

  useEffect(() => () => {
    for (const entry of entries.current.values()) {
      entry.controller.abort();
      if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);
    }
    entries.current.clear();
  }, []);

  /** Retry a read-only media download without altering attempt or review identity. */
  function retry() {
    const entry = current ? entries.current.get(current) : undefined;
    entry?.controller.abort();
    if (entry?.objectUrl) URL.revokeObjectURL(entry.objectUrl);
    if (current) entries.current.delete(current);
    setRetryVersion(value => value + 1);
  }
  const entry = current ? entries.current.get(current) : undefined;
  return { url: entry?.objectUrl ?? null, error: entry?.failed ?? false, retry };
}
