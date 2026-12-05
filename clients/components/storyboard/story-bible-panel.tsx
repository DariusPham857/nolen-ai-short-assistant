'use client';
import type { WorkspaceErrorValue } from '../../lib/api';
import { WorkspaceError } from '../workstation/workspace-error';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import { useEffect, useId } from 'react';
import type { BibleGroup, ReferenceAssetDto, StoryContent } from '@nolen/contracts';
import type { buildStoryShotUsage, StoryEntityLink, StoryShotLink } from '../../lib/gate1';
import { Button } from '../ui/button';
import { StorySection, type StorySectionKey, type StorySections } from './story-section';

const inputClass = 'w-full rounded border border-studio-700 bg-studio-950 p-2 text-sm text-studio-100';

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
  const { copy } = useWorkspaceLocale();
  const id = useId();
  return (
    <div className="text-xs text-studio-400 space-y-1">
      <label htmlFor={id}>{copy(label)}</label>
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
  disabled: boolean;
  openSections: StorySections;
  setSectionOpen: (key: StorySectionKey, open: boolean) => void;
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
  refError: WorkspaceErrorValue | null;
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
  const { copy } = useWorkspaceLocale();
  return (
    <div className="mt-2 space-y-1 text-xs">
      <p className="text-studio-300">
        {shots.length ? copy(`Used by ${shots.length} ${shots.length === 1 ? 'shot' : 'shots'}`) : copy("No shots use this reference")}
      </p>
      {shots.length > 0 && (
        <ul className="flex flex-wrap gap-x-2" aria-label={copy("Shots using this reference")}>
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
 * Independent disclosures keep references and entity navigation available without filtering groups.
 */
export function StoryBiblePanel({
  storyBible,
  referenceAssets,
  usage,
  disabled,
  openSections,
  setSectionOpen,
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
  const { copy } = useWorkspaceLocale();
  useEffect(() => {
    if (!entityFocus) return;
    const card = document.getElementById(`${entityIdPrefix}-${entityFocus.group}-${entityFocus.id}`);
    card?.scrollIntoView({ block: 'center' });
    card?.focus({ preventScroll: true });
  }, [entityFocus, entityIdPrefix]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-studio-100">
          {copy("Story Bible (")}{storyBible.schemaVersion === '2' ? 'v2' : 'v1'})
        </h2>
      </div>

      <StorySection sectionKey="narrative" title={copy("Narrative & Visual Direction")} open={openSections.narrative} onOpenChange={open => setSectionOpen('narrative', open)} preview={storyBible.narrative} disabled={disabled}>

      <SmallField
        label={copy("Narrative and visual direction")}
        value={storyBible.narrative}
        onChange={v =>
          onEditBible(b => {
            b.narrative = v;
          })
        }
        multiline
      />

      </StorySection>

      {/* Reference Library Upload & Gallery */}
      <StorySection sectionKey="references" title={copy("Reference Library")} open={openSections.references} onOpenChange={open => setSectionOpen('references', open)} count={referenceAssets.length} thumbnails={referenceAssets} status={refUploading ? 'Uploading…' : refError ? 'Upload needs attention' : undefined} disabled={disabled}>
        <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
          <label className="block text-studio-400 sm:col-span-2">
            {copy("Reference image (PNG/JPEG/WebP, 300–4096px)")}<input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={e => setRefFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-xs text-studio-300"
            />
          </label>
          <SmallField label={copy("Reference label")} value={refLabel} onChange={setRefLabel} />
          <SmallField label={copy("Source note")} value={refSourceNote} onChange={setRefSourceNote} />
          <div className="sm:col-span-2">
            <SmallField label={copy("License URL (optional)")} value={refLicenseUrl} onChange={setRefLicenseUrl} />
          </div>
          <label className="flex items-center gap-2 text-studio-300 sm:col-span-2">
            <input
              type="checkbox"
              checked={refRightsConfirmed}
              onChange={e => setRefRightsConfirmed(e.target.checked)}
            />
            <span>{copy("I confirm commercial/reference usage rights")}</span>
          </label>
          {refError && (
            <p role="alert" className="text-rose-300 sm:col-span-2">
              <WorkspaceError value={refError} />
            </p>
          )}
          <div className="sm:col-span-2">
            <Button type="button" variant="outline" disabled={refUploading} onClick={e => void onReferenceUpload(e)}>
              {refUploading ? 'Uploading…' : copy("Upload reference")}
            </Button>
          </div>
        </div>
        {referenceAssets.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2 pt-2 border-t border-studio-800">
            {referenceAssets.map(ra => (
              <div key={ra.id} data-testid="story-reference-card" className="flex gap-2 rounded border border-studio-800 bg-studio-950/70 p-2 text-xs">
                <img
                  src={ra.mediaUrl}
                  alt={ra.label}
                  className="h-14 w-14 rounded object-cover border border-studio-800 shrink-0"
                />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium text-studio-200 truncate">{ra.label}</p>
                  <p className="text-[10px] font-mono text-studio-400">
                    {ra.width}×{ra.height} · {ra.mimeType}
                  </p>
                  <p className="text-[10px] text-studio-400 truncate">{copy("Source: ")}{ra.sourceNote}</p>
                  <p className="text-[10px] text-emerald-400">{copy("Rights: ")}{ra.rightsConfirmedBy}</p>
                  <UsedByShots shots={usage?.references.get(ra.id)} inspectorId={shotInspectorId} onOpenShot={onOpenShot} />
                </div>
              </div>
            ))}
          </div>
        )}
      </StorySection>

      {/* 5-Group Story Bible Cards */}
      <div className="space-y-5">
        {BIBLE_GROUPS.map(({ key: group, label }) => (
          <StorySection key={group} sectionKey={group} title={label} open={openSections[group]} onOpenChange={open => setSectionOpen(group, open)} count={storyBible[group].length} disabled={disabled}
            thumbnails={referenceAssets.filter(asset => storyBible.schemaVersion === '2' && storyBible[group].some(def => def.referenceAssetIds.includes(asset.id)))}>
            {storyBible[group].length === 0 && <p className="text-sm text-studio-400">{copy("No ")}{label.toLowerCase()} {copy(" yet. Add one to define this story.")}</p>}
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                onClick={() =>
                  onEditBible(b => {
                    const id = `ref-${crypto.randomUUID()}`;
                    setSectionOpen(group, true);
                    requestAnimationFrame(() => {
                      const card = document.getElementById(`${entityIdPrefix}-${group}-${id}`);
                      card?.scrollIntoView({ block: 'center' });
                      card?.querySelector('input')?.focus();
                    });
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
                {copy("Add ")}{copy(group)}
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
                    className="scroll-mt-56 rounded-lg border border-studio-800 bg-studio-900/50 p-3 space-y-2.5 focus-visible:outline-2 focus-visible:outline-cyan-400"
                  >
                    <div className="flex items-start gap-3">
                      {primaryThumb && (
                        <img
                          src={primaryThumb.mediaUrl}
                          alt={`${d.name} bound thumbnail`}
                          className="h-11 w-11 rounded object-cover border border-studio-700 shrink-0 mt-1"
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
                          <label className="inline-flex items-center text-xs text-studio-300">
                            <input
                              type="checkbox"
                              checked={storyBible.props[i].hero}
                              onChange={e =>
                                onEditBible(b => {
                                  b.props[i].hero = e.target.checked;
                                })
                              }
                            />
                            {copy("Hero / brand-critical prop")}</label>
                        )}
                      </div>
                    </div>

                    {usage?.entities.has(bindKey) && (
                      <UsedByShots shots={usage.entities.get(bindKey)} inspectorId={shotInspectorId} onOpenShot={onOpenShot} />
                    )}
                    <div className="space-y-1.5 rounded border border-studio-800/80 bg-studio-950/60 p-2 text-xs">
                      <p className="text-studio-400">{copy("Bound references (")}{boundIds.length})</p>
                      {boundIds.map(refId => {
                        const meta = referenceAssets.find(r => r.id === refId);
                        return (
                          <div key={refId} className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {meta && (
                                <img
                                  src={meta.mediaUrl}
                                  alt={`${meta.label} reference`}
                                  className="h-7 w-7 rounded object-cover border border-studio-800 shrink-0"
                                />
                              )}
                              <span className="truncate text-studio-300">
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
                              {copy("Unbind")}</Button>
                          </div>
                        );
                      })}
                      {referenceAssets.length > 0 && (
                        <div className="flex gap-2 pt-1">
                          <select
                            aria-label={copy(`Select reference for ${d.name}`)}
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
                            {copy("Bind reference")}</Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </StorySection>
        ))}
      </div>
    </div>
  );
}
