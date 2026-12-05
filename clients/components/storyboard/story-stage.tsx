'use client';
import type { WorkspaceErrorValue } from '../../lib/api';
import { WorkspaceError } from '../workstation/workspace-error';
import { useWorkspaceLocale } from '../workstation/workspace-locale';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  createShotSpecV2,
  formatMicros,
  type BibleGroup,
  type CameraAngle,
  type Finding,
  type ReferenceAssetDto,
  type ShotSpec,
  type Storyboard,
  type StoryContent,
  type StoryProposalMeta,
} from '@nolen/contracts';
import {
  buildStoryShotUsage,
  computeContinuityDiff,
  computeEditImpact,
  computeGate1,
  resolveGateFindingTargets,
  syncStartFromPreviousEnd,
  type GateFindingTargets,
  type StoryEntityLink,
  type StoryShotLink,
} from '../../lib/gate1';
import { Button } from '../ui/button';
import { SparklesIcon } from '../workstation/icons';
import { ContinuityStrip } from './continuity-strip';
import { ImpactPreviewBanner } from './impact-preview-banner';
import { StorySection, allStorySections, initialStorySections, type StorySectionKey } from './story-section';
import { StoryBiblePanel } from './story-bible-panel';
import { StoryShotCard } from './story-shot-card';
import { TopFindingsDrawer } from './top-findings-drawer';
import {
  CAMERA_ANGLES,
  manualStory,
  type Pending,
  type ShotMediaSummary,
} from './use-storyboard-state';

const inputClass = 'w-full rounded border border-studio-700 bg-studio-950 p-2 text-sm text-studio-100';

