'use client';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import { useId, type ReactNode } from 'react';
import { ChevronRightIcon } from '../workstation/icons';

export type StorySectionKey = 'script' | 'narrative' | 'references' | 'characters' | 'wardrobes' | 'props' | 'locations' | 'styleRefs';
export const STORY_SECTION_KEYS: StorySectionKey[] = ['script', 'narrative', 'references', 'characters', 'wardrobes', 'props', 'locations', 'styleRefs'];
export type StorySections = Record<StorySectionKey, boolean>;

/** Presentation state only: opening sections never changes the story draft. */
export function initialStorySections(): StorySections {
  return { script: true, narrative: false, references: false, characters: true, wardrobes: false, props: false, locations: false, styleRefs: false };
}

/** Build a complete disclosure map for the expand/collapse-all controls. */
export function allStorySections(open: boolean): StorySections {
  const sections = initialStorySections();
  for (const key of STORY_SECTION_KEYS) sections[key] = open;
  return sections;
}

/** Native disclosure with mounted form controls, keyboard support and a compact visual summary. */
export function StorySection({ sectionKey, title, open, onOpenChange, count, preview, thumbnails = [], status, disabled, children }: {
  sectionKey: StorySectionKey; title: string; open: boolean; onOpenChange: (open: boolean) => void;
  count?: number; preview?: string; thumbnails?: { id: string; mediaUrl: string; label: string }[];
  status?: string; disabled?: boolean; children: ReactNode;
}) {
  const { copy } = useWorkspaceLocale();
  const id = useId();
  return (
    <details open={open} data-story-section data-testid={`story-section-${sectionKey}`} className="min-w-0 border-b border-studio-800">
      <summary aria-expanded={open} aria-controls={id} onClick={event => { event.preventDefault(); onOpenChange(!open); }}
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded px-2 py-2 text-sm text-studio-100 hover:bg-studio-900 focus-visible:outline-2 focus-visible:outline-lavender [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon className={`size-4 shrink-0 ${open ? 'rotate-90' : ''}`} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2"><span className="font-semibold">{copy(title)}</span>{count !== undefined && <span className="text-xs text-studio-400">{count} {count === 1 ? 'item' : 'items'}</span>}</span>
          {!open && preview !== undefined && <span className="block truncate text-xs text-studio-400">{preview.trim() || copy("No content yet")}</span>}
          {status && <span role="status" className="block text-xs text-amber-300">{copy(status)}</span>}
        </span>
        {!open && <span className="flex shrink-0 gap-1">{thumbnails.slice(0, 3).map(image => <img key={image.id} src={image.mediaUrl} alt={image.label} className="size-7 rounded border border-studio-700 object-cover" />)}</span>}
      </summary>
      <div id={id} hidden={!open} className="min-w-0 px-2 pb-4 pt-2">
        <fieldset disabled={disabled} className="min-w-0 space-y-3">{children}</fieldset>
      </div>
    </details>
  );
}
