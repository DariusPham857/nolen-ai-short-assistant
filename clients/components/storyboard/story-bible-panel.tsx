'use client';
import { useEffect, useId } from 'react';
import type { BibleGroup, ReferenceAssetDto, StoryContent } from '@nolen/contracts';
import type { buildStoryShotUsage, StoryEntityLink, StoryShotLink } from '../../lib/gate1';
import { Button } from '../ui/button';
import { ImageIcon } from '../workstation/icons';

const inputClass = 'w-full rounded border border-zinc-700 bg-zinc-950 p-2 text-sm text-zinc-100';

const BIBLE_GROUPS: ReadonlyArray<{ key: BibleGroup; label: string }> = [
  { key: 'characters', label: 'Characters' },
  { key: 'wardrobes', label: 'Wardrobes' },
  { key: 'props', label: 'Props' },
  { key: 'locations', label: 'Locations' },
  { key: 'styleRefs', label: 'Style Refs' },
];

function SmallField({
  label,
  value,
  onChange,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  const id = useId();
  return (
    <div className="text-xs text-zinc-400 space-y-1">
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea
          id={id}
          className={inputClass}
          rows={2}
          value={value}
          onChange={e => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          className={inputClass}
          value={value}
          onChange={e => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

interface StoryBiblePanelProps {
  storyBible: StoryContent['storyBible'];
  referenceAssets: ReferenceAssetDto[];
  usage: ReturnType<typeof buildStoryShotUsage> | null;
  activeGroup: 'all' | BibleGroup;
  setActiveGroup: (group: 'all' | BibleGroup) => void;
  entityFocus: StoryEntityLink | null;
  entityIdPrefix: string;
  shotInspectorId: string;
  onOpenShot: (target: StoryShotLink) => void;
  refLabel: string;
  setRefLabel: (v: string) => void;
  refSourceNote: string;
  setRefSourceNote: (v: string) => void;
  refLicenseUrl: string;
  setRefLicenseUrl: (v: string) => void;
  refRightsConfirmed: boolean;
  setRefRightsConfirmed: (v: boolean) => void;
  setRefFile: (file: File | null) => void;
  refUploading: boolean;
  refError: string | null;
  bindSelections: Record<string, string>;
  setBindSelections: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onReferenceUpload: (e: React.FormEvent) => Promise<void>;
  onBindReference: (group: BibleGroup, defId: string) => void;
  onEditBible: (change: (bible: StoryContent['storyBible']) => void) => void;
}

/** Show current story links without implying that a provider used the asset. */
function UsedByShots({ shots = [], inspectorId, onOpenShot }: {
  shots?: StoryShotLink[];
  inspectorId: string;
  onOpenShot: (target: StoryShotLink) => void;
}) {
  return (
    <div className="mt-2 space-y-1 text-xs">
      <p className="text-zinc-300">
        {shots.length ? `Used by ${shots.length} ${shots.length === 1 ? 'shot' : 'shots'}` : 'No shots use this reference'}
      </p>
      {shots.length > 0 && (
        <ul className="flex flex-wrap gap-x-2" aria-label="Shots using this reference">
          {shots.map(shot => (
            <li key={shot.number}>
              <a href={`#${inspectorId}`} onClick={e => { e.preventDefault(); onOpenShot(shot); }}
                className="inline-flex min-h-8 items-center rounded px-1 text-amber-300 underline focus-visible:outline-2">
                Shot {shot.number}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * 5-group Story Bible cards with inline bound reference thumbnails and Reference Library uploader (UI-03).
 * Defaults to `All` (with `Characters` first) to keep `Bind reference` workflows ergonomic and deterministic.
 */
export function StoryBiblePanel({
  storyBible,
  referenceAssets,
  usage,
  activeGroup,
  setActiveGroup,
  entityFocus,
  entityIdPrefix,
  shotInspectorId,
  onOpenShot,
  refLabel,
  setRefLabel,
  refSourceNote,
  setRefSourceNote,
  refLicenseUrl,
  setRefLicenseUrl,
  refRightsConfirmed,
  setRefRightsConfirmed,
  setRefFile,
  refUploading,
  refError,
  bindSelections,
  setBindSelections,
  onReferenceUpload,
  onBindReference,
  onEditBible,
}: StoryBiblePanelProps) {
  useEffect(() => {
    if (!entityFocus) return;
    document.getElementById(`${entityIdPrefix}-${entityFocus.group}-${entityFocus.id}`)?.focus();
  }, [entityFocus, entityIdPrefix]);

  const visibleGroups =
    activeGroup === 'all' ? BIBLE_GROUPS : BIBLE_GROUPS.filter(g => g.key === activeGroup);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-zinc-100">
          Story Bible ({storyBible.schemaVersion === '2' ? 'v2' : 'v1'})
        </h2>
        <div role="tablist" aria-label="Story Bible groups" className="flex flex-wrap gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeGroup === 'all'}
            onClick={() => setActiveGroup('all')}
            className={`rounded border px-2 py-0.5 text-xs transition-colors ${
              activeGroup === 'all'
                ? 'border-amber-500/70 bg-amber-500/15 text-amber-200 font-medium'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            All
          </button>
          {BIBLE_GROUPS.map(g => (
            <button
              key={g.key}
              type="button"
              role="tab"
              aria-selected={activeGroup === g.key}
              onClick={() => setActiveGroup(g.key)}
              className={`rounded border px-2 py-0.5 text-xs transition-colors ${
                activeGroup === g.key
                  ? 'border-amber-500/70 bg-amber-500/15 text-amber-200 font-medium'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {g.label} ({storyBible[g.key].length})
            </button>
          ))}
        </div>
      </div>

      <SmallField
        label="Narrative and visual direction"
        value={storyBible.narrative}
        onChange={v =>
          onEditBible(b => {
            b.narrative = v;
          })
        }
        multiline
      />

      {/* Reference Library Upload & Gallery */}
      <section aria-label="Reference Library" className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <ImageIcon className="size-4 text-amber-400" />
            <span>Reference Library ({referenceAssets.length})</span>
          </h3>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
          <label className="block text-zinc-400 sm:col-span-2">
            Reference image (PNG/JPEG/WebP, 300–4096px)
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={e => setRefFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-xs text-zinc-300"
            />
          </label>
          <SmallField label="Reference label" value={refLabel} onChange={setRefLabel} />
          <SmallField label="Source note" value={refSourceNote} onChange={setRefSourceNote} />
          <div className="sm:col-span-2">
            <SmallField label="License URL (optional)" value={refLicenseUrl} onChange={setRefLicenseUrl} />
          </div>
          <label className="flex items-center gap-2 text-zinc-300 sm:col-span-2">
            <input
              type="checkbox"
              checked={refRightsConfirmed}
              onChange={e => setRefRightsConfirmed(e.target.checked)}
            />
            <span>I confirm commercial/reference usage rights</span>
          </label>
          {refError && (
            <p role="alert" className="text-rose-300 sm:col-span-2">
              {refError}
            </p>
          )}
          <div className="sm:col-span-2">
            <Button type="button" variant="outline" disabled={refUploading} onClick={e => void onReferenceUpload(e)}>
              {refUploading ? 'Uploading…' : 'Upload reference'}
            </Button>
          </div>
        </div>
        {referenceAssets.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2 pt-2 border-t border-zinc-800">
            {referenceAssets.map(ra => (
              <div key={ra.id} data-testid="story-reference-card" className="flex gap-2 rounded border border-zinc-800 bg-zinc-950/70 p-2 text-xs">
                <img
                  src={ra.mediaUrl}
                  alt={ra.label}
                  className="h-14 w-14 rounded object-cover border border-zinc-800 shrink-0"
                />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium text-zinc-200 truncate">{ra.label}</p>
                  <p className="text-[10px] font-mono text-zinc-400">
                    {ra.width}×{ra.height} · {ra.mimeType}
                  </p>
                  <p className="text-[10px] text-zinc-400 truncate">Source: {ra.sourceNote}</p>
                  <p className="text-[10px] text-emerald-400">Rights: {ra.rightsConfirmedBy}</p>
                  <UsedByShots shots={usage?.references.get(ra.id)} inspectorId={shotInspectorId} onOpenShot={onOpenShot} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5-Group Story Bible Cards */}
      <div className="space-y-5">
        {visibleGroups.map(({ key: group, label }) => (
          <section key={group} className="space-y-3 border-t border-zinc-800 pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {group} <span className="font-mono text-zinc-500">· {label} ({storyBible[group].length})</span>
              </h3>
              <Button
                type="button"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                onClick={() =>
                  onEditBible(b => {
                    const id = `ref-${crypto.randomUUID()}`;
                    if (b.schemaVersion === '2') {
                      const baseDef = {
                        id,
                        name: 'New definition',
                        description: 'Describe the identity',
                        referenceAssetIds: [] as string[],
                      };
                      if (group === 'props') b.props.push({ ...baseDef, hero: false });
                      else b[group].push(baseDef);
                    } else {
                      const baseDef = { id, name: 'New definition', description: 'Describe the identity' };
                      if (group === 'props') b.props.push({ ...baseDef, hero: false });
                      else b[group].push(baseDef);
                    }
                  })
                }
              >
                Add {group}
              </Button>
            </div>

            <div className="grid gap-3">
              {storyBible[group].map((d, i) => {
                const boundIds = 'referenceAssetIds' in d ? d.referenceAssetIds : [];
                const bindKey = `${group}:${d.id}`;
                const primaryThumb = boundIds
                  .map(id => referenceAssets.find(r => r.id === id))
                  .find((r): r is ReferenceAssetDto => Boolean(r));

                return (
                  <div
                    key={d.id}
                    id={`${entityIdPrefix}-${group}-${d.id}`}
                    tabIndex={-1}
                    aria-label={d.name}
                    data-testid={`bible-card-${group}-${d.id}`}
                    className="scroll-mt-56 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3 space-y-2.5 focus-visible:outline-2 focus-visible:outline-amber-400"
                  >
                    <div className="flex items-start gap-3">
                      {primaryThumb && (
                        <img
                          src={primaryThumb.mediaUrl}
                          alt={`${d.name} bound thumbnail`}
                          className="h-11 w-11 rounded object-cover border border-zinc-700 shrink-0 mt-1"
                        />
                      )}
                      <div className="flex-1 min-w-0 space-y-2">
                        <SmallField
                          label={`${group} ${i + 1} name (${d.id})`}
                          value={d.name}
                          onChange={v =>
                            onEditBible(b => {
                              b[group][i].name = v;
                            })
                          }
                        />
                        <SmallField
                          label={`${d.name} definition`}
                          value={d.description}
                          onChange={v =>
                            onEditBible(b => {
                              b[group][i].description = v;
                            })
                          }
                          multiline
                        />
                        {group === 'props' && (
                          <label className="inline-flex items-center text-xs text-zinc-300">
                            <input
                              type="checkbox"
                              checked={storyBible.props[i].hero}
                              onChange={e =>
                                onEditBible(b => {
                                  b.props[i].hero = e.target.checked;
                                })
                              }
                            />
                            Hero / brand-critical prop
                          </label>
                        )}
                      </div>
                    </div>

                    {usage?.entities.has(bindKey) && (
                      <UsedByShots shots={usage.entities.get(bindKey)} inspectorId={shotInspectorId} onOpenShot={onOpenShot} />
                    )}
                    <div className="space-y-1.5 rounded border border-zinc-800/80 bg-zinc-950/60 p-2 text-xs">
                      <p className="text-zinc-400">Bound references ({boundIds.length})</p>
                      {boundIds.map(refId => {
                        const meta = referenceAssets.find(r => r.id === refId);
                        return (
                          <div key={refId} className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {meta && (
                                <img
                                  src={meta.mediaUrl}
                                  alt={`${meta.label} reference`}
                                  className="h-7 w-7 rounded object-cover border border-zinc-800 shrink-0"
                                />
                              )}
                              <span className="truncate text-zinc-300">
                                {meta ? `${meta.label} (${meta.width}×${meta.height})` : refId}
                              </span>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-6 px-2 text-[10px] shrink-0"
                              onClick={() =>
                                onEditBible(b => {
                                  if (b.schemaVersion === '2') {
                                    const item = b[group][i] as { referenceAssetIds: string[] };
                                    item.referenceAssetIds = item.referenceAssetIds.filter(x => x !== refId);
                                  }
                                })
                              }
                            >
                              Unbind
                            </Button>
                          </div>
                        );
                      })}
                      {referenceAssets.length > 0 && (
                        <div className="flex gap-2 pt-1">
                          <select
                            aria-label={`Select reference for ${d.name}`}
                            className={`${inputClass} h-7 py-0 text-xs`}
                            value={bindSelections[bindKey] ?? referenceAssets[0].id}
                            onChange={e =>
                              setBindSelections(prev => ({ ...prev, [bindKey]: e.target.value }))
                            }
                          >
                            {referenceAssets.map(ra => (
                              <option key={ra.id} value={ra.id}>
                                {ra.label} ({ra.width}×{ra.height})
                              </option>
                            ))}
                          </select>
                          <Button
                            type="button"
                            variant="outline"
                            className="h-7 px-2 text-xs shrink-0"
                            onClick={() => onBindReference(group, d.id)}
                          >
                            Bind reference
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