function Field({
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
    <div className="text-xs text-studio-400 space-y-1">
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea
          id={id}
          className={inputClass}
          rows={3}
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

export interface StoryStageProps {
  board: Storyboard | null;
  content: StoryContent | null;
  budget: string;
  error: WorkspaceErrorValue;
  setError: (v: string) => void;
  busy: boolean;
  dirty: boolean;
  pending: Pending | null;
  storageBlocked: boolean;
  historical: boolean;
  disabled: boolean;
  historicalValidation: boolean;
  selected: { scene: number; shot: number };
  setSelected: React.Dispatch<React.SetStateAction<{ scene: number; shot: number }>>;
  proposalMeta: StoryProposalMeta | null;
  shotMediaMap: Record<string, ShotMediaSummary>;
  referenceAssets: ReferenceAssetDto[];
  refLabel: string;
  setRefLabel: (v: string) => void;
  refSourceNote: string;
  setRefSourceNote: (v: string) => void;
  refLicenseUrl: string;
  setRefLicenseUrl: (v: string) => void;
  refRightsConfirmed: boolean;
  setRefRightsConfirmed: (v: boolean) => void;
  setRefFile: (f: File | null) => void;
  refUploading: boolean;
  refError: WorkspaceErrorValue | null;
  bindSelections: Record<string, string>;
  setBindSelections: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  addShotPrompt: { sceneIndex: number; angle: CameraAngle } | null;
  setAddShotPrompt: React.Dispatch<React.SetStateAction<{ sceneIndex: number; angle: CameraAngle } | null>>;
  duplicateV1Angle: CameraAngle | null;
  setDuplicateV1Angle: React.Dispatch<React.SetStateAction<CameraAngle | null>>;
  total: number;
  onStartManualPlan: () => void;
  onRequestProposal: (mode: 'FIXTURE' | 'GEMINI_FREE_PLANNER') => Promise<void>;
  onSaveRevision: () => void;
  onValidateStory: () => Promise<void>;
  onMarkPlanned: () => void;
  onSubmitReview: () => void;
  onApproveStory: () => void;
  onReloadRevision: () => void;
  onRetryPending: () => void;
  onDiscardStory: () => void;
  onWaiveFinding: (finding: Finding) => void;
  onLoadRevision: (revisionId: string) => Promise<void>;
  onEdit: (change: (draft: StoryContent) => void) => void;
  onUpdateShot: (change: (spec: ShotSpec) => void) => void;
  onReferenceUpload: (e: React.FormEvent) => Promise<void>;
  onBindReference: (group: BibleGroup, defId: string) => void;
  onGoToProduction: () => void;
}

/**
 * Staged Story Planning & Continuity Workstation (UI-03):
 * phase-grouped toolbar, TopFindingsDrawer, computeGate1 checklist, 5-group Bible cards,
 * N-1 -> N continuity strip, and edit Impact Preview.
 */
export function StoryStage({
  board,
  content,
  budget,
  error,
  setError,
  busy,
  dirty,
  pending,
  storageBlocked,
  historical,
  disabled,
  historicalValidation,
  selected,
  setSelected,
  proposalMeta,
  shotMediaMap,
  referenceAssets,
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
  addShotPrompt,
  setAddShotPrompt,
  duplicateV1Angle,
  setDuplicateV1Angle,
  total,
  onStartManualPlan,
  onRequestProposal,
  onSaveRevision,
  onValidateStory,
  onMarkPlanned,
  onSubmitReview,
  onApproveStory,
  onReloadRevision,
  onRetryPending,
  onDiscardStory,
  onWaiveFinding,
  onLoadRevision,
  onEdit,
  onUpdateShot,
  onReferenceUpload,
  onBindReference,
  onGoToProduction,
}: StoryStageProps) {
  const { copy } = useWorkspaceLocale();
  const shotInspectorId = useId();
  const entityIdPrefix = useId();
  const shotInspectorRef = useRef<HTMLHeadingElement>(null);
  const [openSections, setOpenSections] = useState(initialStorySections);
  /** Update disclosure state without touching revision content. */
  function setSectionOpen(key: StorySectionKey, open: boolean) {
    setOpenSections(previous => ({ ...previous, [key]: open }));
  }
  useEffect(() => {
    if (refError) setOpenSections(previous => ({ ...previous, references: true }));
  }, [refError]);
  const [entityFocus, setEntityFocus] = useState<StoryEntityLink | null>(null);
  const usage = useMemo(() => content ? buildStoryShotUsage(content) : null, [content]);
  const findingTargets = useMemo(() => {
    const saved = board?.revision?.content;
    if (!saved || !content || dirty || historicalValidation) return new Map<string, GateFindingTargets>();
    return new Map((board.validation?.findings ?? []).map(finding =>
      [finding.fingerprint, resolveGateFindingTargets(finding, saved, content, dirty)],
    ));
  }, [board, content, dirty, historicalValidation]);
  const flatShots = content?.scenes.flatMap(s => s.shots) ?? [];
  const shotCounts = content?.scenes.reduce<number[]>((offsets, scene) => {
    offsets.push(offsets[offsets.length - 1] + scene.shots.length);
    return offsets;
  }, [0]) ?? [];

  /** Select a story shot and move focus to its editable context. */
  function openShot(target: StoryShotLink) {
    setSelected({ scene: target.scene, shot: target.shot });
    shotInspectorRef.current?.focus();
  }

  /** Open the target Bible group before moving focus to its entity. */
  function openEntity(target: StoryEntityLink) {
    setSectionOpen(target.group, true);
    setEntityFocus({ ...target });
  }
  const shot = content?.scenes[selected.scene]?.shots[selected.shot];
  const shotRev = shot?.id && board?.revision ? board.revision.shotRevisions[shot.id] : null;

  const flatIndex = (shotCounts[selected.scene] ?? 0) + selected.shot;
  const previousShot = flatIndex > 0 ? (flatShots[flatIndex - 1] ?? null) : null;

  const gate1 = computeGate1({ board, dirty, totalDurationSeconds: total });
  const impact = dirty
    ? computeEditImpact(board?.revision?.content ?? null, content, board?.active?.state ?? null, shotMediaMap)
    : {
        hasChanges: false,
        willForkApprovedRevision: false,
        affectedShots: [],
        removedShots: [],
        reorderedShots: [],
        unaffectedCount: 0,
        approvedMediaAffectedCount: 0,
      };
  const continuityRows =
    shot && content
      ? computeContinuityDiff(
          previousShot,
          shot,
          content.storyBible,
          board?.waivers ?? [],
          flatIndex,
          dirty,
          board?.validation?.findings ?? [],
        )
      : [];

  return (
    <section aria-label={copy("Story & Bible")} data-story-workspace id="story-top" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-studio-800 pb-3">
        <h1 className="text-2xl font-bold">{copy("Story Planning")}</h1>
        <div className="flex flex-wrap gap-4 text-sm items-center">
          <span
            data-testid="story-state"
            className="rounded border border-studio-700 bg-studio-900 px-2 py-0.5 text-xs font-medium"
          >
            {historical ? copy("History · ") : ''}
            {board?.revision?.state ?? copy("No plan")}
          </span>
          <span className="font-mono">
            {total}s · {flatShots.length} shots · 9:16
          </span>
          {budget && <span className="font-mono text-studio-400">{copy("Budget limit: $")}{formatMicros(budget)}</span>}
          <span role="status" className="text-studio-400">
            {pending ? copy("Uncertain / pending") : dirty ? copy("Unsaved changes") : 'Saved'}
          </span>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-rose-300">
          <WorkspaceError value={error} />
        </p>
      )}

      {(pending || storageBlocked) && (
        <div className="flex gap-3">
          <Button disabled={busy || !pending} onClick={onRetryPending}>
            {copy("Retry same request")}</Button>
          <Button variant="outline" onClick={onDiscardStory}>
            {copy("Discard local state")}</Button>
        </div>
      )}

      {/* Phase-Grouped Action Bar */}
      <div
        data-testid="story-phase-toolbar"
        className="story-phase-toolbar flex flex-wrap items-center gap-4 p-4"
      >
        <details onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); } }}>
          <summary role="button" className="cinema-button button-secondary rounded-full border border-studio-700 px-4 py-2 text-sm">{copy("Planning tools")}</summary>
          <div className="planning-menu" onClick={event => { const disclosure = event.currentTarget.closest('details'); if (disclosure) { disclosure.open = false; disclosure.querySelector('summary')?.focus(); } }}>
          {!content && (
            <Button disabled={disabled} onClick={onStartManualPlan}>
              {copy("Start manual plan")}</Button>
          )}
          <Button variant="outline" disabled={disabled || dirty} onClick={() => void onRequestProposal('FIXTURE')}>
            {copy("Load 45s fixture proposal")}</Button>
          <Button
            variant="outline"
            disabled={disabled || dirty}
            onClick={() => void onRequestProposal('GEMINI_FREE_PLANNER')}
            className="inline-flex items-center gap-1.5"
          >
            <SparklesIcon className="size-3.5 text-amber-400" />
            <span>{copy("Generate story with Gemini")}</span>
          </Button>
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-2 pr-3 border-r border-studio-800">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-500">{copy("2. Revision")}</span>
          <Button
            variant={dirty ? 'default' : 'outline'}
            disabled={disabled || !dirty || !content}
            onClick={onSaveRevision}
          >
            {copy("Save new revision")}</Button>
          <Button variant="outline" disabled={busy || Boolean(pending)} onClick={onReloadRevision}>
            {copy("Reload current revision")}</Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-500">{copy("3. Gate 1")}</span>
          <Button variant="outline" disabled={disabled || dirty || !board?.active} onClick={() => void onValidateStory()}>
            {copy("Validate story")}</Button>
          {board?.active?.state === 'DRAFT' && (
            <Button disabled={disabled || dirty} onClick={onMarkPlanned}>
              {copy("Mark planned")}</Button>
          )}
          {board?.active?.state === 'PLANNED' && (
            <Button disabled={disabled || dirty} onClick={onSubmitReview}>
              {copy("Submit for review")}</Button>
          )}
          {board?.active?.state === 'IN_REVIEW' && (
            <Button
              disabled={disabled || dirty || !gate1.canApprove}
              title={!gate1.canApprove ? gate1.blockingReasons[0] : undefined}
              onClick={onApproveStory}
              variant="accent" className="h-11"
            >
              {copy("Approve story")}</Button>
          )}
          {board?.active?.state === 'APPROVED' && !historical && (
            <Button type="button" onClick={onGoToProduction} className="h-11">
              {copy("Go to Production →")}</Button>
          )}
        </div>

        {dirty && !disabled && (
          <p role="status" className="w-full text-xs text-amber-300 pt-1 border-t border-studio-800/70">
            {copy("Unsaved edits active — click Save new revision before validating or advancing Gate 1.")}</p>
        )}
        {board?.active?.state === 'IN_REVIEW' && !dirty && !gate1.canApprove && gate1.blockingReasons.length > 0 && (
          <p role="status" className="w-full text-xs text-rose-300 pt-1 border-t border-studio-800/70">
            {copy("Gate 1 blocked: ")}{gate1.blockingReasons[0]}
          </p>
        )}
      </div>

      {proposalMeta?.provenance.source === 'FIXTURE' && (
        <p className="text-sm text-amber-300">
          {copy("FIXTURE proposal — The Last Light, 45s / 8 shots. No LIVE AI inference. Review before saving.")}</p>
      )}
      {proposalMeta?.provenance.source === 'LIVE_LLM' && (
        <div
          data-testid="proposal-banner"
          className="rounded border border-sky-800 bg-sky-950/40 p-3 text-sm text-sky-200 space-y-2"
        >
          <p>
            LIVE_LLM proposal · {proposalMeta.provenance.model} {copy(" · liveInference: true. Review, edit, and save before story approval.")}</p>
          {proposalMeta.findings.length > 0 && (
            <div className="text-xs space-y-1">
              <p className="font-semibold text-amber-300">
                {copy("Proposal continuity findings (")}{proposalMeta.findings.length})
                {proposalMeta.findingsStale ? copy(" · stale (edited since proposal)") : ''}:
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-studio-300">
                {proposalMeta.findings.map(f => (
                  <li key={f.fingerprint}>
                    [{f.severity}] {f.code}: {f.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {dirty && <ImpactPreviewBanner impact={impact} currentRevisionNo={board?.active?.revisionNo} />}

      <TopFindingsDrawer
        board={board}
        gate1={gate1}
        disabled={disabled}
        dirty={dirty}
        historicalValidation={historicalValidation}
        onWaiveFinding={onWaiveFinding}
        targetsByFingerprint={findingTargets}
        onOpenShot={openShot}
        onOpenEntity={openEntity}
        shotInspectorId={shotInspectorId}
        entityIdPrefix={entityIdPrefix}
      />

      {content && (
        <fieldset className="story-authoring-grid grid min-w-0 gap-6">
          <legend className="sr-only">{copy("Storyboard editor")}</legend>

          {/* Left Pane: Scene & Shot Tree */}
          <aside className="story-scenes min-w-0 space-y-4"><fieldset disabled={disabled} className="min-w-0 space-y-4">
            <StorySection sectionKey="script" title={copy("Script")} open={openSections.script} onOpenChange={open => setSectionOpen('script', open)} preview={content.script} disabled={disabled}>
              <Field
                label={copy("Script")}
                value={content.script}
                onChange={v =>
                  onEdit(c => {
                    c.script = v;
                  })
                }
                multiline
              />
            </StorySection>
            <h2 className="font-semibold">{copy("Scenes and shots")}</h2>
            {content.scenes.map((scene, si) => (
              <section key={scene.clientRef} data-testid="story-scene-card"
                className="min-w-0 space-y-3 rounded-lg border border-studio-800 bg-studio-900/60 p-3">
                <header>
                  <h3 className="break-words text-sm font-semibold text-studio-100">{scene.title || `Scene ${si + 1}`}</h3>
                  <p className="text-xs text-studio-400">
                    {scene.shots.length} {scene.shots.length === 1 ? 'shot' : 'shots'} · {scene.shots.reduce((seconds, shot) => seconds + shot.spec.durationSeconds, 0)}s
                  </p>
                </header>
                <Field
                  label={copy(`Scene ${si + 1} title`)}
                  value={scene.title}
                  onChange={v =>
                    onEdit(c => {
                      c.scenes[si].title = v;
                    })
                  }
                />
                <ul className="space-y-2">
                  {scene.shots.map((shot, qi) => {
                    const number = shotCounts[si] + qi + 1;
                    const blockers = gate1.blockingFindings.filter(finding =>
                      findingTargets.get(finding.fingerprint)?.shot?.number === number,
                    ).length;
                    return (
                      <StoryShotCard key={shot.clientRef} number={number} spec={shot.spec}
                        media={shot.id ? shotMediaMap[shot.id] : undefined}
                        blockers={blockers} selected={selected.scene === si && selected.shot === qi}
                        onSelect={() => setSelected({ scene: si, shot: qi })} />
                    );
                  })}
                </ul>
                <Button variant="outline" onClick={() => setAddShotPrompt({ sceneIndex: si, angle: 'EYE_LEVEL' })}>
                  {copy("Add shot")}</Button>
                {addShotPrompt && addShotPrompt.sceneIndex === si && (
                  <div className="space-y-2 rounded border border-amber-700/60 bg-studio-900/70 p-2 text-xs">
                    <label className="block">
                      {copy("New shot camera angle")}<select
                        className={inputClass}
                        value={addShotPrompt.angle}
                        onChange={e => setAddShotPrompt({ ...addShotPrompt, angle: e.target.value as CameraAngle })}
                      >
                        {CAMERA_ANGLES.map(a => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        onClick={() => {
                          onEdit(draft => {
                            const baseSpec = structuredClone(
                              draft.scenes[si].shots[0]?.spec ?? manualStory('New shot').scenes[0].shots[0].spec,
                            );
                            const nextSpec = createShotSpecV2({
                              ...baseSpec,
                              camera: {
                                angle: addShotPrompt.angle,
                                framing: baseSpec.camera.framing,
                                movement: baseSpec.camera.movement,
                              },
                            });
                            draft.scenes[si].shots.push({ clientRef: `shot-${crypto.randomUUID()}`, spec: nextSpec });
                          });
                          setAddShotPrompt(null);
                        }}
                      >
                        {copy("Confirm add shot")}</Button>
                      <Button type="button" variant="outline" onClick={() => setAddShotPrompt(null)}>
                        {copy("Cancel")}</Button>
                    </div>
                  </div>
                )}
                <Button
                  variant="outline"
                  disabled={content.scenes.length < 2}
                  onClick={() => {
                    onEdit(c => {
                      c.scenes.splice(si, 1);
                    });
                    setSelected({ scene: 0, shot: 0 });
                  }}
                >
                  {copy("Remove scene")}</Button>
                <Button
                  variant="outline"
                  disabled={si === 0}
                  onClick={() => {
                    onEdit(c => {
                      [c.scenes[si - 1], c.scenes[si]] = [c.scenes[si], c.scenes[si - 1]];
                    });
                    setSelected({ scene: 0, shot: 0 });
                  }}
                >
                  {copy("Move scene up")}</Button>
                <Button
                  variant="outline"
                  disabled={si === content.scenes.length - 1}
                  onClick={() => {
                    onEdit(c => {
                      [c.scenes[si + 1], c.scenes[si]] = [c.scenes[si], c.scenes[si + 1]];
                    });
                    setSelected({ scene: 0, shot: 0 });
                  }}
                >
                  {copy("Move scene down")}</Button>
              </section>
            ))}
            <Button
              variant="outline"
              onClick={() =>
                onEdit(c => {
                  const scene = manualStory('New shot').scenes[0];
                  scene.shots[0].spec = structuredClone(c.scenes[0].shots[0]?.spec ?? scene.shots[0].spec);
                  scene.clientRef = `scene-${crypto.randomUUID()}`;
                  scene.shots[0].clientRef = `shot-${crypto.randomUUID()}`;
                  c.scenes.push(scene);
                })
              }
            >
              {copy("Add scene")}</Button>
          </fieldset></aside>

          {/* Center Pane: Script & 5-Group Story Bible */}
          <section aria-label={copy("Script and Story Bible")} className="story-bible space-y-6 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{copy("Script & Bible")}</h2>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setOpenSections(allStorySections(true))}>{copy("Expand all")}</Button>
                <Button type="button" variant="outline" onClick={() => setOpenSections(allStorySections(false))}>{copy("Collapse all")}</Button>
              </div>
            </div>

            <StoryBiblePanel
              disabled={disabled}
              storyBible={content.storyBible}
              referenceAssets={referenceAssets}
              usage={usage}
              openSections={openSections}
              setSectionOpen={setSectionOpen}
              entityFocus={entityFocus}
              entityIdPrefix={entityIdPrefix}
              shotInspectorId={shotInspectorId}
              onOpenShot={openShot}
              refLabel={refLabel}
              setRefLabel={setRefLabel}
              refSourceNote={refSourceNote}
              setRefSourceNote={setRefSourceNote}
              refLicenseUrl={refLicenseUrl}
              setRefLicenseUrl={setRefLicenseUrl}
              refRightsConfirmed={refRightsConfirmed}
              setRefRightsConfirmed={setRefRightsConfirmed}
              setRefFile={setRefFile}
              refUploading={refUploading}
              refError={refError}
              bindSelections={bindSelections}
              setBindSelections={setBindSelections}
              onReferenceUpload={onReferenceUpload}
              onBindReference={onBindReference}
              onEditBible={change =>
                onEdit(c => {
                  change(c.storyBible);
                })
              }
            />
          </section>

          {/* Right Pane: Shot Inspector, Continuity Strip & Slotted Production Panel */}
          <aside className="story-shot-editor space-y-4 min-w-0"><fieldset disabled={disabled} className="min-w-0 space-y-4">
            <h2 id={shotInspectorId} ref={shotInspectorRef} tabIndex={-1}
              className="scroll-mt-56 rounded font-semibold focus-visible:outline-2 focus-visible:outline-lavender">{copy("Shot inspector")}</h2>
            {shot && (
              <>
                <Field
                  label={copy("Shot prompt")}
                  value={shot.spec.prompt}
                  onChange={v =>
                    onUpdateShot(s => {
                      s.prompt = v;
                    })
                  }
                  multiline
                />
                <Field
                  label={copy("Negative prompt")}
                  value={shot.spec.negativePrompt}
                  onChange={v =>
                    onUpdateShot(s => {
                      s.negativePrompt = v;
                    })
                  }
                  multiline
                />
                <label className="block text-sm">
                  {copy("Duration seconds")}<input
                    className={inputClass}
                    type="number"
                    min={1}
                    max={60}
                    value={shot.spec.durationSeconds}
                    onChange={e =>
                      onUpdateShot(s => {
                        s.durationSeconds = Number(e.target.value);
                      })
                    }
                  />
                </label>
                <label className="block text-sm">
                  {copy("Shot type")}<select
                    className={inputClass}
                    value={shot.spec.shotType}
                    onChange={e =>
                      onUpdateShot(s => {
                        s.shotType = e.target.value as ShotSpec['shotType'];
                      })
                    }
                  >
                    {['CHARACTER', 'ACTION', 'DIALOGUE', 'ESTABLISHING', 'BROLL', 'INSERT', 'PRODUCT', 'OTHER'].map(
                      t => (
                        <option key={t}>{t}</option>
                      ),
                    )}
                  </select>
                </label>
                <div className="block text-sm">
                  <label htmlFor="shot-camera-angle" className="block text-sm">
                    {copy("Camera angle")}</label>
                  <select
                    id="shot-camera-angle"
                    className={inputClass}
                    value={shot.spec.schemaVersion === '2' ? shot.spec.camera.angle : ''}
                    onChange={e => {
                      const chosen = e.target.value as CameraAngle | '';
                      if (!chosen) return;
                      onEdit(c => {
                        const cur = c.scenes[selected.scene].shots[selected.shot];
                        cur.spec = createShotSpecV2({
                          ...cur.spec,
                          camera: {
                            angle: chosen,
                            framing: cur.spec.camera.framing,
                            movement: cur.spec.camera.movement,
                          },
                        });
                      });
                    }}
                  >
                    {shot.spec.schemaVersion === '1' && <option value="">{copy("Unspecified — legacy")}</option>}
                    {CAMERA_ANGLES.map(a => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
                <Field
                  label={copy("Camera framing")}
                  value={shot.spec.camera.framing}
                  onChange={v =>
                    onUpdateShot(s => {
                      s.camera.framing = v;
                    })
                  }
                />
                <Field
                  label={copy("Camera movement")}
                  value={shot.spec.camera.movement}
                  onChange={v =>
                    onUpdateShot(s => {
                      s.camera.movement = v;
                    })
                  }
                />
                {(['locationId', 'styleRefId'] as const).map(field => {
                  const selectId = `shot-${field}`;
                  return (
                    <div key={field} className="block text-sm">
                      <label htmlFor={selectId} className="block text-sm">
                        {field === 'locationId' ? 'Shot location' : 'Visual style'}
                      </label>
                      <select
                        id={selectId}
                        className={inputClass}
                        value={shot.spec[field]}
                        onChange={e =>
                          onUpdateShot(s => {
                            s[field] = e.target.value;
                            if (field === 'locationId') {
                              s.continuity.start.locationId = e.target.value;
                              s.continuity.end.locationId = e.target.value;
                            }
                          })
                        }
                      >
                        {content.storyBible[field === 'locationId' ? 'locations' : 'styleRefs'].map(d => (
                          <option value={d.id} key={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}

                <p className="text-xs text-studio-400">
                  Keyframe: {shotRev?.policy.effectiveRequirement ?? copy("Classified on save")}
                </p>

                <label className="block text-sm">
                  <input
                    type="checkbox"
                    checked={Boolean(shot.spec.keyframeOverride)}
                    onChange={e =>
                      onUpdateShot(s => {
                        s.keyframeOverride = e.target.checked
                          ? { requirement: 'REQUIRED', reason: '', riskAcknowledged: true }
                          : null;
                      })
                    }
                  />{' '}
                  {copy("Explicit keyframe policy override (acknowledge risk)")}</label>
                {shot.spec.keyframeOverride && (
                  <>
                    <label className="block text-sm">
                      {copy("Override requirement")}<select
                        className={inputClass}
                        value={shot.spec.keyframeOverride.requirement}
                        onChange={e =>
                          onUpdateShot(s => {
                            if (s.keyframeOverride)
                              s.keyframeOverride.requirement = e.target.value as 'REQUIRED' | 'OPTIONAL';
                          })
                        }
                      >
                        <option>REQUIRED</option>
                        <option>OPTIONAL</option>
                      </select>
                    </label>
                    <Field
                      label={copy("Override reason")}
                      value={shot.spec.keyframeOverride.reason}
                      onChange={v =>
                        onUpdateShot(s => {
                          if (s.keyframeOverride) s.keyframeOverride.reason = v;
                        })
                      }
                    />
                  </>
                )}

                <ContinuityStrip
                  flatShotIndex={flatIndex}
                  rows={continuityRows}
                  disabled={disabled}
                  onSyncFromPreviousEnd={
                    previousShot
                      ? () =>
                          onEdit(c => {
                            const curr = c.scenes[selected.scene].shots[selected.shot];
                            curr.spec = syncStartFromPreviousEnd(previousShot, curr, continuityRows);
                          })
                      : undefined
                  }
                />

                <h3 className="font-semibold">{copy("Intentional transition from preceding shot")}</h3>
                {(['wardrobe', 'heldProps', 'pose', 'location', 'lighting', 'props'] as const).map(field => (
                  <div key={field}>
                    <label className="text-sm">
                      <input
                        type="checkbox"
                        checked={shot.spec.intendedTransitions.some(t => t.field === field)}
                        onChange={e =>
                          onUpdateShot(s => {
                            s.intendedTransitions = e.target.checked
                              ? [...s.intendedTransitions, { field, reason: '' }]
                              : s.intendedTransitions.filter(t => t.field !== field);
                          })
                        }
                      />{' '}
                      {copy("Intentional ")}{field} {copy(" change")}</label>
                    {shot.spec.intendedTransitions.find(t => t.field === field) && (
                      <Field
                        label={`${field} transition reason`}
                        value={shot.spec.intendedTransitions.find(t => t.field === field)!.reason}
                        onChange={v =>
                          onUpdateShot(s => {
                            s.intendedTransitions.find(t => t.field === field)!.reason = v;
                          })
                        }
                      />
                    )}
                  </div>
                ))}

                {(['start', 'end'] as const).map(side => (
                  <section key={side} className="space-y-2 border-t border-studio-800 pt-3">
                    <h3 className="font-semibold">{copy("Continuity ")}{side}</h3>
                    <Field
                      label={`${side} lighting`}
                      value={shot.spec.continuity[side].lighting}
                      onChange={v =>
                        onUpdateShot(s => {
                          s.continuity[side].lighting = v;
                        })
                      }
                    />
                    <p className="text-sm text-studio-400">
                      {copy("Location:")}{' '}
                      {content.storyBible.locations.find(d => d.id === shot.spec.locationId)?.name ??
                        shot.spec.locationId}
                    </p>
                    {content.storyBible.props.map(p => (
                      <label className="block text-sm" key={p.id}>
                        <input
                          type="checkbox"
                          checked={shot.spec.continuity[side].propIds.includes(p.id)}
                          onChange={e =>
                            onUpdateShot(s => {
                              s.continuity[side].propIds = e.target.checked
                                ? [...s.continuity[side].propIds, p.id]
                                : s.continuity[side].propIds.filter(id => id !== p.id);
                            })
                          }
                        />{' '}
                        {side} {copy(" prop: ")}{p.name}
                      </label>
                    ))}
                    {shot.spec.continuity[side].characterStates.map((c, ci) => (
                      <div key={c.characterId} className="space-y-2">
                        <p className="text-sm">
                          {content.storyBible.characters.find(d => d.id === c.characterId)?.name}
                        </p>
                        <Field
                          label={`${side} ${c.characterId} pose`}
                          value={c.pose}
                          onChange={v =>
                            onUpdateShot(s => {
                              s.continuity[side].characterStates[ci].pose = v;
                            })
                          }
                        />
                        <label className="block text-sm">
                          {side} {copy(" wardrobe")}<select
                            className={inputClass}
                            value={c.wardrobeId}
                            onChange={e =>
                              onUpdateShot(s => {
                                s.continuity[side].characterStates[ci].wardrobeId = e.target.value;
                              })
                            }
                          >
                            {content.storyBible.wardrobes.map(w => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        {content.storyBible.props.map(p => (
                          <label className="block text-sm" key={p.id}>
                            <input
                              type="checkbox"
                              checked={c.heldPropIds.includes(p.id)}
                              onChange={e =>
                                onUpdateShot(s => {
                                  const v = s.continuity[side].characterStates[ci];
                                  v.heldPropIds = e.target.checked
                                    ? [...v.heldPropIds, p.id]
                                    : v.heldPropIds.filter(id => id !== p.id);
                                })
                              }
                            />{' '}
                            {side} {copy(" held: ")}{p.name}
                          </label>
                        ))}
                      </div>
                    ))}
                  </section>
                ))}

                <h3 className="font-semibold">{copy("On-screen characters")}</h3>
                {content.storyBible.characters.map(character => (
                  <label className="block text-sm" key={character.id}>
                    <input
                      type="checkbox"
                      checked={shot.spec.subjectIds.includes(character.id)}
                      onChange={e =>
                        onUpdateShot(s => {
                          if (e.target.checked) {
                            const wardrobe = content.storyBible.wardrobes[0];
                            if (!wardrobe) {
                              setError('Add a wardrobe before assigning a character.');
                              return;
                            }
                            s.subjectIds.push(character.id);
                            for (const side of ['start', 'end'] as const) {
                              if (!s.continuity[side].characterStates.some(c => c.characterId === character.id)) {
                                s.continuity[side].characterStates.push({
                                  characterId: character.id,
                                  wardrobeId: wardrobe.id,
                                  pose: 'Standing',
                                  heldPropIds: [],
                                });
                              }
                            }
                          } else {
                            s.subjectIds = s.subjectIds.filter(id => id !== character.id);
                            for (const side of ['start', 'end'] as const) {
                              s.continuity[side].characterStates = s.continuity[side].characterStates.filter(
                                c => c.characterId !== character.id,
                              );
                            }
                          }
                        })
                      }
                    />{' '}
                    {character.name}
                  </label>
                ))}

                <div className="flex gap-2 flex-wrap">
                  <Button
                    variant="outline"
                    disabled={selected.shot === 0}
                    onClick={() => {
                      onEdit(c => {
                        const a = c.scenes[selected.scene].shots;
                        [a[selected.shot - 1], a[selected.shot]] = [a[selected.shot], a[selected.shot - 1]];
                      });
                      setSelected(s => ({ ...s, shot: s.shot - 1 }));
                    }}
                  >
                    {copy("Move shot up")}</Button>
                  <Button
                    variant="outline"
                    disabled={selected.shot === content.scenes[selected.scene].shots.length - 1}
                    onClick={() => {
                      onEdit(c => {
                        const a = c.scenes[selected.scene].shots;
                        [a[selected.shot + 1], a[selected.shot]] = [a[selected.shot], a[selected.shot + 1]];
                      });
                      setSelected(s => ({ ...s, shot: s.shot + 1 }));
                    }}
                  >
                    {copy("Move shot down")}</Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      if (shot.spec.schemaVersion === '1') {
                        setDuplicateV1Angle('EYE_LEVEL');
                        return;
                      }
                      onEdit(c => {
                        c.scenes[selected.scene].shots.splice(selected.shot + 1, 0, {
                          clientRef: `shot-${crypto.randomUUID()}`,
                          spec: structuredClone(shot.spec),
                        });
                      });
                    }}
                  >
                    {copy("Duplicate shot")}</Button>
                  {duplicateV1Angle && shot.spec.schemaVersion === '1' && (
                    <div className="w-full space-y-2 rounded border border-amber-700/60 bg-studio-900/70 p-2 text-xs">
                      <label className="block">
                        {copy("Select camera angle to duplicate legacy shot")}<select
                          className={inputClass}
                          value={duplicateV1Angle}
                          onChange={e => setDuplicateV1Angle(e.target.value as CameraAngle)}
                        >
                          {CAMERA_ANGLES.map(a => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          onClick={() => {
                            const nextSpec = createShotSpecV2({
                              ...shot.spec,
                              camera: {
                                angle: duplicateV1Angle,
                                framing: shot.spec.camera.framing,
                                movement: shot.spec.camera.movement,
                              },
                            });
                            onEdit(c => {
                              c.scenes[selected.scene].shots.splice(selected.shot + 1, 0, {
                                clientRef: `shot-${crypto.randomUUID()}`,
                                spec: nextSpec,
                              });
                            });
                            setDuplicateV1Angle(null);
                          }}
                        >
                          {copy("Confirm duplicate")}</Button>
                        <Button type="button" variant="outline" onClick={() => setDuplicateV1Angle(null)}>
                          {copy("Cancel")}</Button>
                      </div>
                    </div>
                  )}
                  <Button
                    variant="outline"
                    disabled={content.scenes[selected.scene].shots.length < 2}
                    onClick={() => {
                      onEdit(c => {
                        c.scenes[selected.scene].shots.splice(selected.shot, 1);
                      });
                      setSelected(s => ({ ...s, shot: 0 }));
                    }}
                  >
                    {copy("Remove shot")}</Button>
                </div>
                {content.scenes.length > 1 && (
                  <label className="block text-sm">
                    {copy("Move to scene")}<select
                      className={inputClass}
                      value={selected.scene}
                      onChange={e => {
                        const target = Number(e.target.value);
                        onEdit(c => {
                          const [moved] = c.scenes[selected.scene].shots.splice(selected.shot, 1);
                          c.scenes[target].shots.push(moved);
                        });
                        setSelected({ scene: target, shot: content.scenes[target].shots.length });
                      }}
                    >
                      {content.scenes.map((s, i) => (
                        <option key={s.clientRef} value={i}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
          </fieldset></aside>
        </fieldset>
      )}

      <section className="border-t border-studio-800 py-5">
        <h2 className="font-semibold mb-3">{copy("Revision history")}</h2>
        <div className="flex gap-2 flex-wrap">
          {board?.history.map(r => (
            <Button
              key={r.id}
              variant="outline"
              disabled={busy || dirty || Boolean(pending)}
              onClick={() => void onLoadRevision(r.id).catch(() => setError('Unable to read history.'))}
            >
              Revision {r.revisionNo} · {r.state}
            </Button>
          ))}
        </div>
      </section>
    </section>
  );
}
