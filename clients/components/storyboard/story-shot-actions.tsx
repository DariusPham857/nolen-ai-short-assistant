import { useEffect, useId, useRef, useState } from 'react';
import { cameraAngleSchema, createShotSpecV2, type CameraAngle, type StoryContent } from '@nolen/contracts';
import { Button } from '../ui/button';
import { useWorkspaceLocale } from '../workstation/workspace-locale';

/** Existing draft operations belong to the row's shot, independently of editor selection. */
export function StoryShotActions({ content, sceneIndex, shotIndex, number, disabled, onEdit, onSelect }: {
  content: StoryContent; sceneIndex: number; shotIndex: number; number: number; disabled: boolean;
  onEdit: (change: (draft: StoryContent) => void) => void;
  onSelect: (scene: number, shot: number) => void;
}) {
  const { copy } = useWorkspaceLocale();
  const [open, setOpen] = useState(false);
  const [legacyAngle, setLegacyAngle] = useState<CameraAngle | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const scene = content.scenes[sceneIndex];
  const shot = scene.shots[shotIndex];
  const label = copy(`Actions for Shot ${number}`);

  /** Restore keyboard context after a completed action; outside clicks retain their own focus. */
  function close(restoreFocus = true) {
    setOpen(false); setLegacyAngle(null);
    if (restoreFocus) requestAnimationFrame(() => trigger.current?.focus());
  }
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) { setOpen(false); setLegacyAngle(null); }
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  /** Reorder within the same scene and keep the acted-on logical shot in the editor. */
  function move(delta: -1 | 1) {
    onEdit(draft => {
      const shots = draft.scenes[sceneIndex].shots;
      [shots[shotIndex], shots[shotIndex + delta]] = [shots[shotIndex + delta], shots[shotIndex]];
    });
    onSelect(sceneIndex, shotIndex + delta); close();
  }
  /** Legacy snapshots require an explicit angle before creating a new v2 shot. */
  function duplicate(angle?: CameraAngle) {
    onSelect(sceneIndex, shotIndex);
    if (shot.spec.schemaVersion === '1' && !angle) { setLegacyAngle('EYE_LEVEL'); return; }
    const spec = angle ? createShotSpecV2({ ...shot.spec, camera: { ...shot.spec.camera, angle } }) : structuredClone(shot.spec);
    onEdit(draft => { draft.scenes[sceneIndex].shots.splice(shotIndex + 1, 0, { clientRef: `shot-${crypto.randomUUID()}`, spec }); });
    close();
  }
  /** Keep the existing last-shot guard and move focus to a remaining selected row. */
  function remove() {
    const sceneElement = root.current?.closest('[data-testid="story-scene-card"]');
    onEdit(draft => { draft.scenes[sceneIndex].shots.splice(shotIndex, 1); });
    onSelect(sceneIndex, 0); close(false);
    requestAnimationFrame(() => sceneElement?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus());
  }
  return <div ref={root} className={`absolute right-2 top-2 ${open ? 'z-30' : 'z-10'}`}
    onKeyDown={event => { if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(false); }}>
    <Button ref={trigger} type="button" variant="outline" disabled={disabled} aria-label={label}
      aria-expanded={open} aria-controls={panelId} className="h-9 min-h-9 w-9 p-0 text-xl"
      onClick={() => { setOpen(value => !value); setLegacyAngle(null); }}>⋯</Button>
    {open && <div id={panelId} role="group" aria-label={label}
      className="absolute right-0 mt-1 w-[min(18rem,calc(100vw-4rem))] space-y-2 rounded-xl border border-studio-700 bg-studio-950 p-3 shadow-xl">
      <div className="grid gap-2">
        <Button type="button" variant="outline" disabled={shotIndex === 0} onClick={() => move(-1)}>{copy('Move shot up')}</Button>
        <Button type="button" variant="outline" disabled={shotIndex === scene.shots.length - 1} onClick={() => move(1)}>{copy('Move shot down')}</Button>
        <Button type="button" variant="outline" onClick={() => duplicate()}>{copy('Duplicate shot')}</Button>
        <Button type="button" variant="outline" disabled={scene.shots.length < 2} onClick={remove}>{copy('Remove shot')}</Button>
      </div>
      {legacyAngle && <div className="space-y-2 border-t border-studio-700 pt-2">
        <label>{copy('Select camera angle to duplicate legacy shot')}
          <select value={legacyAngle} onChange={event => setLegacyAngle(event.target.value as CameraAngle)}>
            {cameraAngleSchema.options.map(angle => <option key={angle} value={angle}>{angle}</option>)}
          </select>
        </label>
        <Button type="button" onClick={() => duplicate(legacyAngle)}>{copy('Confirm duplicate')}</Button>
        <Button type="button" variant="outline" onClick={() => setLegacyAngle(null)}>{copy('Cancel')}</Button>
      </div>}
      {content.scenes.length > 1 && <label className="block text-sm">{copy('Move to scene')}
        <select value={sceneIndex} onChange={event => {
          const tree = root.current?.closest('.story-scenes');
          const target = Number(event.target.value);
          const nextIndex = content.scenes[target].shots.length;
          onEdit(draft => { const [moved] = draft.scenes[sceneIndex].shots.splice(shotIndex, 1); draft.scenes[target].shots.push(moved); });
          onSelect(target, nextIndex); close(false);
          requestAnimationFrame(() => tree?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus());
        }}>{content.scenes.map((item, index) => <option key={item.clientRef} value={index}>{item.title}</option>)}</select>
      </label>}
    </div>}
  </div>;
}
