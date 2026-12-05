'use client';
import { useEffect, useState, type ComponentProps } from 'react';
import { Button } from '../ui/button';
import { useVideoBuffers } from './use-video-buffers';
import { useWorkspaceLocale } from './workspace-locale';

/** Play the assembled local master through a seekable Blob URL and release it when replaced. */
export function BufferedVideo({ src, ...props }: Omit<ComponentProps<'video'>, 'src'> & { src: string }) {
  const buffer = useVideoBuffers(src);
  const { t, copy } = useWorkspaceLocale();
  const [decodeError, setDecodeError] = useState(false);
  useEffect(() => { setDecodeError(false); }, [src]);
  if (buffer.error || decodeError) return <div role="alert" className="space-y-2 p-3 text-center text-sm text-rose-200">
    <p>{t('mediaError')}</p><Button type="button" variant="outline" onClick={() => { setDecodeError(false); buffer.retry(); }}>{t('retry')}</Button>
  </div>;
  if (!buffer.url) return <div role="status" className="animate-pulse p-3 text-sm text-studio-400">{copy('Loading video assets…')}</div>;
  return <video {...props} src={buffer.url} data-media-url={src} onError={event => { setDecodeError(true); props.onError?.(event); }} />;
}
