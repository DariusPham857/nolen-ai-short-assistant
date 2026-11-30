'use client';
import { useCallback, useEffect, useId, useState } from 'react';
import {
  createShotSpecV2,
  formatMicros,
  saveStorySchema,
  type BibleGroup,
  type CameraAngle,
  type ShotSpec,
} from '@nolen/contracts';
import { Button } from './ui/button';
import { KeyframeReviewModal } from './keyframe-review';
import { VideoReviewModal } from './video-review';
import { BudgetProvider } from './workstation/budget-context';
import { FilmShell } from './workstation/film-shell';
import { ReasonDialog } from './workstation/reason-dialog';
import { WAIVER_MAX_REASON_LENGTH } from '../lib/reason-dialog';
import type { StageId } from '../lib/stage-lock';
import {
  CAMERA_ANGLES,
  manualStory,
  useStoryboardState,
} from './storyboard/use-storyboard-state';

const inputClass='w-full rounded border border-zinc-700 bg-zinc-950 p-2 text-sm text-zinc-100';
/** Small labeled editor reused for creative prose; no implementation fields exposed. */
function Field({label,value,onChange,multiline=false}:{label:string;value:string;onChange:(value:string)=>void;multiline?:boolean}){
  const id=useId();
  return <div className="text-xs text-zinc-400 space-y-1"><label htmlFor={id}>{label}</label>{multiline?<textarea id={id} className={inputClass} rows={3} value={value} onChange={e=>onChange(e.target.value)}/>:<input id={id} className={inputClass} value={value} onChange={e=>onChange(e.target.value)}/>}</div>;
}

type StoryDialogAction =
  | { kind: 'approve'; revisionNo: number }
  | { kind: 'waive'; findingFingerprint: string; message: string; path: string }
  | { kind: 'discard-story' }
  | { kind: 'discard-attempt'; attemptKind: 'IMAGE' | 'VIDEO'; provider: string }
  | { kind: 'reload-dirty' }
  | { kind: 'upgrade-bible-v2'; group: BibleGroup; defId: string }
  | null;

function StoryboardWorkspaceInner({filmId}:{filmId:string}){
  const state = useStoryboardState(filmId);
  const {
    film,
    board,
    content,
    setContent,
    token,
    budget,
    error,
    setError,
    busy,
    dirty,
    setDirty,
    pending,
    pendingAttempt,
    storageBlocked,
    historical,
    selected,
    setSelected,
    proposalMeta,
    keyframeModalOpen,
    setKeyframeModalOpen,
    videoModalOpen,
    setVideoModalOpen,
    generatingKind,
    generatingProgress,
    generationError,
    setGenerationError,
    executionMode,
    setExecutionMode,
    selectedVideoProvider,
    setSelectedVideoProvider,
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
    imagePreview,
    videoPreview,
    previewError,
    previewLoadingKind,
    slot,
    disabled,
    historicalValidation,
    shot,
    total,
    currentMedia,
    shotRev,
    isStoryApproved,
    isKeyframeRequired,
    isVideoBlockedByKeyframe,
    activeVideoRateCard,
    activeImageRateCard,
    lockCtx,
    load,
    edit,
    send,
    mutate,
    requestProposal,
    revalidate,
    confirmDiscard,
    discardPendingAttempt,
    reloadCurrentRevision,
    updateShot,
    fetchPreview,
    handleReferenceUpload,
    handleBindReference,
    handleGenerate,
    refreshShotMedia,
    refreshBudget,
  } = state;

  const [activeWorkstationStage, setActiveWorkstationStage] = useState<'story' | 'production'>('story');
  const [dialogAction, setDialogAction] = useState<StoryDialogAction>(null);

  const jumpToStage = useCallback((stage: StageId) => {
    if (stage === 'production') {
      setActiveWorkstationStage('production');
      window.history.replaceState(null, '', '#production');
      const el = document.getElementById('production');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el?.focus({ preventScroll: true });
      return;
    }
    if (stage === 'story') {
      setActiveWorkstationStage('story');
      window.history.replaceState(null, '', window.location.pathname);
      document.getElementById('story-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  useEffect(() => {
    if (!board || board.active?.state !== 'APPROVED') return;
    if (window.location.hash !== '#production') return;
    setActiveWorkstationStage('production');
    const el = document.getElementById('production');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el?.focus({ preventScroll: true });
  }, [board]);

  if(!board&&!error)return <div role="status" className="h-64 animate-pulse bg-zinc-900 rounded">Loading storyboard…</div>;
  return (
    <FilmShell
      filmId={filmId}
      title={film?.title}
      metaText={film ? `${film.durationTargetSeconds}s · ${film.aspectRatio}` : undefined}
      activeStage={activeWorkstationStage}
      executionMode={executionMode}
      lockCtx={lockCtx}
      onJumpToStage={jumpToStage}
    >
      <div data-story-workspace id="story-top">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-3 mb-4">
          <h1 className="text-2xl font-bold">Story Planning</h1>
          <div className="flex flex-wrap gap-4 text-sm items-center">
            <span data-testid="story-state" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-xs font-medium">
              {historical?'History · ':''}{board?.revision?.state??'No plan'}
            </span>
            <span className="font-mono">{total}s · {content?.scenes.flatMap(s=>s.shots).length??0} shots · 9:16</span>
            {budget&&<span className="font-mono text-zinc-400">Budget limit: ${formatMicros(budget)}</span>}
            <span role="status" className="text-zinc-400">{pending?'Uncertain / pending':dirty?'Unsaved changes':'Saved'}</span>
          </div>
        </div>
    {error&&<p role="alert" className="my-4 text-rose-300">{error}</p>}
    {(pending||storageBlocked)&&<div className="my-4 flex gap-3"><Button disabled={busy||!pending} onClick={()=>pending&&void send(pending)}>Retry same request</Button><Button variant="outline" onClick={()=>setDialogAction({ kind: 'discard-story' })}>Discard local state</Button></div>}
    <div className="my-4 flex flex-wrap gap-2">
      {!content&&<Button disabled={disabled} onClick={()=>{const c=manualStory('Describe the story');setContent(c);setDirty(true);sessionStorage.setItem(`${slot}-draft`,JSON.stringify({...token,content:c}));}}>Start manual plan</Button>}
      <Button variant="outline" disabled={disabled||dirty} onClick={()=>void requestProposal('FIXTURE')}>Load 45s fixture proposal</Button>
      <Button variant="outline" disabled={disabled||dirty} onClick={()=>void requestProposal('GEMINI_FREE_PLANNER')}>Generate story with Gemini</Button>
      <Button disabled={disabled||!dirty||!content} onClick={()=>{try{mutate('revisions',saveStorySchema.parse({...token,content}));}catch{setError('Check required fields and story limits before saving.');}}}>Save new revision</Button>
      <Button variant="outline" disabled={disabled||dirty||!board?.active} onClick={()=>void revalidate()}>Validate story</Button>
      {board?.active?.state==='DRAFT'&&<Button disabled={disabled||dirty} onClick={()=>mutate('mark-planned',token)}>Mark planned</Button>}
      {board?.active?.state==='PLANNED'&&<Button disabled={disabled||dirty} onClick={()=>mutate('submit-review',token)}>Submit for review</Button>}
      {board?.active?.state==='IN_REVIEW'&&<Button disabled={disabled||dirty} onClick={()=>setDialogAction({ kind: 'approve', revisionNo: board.active!.revisionNo })}>Approve story</Button>}
      <Button variant="outline" disabled={busy||Boolean(pending)} onClick={()=>{if(!dirty){reloadCurrentRevision();return;}setDialogAction({ kind: 'reload-dirty' });}}>Reload current revision</Button>
    </div>
    {proposalMeta?.provenance.source==='FIXTURE'&&<p className="my-3 text-amber-300">FIXTURE proposal — The Last Light, 45s / 8 shots. No LIVE AI inference. Review before saving.</p>}
    {proposalMeta?.provenance.source==='LIVE_LLM'&&<div data-testid="proposal-banner" className="my-3 rounded border border-sky-800 bg-sky-950/40 p-3 text-sm text-sky-200 space-y-2">
      <p>LIVE_LLM proposal · {proposalMeta.provenance.model} · liveInference: true. Review, edit, and save before story approval.</p>
      {proposalMeta.findings.length>0&&<div className="text-xs space-y-1">
        <p className="font-semibold text-amber-300">Proposal continuity findings ({proposalMeta.findings.length}){proposalMeta.findingsStale?' · stale (edited since proposal)':''}:</p>
        <ul className="list-disc pl-5 space-y-0.5 text-zinc-300">
          {proposalMeta.findings.map(f=><li key={f.fingerprint}>[{f.severity}] {f.code}: {f.message}</li>)}
        </ul>
      </div>}
    </div>}
    {content&&<fieldset disabled={disabled} className="grid gap-6 xl:grid-cols-[220px_minmax(0,1fr)_minmax(280px,1fr)]">
      <legend className="sr-only">Storyboard editor</legend>
      <aside className="space-y-4 border-r border-zinc-800 pr-4"><h2 className="font-semibold">Scenes and shots</h2>
        {content.scenes.map((scene,si)=><section key={scene.clientRef} className="space-y-2"><Field label={`Scene ${si+1} title`} value={scene.title} onChange={v=>edit(c=>{c.scenes[si].title=v;})}/>
          {scene.shots.map((s,qi)=>{
            const m = s.id ? shotMediaMap[s.id] : undefined;
            return (
              <button
                type="button"
                key={s.clientRef}
                aria-pressed={selected.scene===si&&selected.shot===qi}
                onClick={()=>setSelected({scene:si,shot:qi})}
                className={`flex items-center justify-between w-full text-left rounded px-2 py-2 text-sm ${
                  selected.scene===si&&selected.shot===qi?'bg-zinc-800 text-amber-300':'text-zinc-400'
                }`}
              >
                <span>Shot {qi+1} · {s.spec.durationSeconds}s</span>
                <span className="flex items-center gap-1 text-[10px] font-mono">
                  {m?.keyframeApproved ? (
                    <span className="bg-emerald-950/80 text-emerald-400 px-1 py-0.5 rounded border border-emerald-800/60" title="Keyframe approved">KF✓</span>
                  ) : m?.keyframePending ? (
                    <span className="bg-amber-950/80 text-amber-400 px-1 py-0.5 rounded border border-amber-800/60" title="Keyframe pending review">KF?</span>
                  ) : null}
                  {m?.videoApproved ? (
                    <span className="bg-emerald-950/80 text-emerald-400 px-1 py-0.5 rounded border border-emerald-800/60" title="Video approved">VID✓</span>
                  ) : m?.videoPending ? (
                    <span className="bg-amber-950/80 text-amber-400 px-1 py-0.5 rounded border border-amber-800/60" title="Video pending review">VID?</span>
                  ) : null}
                </span>
              </button>
            );
          })}
          <Button variant="outline" onClick={()=>setAddShotPrompt({sceneIndex:si,angle:'EYE_LEVEL'})}>Add shot</Button>
          {addShotPrompt && addShotPrompt.sceneIndex === si && (
            <div className="space-y-2 rounded border border-amber-700/60 bg-zinc-900/70 p-2 text-xs">
              <label className="block">
                New shot camera angle
                <select
                  className={inputClass}
                  value={addShotPrompt.angle}
                  onChange={e=>setAddShotPrompt({...addShotPrompt,angle:e.target.value as CameraAngle})}
                >
                  {CAMERA_ANGLES.map(a=><option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  onClick={()=>{
                    edit(draft=>{
                      const baseSpec=structuredClone(draft.scenes[si].shots[0]?.spec??manualStory('New shot').scenes[0].shots[0].spec);
                      const nextSpec=createShotSpecV2({...baseSpec,camera:{angle:addShotPrompt.angle,framing:baseSpec.camera.framing,movement:baseSpec.camera.movement}});
                      draft.scenes[si].shots.push({clientRef:`shot-${crypto.randomUUID()}`,spec:nextSpec});
                    });
                    setAddShotPrompt(null);
                  }}
                >
                  Confirm add shot
                </Button>
                <Button type="button" variant="outline" onClick={()=>setAddShotPrompt(null)}>Cancel</Button>
              </div>
            </div>
          )}
          <Button variant="outline" disabled={content.scenes.length<2} onClick={()=>{edit(c=>{c.scenes.splice(si,1);});setSelected({scene:0,shot:0});}}>Remove scene</Button>
          <Button variant="outline" disabled={si===0} onClick={()=>{edit(c=>{[c.scenes[si-1],c.scenes[si]]=[c.scenes[si],c.scenes[si-1]];});setSelected({scene:0,shot:0});}}>Move scene up</Button>
          <Button variant="outline" disabled={si===content.scenes.length-1} onClick={()=>{edit(c=>{[c.scenes[si+1],c.scenes[si]]=[c.scenes[si],c.scenes[si+1]];});setSelected({scene:0,shot:0});}}>Move scene down</Button>
        </section>)}
        <Button variant="outline" onClick={()=>edit(c=>{const scene=manualStory('New shot').scenes[0];scene.shots[0].spec=structuredClone(c.scenes[0].shots[0]?.spec??scene.shots[0].spec);scene.clientRef=`scene-${crypto.randomUUID()}`;scene.shots[0].clientRef=`shot-${crypto.randomUUID()}`;c.scenes.push(scene);})}>Add scene</Button>
      </aside>
      <section aria-label="Script and Story Bible" className="space-y-6 min-w-0"><Field label="Script" value={content.script} onChange={v=>edit(c=>{c.script=v;})} multiline/>
        <h2 className="font-semibold">Story Bible ({content.storyBible.schemaVersion === '2' ? 'v2' : 'v1'})</h2>
        <Field label="Narrative and visual direction" value={content.storyBible.narrative} onChange={v=>edit(c=>{c.storyBible.narrative=v;})} multiline/>
        <section aria-label="Reference Library" className="space-y-3 rounded border border-zinc-800 bg-zinc-900/40 p-3">
          <h3 className="text-sm font-semibold">Reference Library</h3>
          <div className="space-y-2 text-xs">
            <label className="block text-zinc-400">
              Reference image (PNG/JPEG/WebP, 300–4096px)
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={e=>setRefFile(e.target.files?.[0]??null)}
                className="mt-1 block w-full text-xs text-zinc-300"
              />
            </label>
            <Field label="Reference label" value={refLabel} onChange={setRefLabel}/>
            <Field label="Source note" value={refSourceNote} onChange={setRefSourceNote}/>
            <Field label="License URL (optional)" value={refLicenseUrl} onChange={setRefLicenseUrl}/>
            <label className="flex items-center gap-2 text-zinc-300">
              <input type="checkbox" checked={refRightsConfirmed} onChange={e=>setRefRightsConfirmed(e.target.checked)}/>
              <span>I confirm commercial/reference usage rights</span>
            </label>
            {refError && <p role="alert" className="text-rose-300">{refError}</p>}
            <Button type="button" variant="outline" disabled={refUploading} onClick={e=>void handleReferenceUpload(e)}>
              {refUploading ? 'Uploading…' : 'Upload reference'}
            </Button>
          </div>
          {referenceAssets.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 pt-2 border-t border-zinc-800">
              {referenceAssets.map(ra=>(
                <div key={ra.id} className="flex gap-2 rounded border border-zinc-800 bg-zinc-950/70 p-2 text-xs">
                  <img src={ra.mediaUrl} alt={ra.label} className="h-14 w-14 rounded object-cover border border-zinc-800 shrink-0"/>
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium text-zinc-200 truncate">{ra.label}</p>
                    <p className="text-[10px] font-mono text-zinc-400">{ra.width}×{ra.height} · {ra.mimeType}</p>
                    <p className="text-[10px] text-zinc-400 truncate">Source: {ra.sourceNote}</p>
                    <p className="text-[10px] text-emerald-400">Rights: {ra.rightsConfirmedBy}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        {(['characters','wardrobes','props','locations','styleRefs'] as const).map(group=><section key={group} className="space-y-3 border-t border-zinc-800 pt-3"><h3 className="text-sm font-semibold">{group}</h3>{content.storyBible[group].map((d,i)=>{
          const boundIds = 'referenceAssetIds' in d ? d.referenceAssetIds : [];
          const bindKey = `${group}:${d.id}`;
          return <div key={d.id} className="space-y-2"><Field label={`${group} ${i+1} name (${d.id})`} value={d.name} onChange={v=>edit(c=>{c.storyBible[group][i].name=v;})}/><Field label={`${d.name} definition`} value={d.description} onChange={v=>edit(c=>{c.storyBible[group][i].description=v;})} multiline/>{group==='props'&&<label className="text-sm"><input type="checkbox" checked={content.storyBible.props[i].hero} onChange={e=>edit(c=>{content.storyBible.props[i].hero=e.target.checked;})}/> Hero / brand-critical prop</label>}
            <div className="space-y-1 rounded border border-zinc-800/70 bg-zinc-950/50 p-2 text-xs">
              <p className="text-zinc-400">Bound references ({boundIds.length})</p>
              {boundIds.map(refId=>{
                const meta = referenceAssets.find(r=>r.id===refId);
                return <div key={refId} className="flex items-center justify-between gap-2">
                  <span className="truncate text-zinc-300">{meta ? `${meta.label} (${meta.width}×${meta.height})` : refId}</span>
                  <Button type="button" variant="outline" className="h-6 px-2 text-[10px]" onClick={()=>edit(c=>{if(c.storyBible.schemaVersion==='2'){const item=c.storyBible[group][i] as {referenceAssetIds:string[]};item.referenceAssetIds=item.referenceAssetIds.filter(x=>x!==refId);}})}>Unbind</Button>
                </div>;
              })}
              {referenceAssets.length > 0 && (
                <div className="flex gap-2 pt-1">
                  <select
                    aria-label={`Select reference for ${d.name}`}
                    className={`${inputClass} h-7 py-0 text-xs`}
                    value={bindSelections[bindKey] ?? referenceAssets[0].id}
                    onChange={e=>setBindSelections(prev=>({...prev,[bindKey]:e.target.value}))}
                  >
                    {referenceAssets.map(ra=><option key={ra.id} value={ra.id}>{ra.label} ({ra.width}×{ra.height})</option>)}
                  </select>
                  <Button type="button" variant="outline" className="h-7 px-2 text-xs shrink-0" onClick={()=>{if(handleBindReference(group, d.id)==='NEEDS_V1_UPGRADE_CONFIRM')setDialogAction({kind:'upgrade-bible-v2',group,defId:d.id});}}>Bind reference</Button>
                </div>
              )}
            </div>
          </div>;
        })}<Button variant="outline" onClick={()=>edit(c=>{
          const id = `ref-${crypto.randomUUID()}`;
          if (c.storyBible.schemaVersion === '2') {
            const baseDef = { id, name: 'New definition', description: 'Describe the identity', referenceAssetIds: [] as string[] };
            if (group === 'props') c.storyBible.props.push({ ...baseDef, hero: false });
            else c.storyBible[group].push(baseDef);
          } else {
            const baseDef = { id, name: 'New definition', description: 'Describe the identity' };
            if (group === 'props') c.storyBible.props.push({ ...baseDef, hero: false });
            else c.storyBible[group].push(baseDef);
          }
        })}>Add {group}</Button></section>)}
      </section>
      <aside className="space-y-4 min-w-0"><h2 className="font-semibold">Shot inspector</h2>{shot&&<>
        <Field label="Shot prompt" value={shot.spec.prompt} onChange={v=>updateShot(s=>{s.prompt=v;})} multiline/>
        <Field label="Negative prompt" value={shot.spec.negativePrompt} onChange={v=>updateShot(s=>{s.negativePrompt=v;})} multiline/>
        <label className="block text-sm">Duration seconds<input className={inputClass} type="number" min={1} max={60} value={shot.spec.durationSeconds} onChange={e=>updateShot(s=>{s.durationSeconds=Number(e.target.value);})}/></label>
        <label className="block text-sm">Shot type<select className={inputClass} value={shot.spec.shotType} onChange={e=>updateShot(s=>{s.shotType=e.target.value as ShotSpec['shotType'];})}>{['CHARACTER','ACTION','DIALOGUE','ESTABLISHING','BROLL','INSERT','PRODUCT','OTHER'].map(t=><option key={t}>{t}</option>)}</select></label>
        <div className="block text-sm">
          <label htmlFor="shot-camera-angle" className="block text-sm">Camera angle</label>
          <select
            id="shot-camera-angle"
            className={inputClass}
            value={shot.spec.schemaVersion === '2' ? shot.spec.camera.angle : ''}
            onChange={e=>{
              const chosen = e.target.value as CameraAngle | '';
              if (!chosen) return;
              edit(c=>{
                const cur = c.scenes[selected.scene].shots[selected.shot];
                cur.spec = createShotSpecV2({
                  ...cur.spec,
                  camera: { angle: chosen, framing: cur.spec.camera.framing, movement: cur.spec.camera.movement },
                });
              });
            }}
          >
            {shot.spec.schemaVersion === '1' && <option value="">Unspecified — legacy</option>}
            {CAMERA_ANGLES.map(a=><option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <Field label="Camera framing" value={shot.spec.camera.framing} onChange={v=>updateShot(s=>{s.camera.framing=v;})}/><Field label="Camera movement" value={shot.spec.camera.movement} onChange={v=>updateShot(s=>{s.camera.movement=v;})}/>
        {(['locationId','styleRefId'] as const).map(field=><label key={field} className="block text-sm">{field==='locationId'?'Shot location':'Visual style'}<select className={inputClass} value={shot.spec[field]} onChange={e=>updateShot(s=>{s[field]=e.target.value;if(field==='locationId'){s.continuity.start.locationId=e.target.value;s.continuity.end.locationId=e.target.value;}})}>{content.storyBible[field==='locationId'?'locations':'styleRefs'].map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>)}
        <section id="production" tabIndex={-1} aria-label="Media Generation & Review" className="space-y-3 rounded border border-zinc-800 bg-zinc-900/50 p-3 scroll-mt-40">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Media Generation & Review</h3>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-zinc-500 font-mono">MODE:</span>
              <button
                type="button"
                onClick={() => setExecutionMode(m => m === 'REPLAY' ? 'LIVE' : 'REPLAY')}
                className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border transition-colors ${
                  executionMode === 'REPLAY'
                    ? 'bg-amber-950/60 text-amber-400 border-amber-800/60 hover:bg-amber-900/40'
                    : 'bg-emerald-950/60 text-emerald-400 border-emerald-800/60 hover:bg-emerald-900/40'
                }`}
                title="Toggle between REPLAY (safe test fixtures) and LIVE (real provider API charges)"
              >
                {executionMode}
              </button>
            </div>
          </div>

          {/* Keyframe Section */}
          <div className="space-y-2 rounded border border-zinc-800/80 bg-zinc-950/60 p-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-300">1. Reference Keyframe</span>
              <div className="flex items-center gap-1">
                <span className={`px-1.5 py-0.5 text-[10px] font-mono rounded ${
                  isKeyframeRequired ? 'bg-amber-950 text-amber-300 border border-amber-800/50' : 'bg-zinc-800 text-zinc-400'
                }`}>
                  {shotRev?.policy.effectiveRequirement ?? 'REQUIRED'}
                </span>
                {currentMedia.keyframeApproved ? (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono bg-emerald-950 text-emerald-300 rounded border border-emerald-800/60">
                    APPROVED
                  </span>
                ) : currentMedia.keyframePending ? (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono bg-amber-950 text-amber-300 rounded border border-amber-800/60">
                    PENDING REVIEW
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono bg-zinc-800 text-zinc-400 rounded">
                    NONE
                  </span>
                )}
              </div>
            </div>
            <p className="text-xs text-zinc-400">Keyframe: {shotRev?.policy.effectiveRequirement ?? 'Classified on save'}</p>

            {!activeImageRateCard && (
              <p className="text-[11px] text-rose-400/90 bg-rose-950/30 border border-rose-900/50 rounded p-1.5">
                No active rate card for GEMINI (IMAGE). Generation disabled.
              </p>
            )}

            <div className="flex gap-2">
              <Button
                variant="outline"
                type="button"
                disabled={disabled || !shot.id || !shotRev || !isStoryApproved || !activeImageRateCard || previewLoadingKind === 'IMAGE'}
                onClick={() => void fetchPreview('IMAGE')}
                className="text-xs h-8 border-zinc-700"
              >
                {previewLoadingKind === 'IMAGE' ? 'Previewing…' : 'Preview Keyframe'}
              </Button>
              <Button
                variant="outline"
                type="button"
                disabled={
                  disabled ||
                  !shot.id ||
                  !shotRev ||
                  !activeImageRateCard ||
                  Boolean(generatingKind) ||
                  Boolean(pendingAttempt && (pendingAttempt.shotId !== shot.id || pendingAttempt.kind !== 'IMAGE'))
                }
                onClick={() => void handleGenerate('IMAGE')}
                className="flex-1 text-xs h-8 border-zinc-700 hover:border-zinc-500"
              >
                {generatingKind === 'IMAGE' ? `Generating (${generatingProgress})…` : 'Generate Keyframe'}
              </Button>
              {shot.id && shotRev && (
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => setKeyframeModalOpen(true)}
                  className="text-xs h-8 border-amber-600/50 text-amber-300 hover:bg-amber-950/40"
                >
                  Review KF
                </Button>
              )}
            </div>
            {imagePreview && (
              <div className="mt-2 rounded border border-zinc-800 bg-zinc-900/60 p-2 text-[11px] space-y-1" data-testid="image-preview-panel">
                <p className="font-mono text-zinc-400">Preview: {imagePreview.previewHash.slice(0, 12)}… · {imagePreview.template.modelId} · {imagePreview.template.prompt.length} chars</p>
                {imagePreview.template.fixtureId && <p className="font-mono text-amber-300">Fixture: {imagePreview.template.fixturePackVersion}/{imagePreview.template.fixtureId}</p>}
                <pre className="whitespace-pre-wrap text-zinc-200 font-sans text-[11px] max-h-28 overflow-y-auto">{imagePreview.template.prompt}</pre>
                {imagePreview.template.negativePrompt && <p className="text-zinc-400">Negative: {imagePreview.template.negativePrompt}</p>}
                <p className="text-zinc-400">Input references: {imagePreview.template.inputAssets.length} ({imagePreview.template.inputAssets.map(a => a.role).join(', ') || 'none'})</p>
              </div>
            )}
          </div>

          {/* Video Section */}
          <div className="space-y-2 rounded border border-zinc-800/80 bg-zinc-950/60 p-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-300">2. Video Clip</span>
              <div className="flex items-center gap-1">
                {currentMedia.videoApproved ? (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono bg-emerald-950 text-emerald-300 rounded border border-emerald-800/60">
                    APPROVED
                  </span>
                ) : currentMedia.videoPending ? (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono bg-amber-950 text-amber-300 rounded border border-amber-800/60">
                    PENDING REVIEW
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono bg-zinc-800 text-zinc-400 rounded">
                    NONE
                  </span>
                )}
              </div>
            </div>

            <label className="block text-xs text-zinc-400">
              Provider / Model
              <select
                className={`${inputClass} mt-1 h-8 text-xs`}
                value={selectedVideoProvider}
                onChange={e => setSelectedVideoProvider(e.target.value as 'RUNWAY' | 'FAL_KLING' | 'LOCAL_PAN_ZOOM')}
              >
                <option value="RUNWAY">Runway Gen-4 Turbo (I2V)</option>
                <option value="FAL_KLING">fal.ai Kling v3 Pro (I2V)</option>
                <option value="LOCAL_PAN_ZOOM">Local Pan/Zoom (Cost-saving static)</option>
              </select>
            </label>

            {/* Gating Notices */}
            {!isStoryApproved ? (
              <p className="text-[11px] text-amber-400/90 bg-amber-950/30 border border-amber-900/50 rounded p-1.5">
                Story revision must be APPROVED before video dispatch.
              </p>
            ) : isVideoBlockedByKeyframe ? (
              <p className="text-[11px] text-amber-400/90 bg-amber-950/30 border border-amber-900/50 rounded p-1.5">
                An approved keyframe is required before video generation (all available video options are image-driven).
              </p>
            ) : !activeVideoRateCard ? (
              <p className="text-[11px] text-rose-400/90 bg-rose-950/30 border border-rose-900/50 rounded p-1.5">
                {executionMode === 'LIVE' && selectedVideoProvider !== 'LOCAL_PAN_ZOOM'
                  ? `LIVE mode supports verified LOCAL_PAN_ZOOM video synthesis only; select "Local Pan/Zoom" or switch to REPLAY.`
                  : `No active rate card for ${selectedVideoProvider}. Generation disabled.`}
              </p>
            ) : null}

            <div className="flex gap-2">
              <Button
                variant="outline"
                type="button"
                disabled={disabled || !shot.id || !shotRev || !isStoryApproved || isVideoBlockedByKeyframe || !activeVideoRateCard || previewLoadingKind === 'VIDEO'}
                onClick={() => void fetchPreview('VIDEO')}
                className="text-xs h-8 border-zinc-700"
              >
                {previewLoadingKind === 'VIDEO' ? 'Previewing…' : 'Preview Video'}
              </Button>
              <Button
                variant="outline"
                type="button"
                disabled={
                  disabled ||
                  !shot.id ||
                  !shotRev ||
                  !isStoryApproved ||
                  isVideoBlockedByKeyframe ||
                  !activeVideoRateCard ||
                  Boolean(generatingKind) ||
                  Boolean(pendingAttempt && (pendingAttempt.shotId !== shot.id || pendingAttempt.kind !== 'VIDEO'))
                }
                onClick={() => void handleGenerate('VIDEO')}
                className="flex-1 text-xs h-8 border-zinc-700 hover:border-zinc-500 disabled:opacity-50"
              >
                {generatingKind === 'VIDEO' ? `Generating (${generatingProgress})…` : 'Generate Video'}
              </Button>
              {shot.id && shotRev && (
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => setVideoModalOpen(true)}
                  className="text-xs h-8 border-amber-600/50 text-amber-300 hover:bg-amber-950/40"
                >
                  Review Video
                </Button>
              )}
            </div>
            {videoPreview && (
              <div className="mt-2 rounded border border-zinc-800 bg-zinc-900/60 p-2 text-[11px] space-y-1" data-testid="video-preview-panel">
                <p className="font-mono text-zinc-400">Preview: {videoPreview.previewHash.slice(0, 12)}… · {videoPreview.template.modelId} · {videoPreview.template.durationSeconds}s · {videoPreview.template.prompt.length} chars</p>
                {videoPreview.template.fixtureId && <p className="font-mono text-amber-300">Fixture: {videoPreview.template.fixturePackVersion}/{videoPreview.template.fixtureId}</p>}
                <pre className="whitespace-pre-wrap text-zinc-200 font-sans text-[11px] max-h-28 overflow-y-auto">{videoPreview.template.prompt}</pre>
                <p className="text-zinc-400">Inputs: {videoPreview.template.inputAssets.map(a => `${a.role}:${a.assetId.slice(0, 8)}`).join(', ')}</p>
              </div>
            )}
            {previewError && <p role="alert" className="text-[11px] text-rose-300">{previewError}</p>}
          </div>

          {/* Preserved Pending / Uncertain Attempt Recovery Widget */}
          {pendingAttempt && pendingAttempt.shotId === shot.id && (
            <div className="p-2.5 rounded bg-amber-950/50 border border-amber-700/80 text-xs space-y-1.5" data-testid="pending-attempt-banner">
              <div className="flex justify-between items-start">
                <span className="font-semibold text-amber-300">
                  Uncertain Attempt ({pendingAttempt.kind} · {pendingAttempt.provider})
                </span>
                <span className="text-[10px] font-mono text-amber-400/80 bg-amber-900/60 px-1 py-0.5 rounded border border-amber-700/60">
                  RETRY KEY PRESERVED
                </span>
              </div>
              <p className="text-[11px] text-zinc-300">
                A prior attempt dispatch may have committed. Retry to preserve the exact request identity without duplicate billing.
              </p>
              <p className="text-[10px] text-zinc-400 font-mono break-all">
                Key: {pendingAttempt.key}
              </p>
              <div className="flex gap-2 pt-1">
                <Button
                  variant="outline"
                  type="button"
                  disabled={Boolean(generatingKind)}
                  onClick={() => void handleGenerate(pendingAttempt.kind, pendingAttempt)}
                  className="flex-1 text-xs h-7 border-amber-600 text-amber-300 hover:bg-amber-900/50"
                >
                  Retry same attempt
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  disabled={Boolean(generatingKind)}
                  onClick={() =>
                    setDialogAction({
                      kind: 'discard-attempt',
                      attemptKind: pendingAttempt.kind,
                      provider: pendingAttempt.provider,
                    })
                  }
                  className="text-xs h-7 border-zinc-700 text-zinc-400 hover:text-zinc-200"
                >
                  Discard
                </Button>
              </div>
            </div>
          )}

          {/* Cross-Shot Pending Attempt Notice */}
          {pendingAttempt && pendingAttempt.shotId !== shot.id && (
            <div className="p-2.5 rounded bg-amber-950/40 border border-amber-800 text-xs space-y-1" data-testid="cross-shot-pending-banner">
              <div className="flex justify-between items-start">
                <span className="font-semibold text-amber-300">
                  Unresolved Attempt on Another Shot
                </span>
                <span className="text-[10px] font-mono text-amber-400/80 bg-amber-900/60 px-1 py-0.5 rounded border border-amber-700/60">
                  LOCKED
                </span>
              </div>
              <p className="text-[11px] text-zinc-300">
                An attempt on another shot ({pendingAttempt.kind} · {pendingAttempt.provider}) is pending resolution. Please resolve or discard it before dispatching new attempts.
              </p>
            </div>
          )}

          {/* Active Generation Status / Error */}
          {generatingKind && (
            <div className="flex items-center gap-2 p-2 bg-amber-950/20 border border-amber-800/40 rounded text-xs text-amber-300">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              <span>Generating {generatingKind} via {executionMode} mode: {generatingProgress}…</span>
            </div>
          )}

          {generationError && (
            <div className="p-2 bg-rose-950/30 border border-rose-800/50 rounded text-xs text-rose-300">
              <div className="flex justify-between items-start">
                <span>{generationError}</span>
                <button
                  type="button"
                  onClick={() => setGenerationError(null)}
                  className="text-zinc-500 hover:text-zinc-300 ml-2"
                >
                  ✕
                </button>
              </div>
            </div>
          )}
        </section>
        <label className="block text-sm"><input type="checkbox" checked={Boolean(shot.spec.keyframeOverride)} onChange={e=>updateShot(s=>{s.keyframeOverride=e.target.checked?{requirement:'REQUIRED',reason:'',riskAcknowledged:true}:null;})}/> Explicit keyframe policy override (acknowledge risk)</label>
        {shot.spec.keyframeOverride&&<><label className="block text-sm">Override requirement<select className={inputClass} value={shot.spec.keyframeOverride.requirement} onChange={e=>updateShot(s=>{if(s.keyframeOverride)s.keyframeOverride.requirement=e.target.value as 'REQUIRED'|'OPTIONAL';})}><option>REQUIRED</option><option>OPTIONAL</option></select></label><Field label="Override reason" value={shot.spec.keyframeOverride.reason} onChange={v=>updateShot(s=>{if(s.keyframeOverride)s.keyframeOverride.reason=v;})}/></>}
        <h3 className="font-semibold">Intentional transition from preceding shot</h3>
        {(['wardrobe','heldProps','pose','location','lighting','props'] as const).map(field=><div key={field}><label className="text-sm"><input type="checkbox" checked={shot.spec.intendedTransitions.some(t=>t.field===field)} onChange={e=>updateShot(s=>{s.intendedTransitions=e.target.checked?[...s.intendedTransitions,{field,reason:''}]:s.intendedTransitions.filter(t=>t.field!==field);})}/> Intentional {field} change</label>{shot.spec.intendedTransitions.find(t=>t.field===field)&&<Field label={`${field} transition reason`} value={shot.spec.intendedTransitions.find(t=>t.field===field)!.reason} onChange={v=>updateShot(s=>{s.intendedTransitions.find(t=>t.field===field)!.reason=v;})}/>}</div>)}
        {(['start','end'] as const).map(side=><section key={side} className="space-y-2 border-t border-zinc-800 pt-3"><h3 className="font-semibold">Continuity {side}</h3><Field label={`${side} lighting`} value={shot.spec.continuity[side].lighting} onChange={v=>updateShot(s=>{s.continuity[side].lighting=v;})}/><p className="text-sm text-zinc-400">Location: {content.storyBible.locations.find(d=>d.id===shot.spec.locationId)?.name??shot.spec.locationId}</p>
          {content.storyBible.props.map(p=><label className="block text-sm" key={p.id}><input type="checkbox" checked={shot.spec.continuity[side].propIds.includes(p.id)} onChange={e=>updateShot(s=>{s.continuity[side].propIds=e.target.checked?[...s.continuity[side].propIds,p.id]:s.continuity[side].propIds.filter(id=>id!==p.id);})}/> {side} prop: {p.name}</label>)}
          {shot.spec.continuity[side].characterStates.map((c,ci)=><div key={c.characterId} className="space-y-2"><p className="text-sm">{content.storyBible.characters.find(d=>d.id===c.characterId)?.name}</p><Field label={`${side} ${c.characterId} pose`} value={c.pose} onChange={v=>updateShot(s=>{s.continuity[side].characterStates[ci].pose=v;})}/><label className="block text-sm">{side} wardrobe<select className={inputClass} value={c.wardrobeId} onChange={e=>updateShot(s=>{s.continuity[side].characterStates[ci].wardrobeId=e.target.value;})}>{content.storyBible.wardrobes.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>{content.storyBible.props.map(p=><label className="block text-sm" key={p.id}><input type="checkbox" checked={c.heldPropIds.includes(p.id)} onChange={e=>updateShot(s=>{const v=s.continuity[side].characterStates[ci];v.heldPropIds=e.target.checked?[...v.heldPropIds,p.id]:v.heldPropIds.filter(id=>id!==p.id);})}/> {side} held: {p.name}</label>)}</div>)}
        </section>)}
        <h3 className="font-semibold">On-screen characters</h3>{content.storyBible.characters.map(character=><label className="block text-sm" key={character.id}><input type="checkbox" checked={shot.spec.subjectIds.includes(character.id)} onChange={e=>updateShot(s=>{
          if(e.target.checked){const wardrobe=content.storyBible.wardrobes[0];if(!wardrobe){setError('Add a wardrobe before assigning a character.');return;}s.subjectIds.push(character.id);for(const side of ['start','end'] as const)if(!s.continuity[side].characterStates.some(c=>c.characterId===character.id))s.continuity[side].characterStates.push({characterId:character.id,wardrobeId:wardrobe.id,pose:'Standing',heldPropIds:[]});}
          else{s.subjectIds=s.subjectIds.filter(id=>id!==character.id);for(const side of ['start','end'] as const)s.continuity[side].characterStates=s.continuity[side].characterStates.filter(c=>c.characterId!==character.id);}
        })}/> {character.name}</label>)}
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" disabled={selected.shot===0} onClick={()=>{edit(c=>{const a=c.scenes[selected.scene].shots;[a[selected.shot-1],a[selected.shot]]=[a[selected.shot],a[selected.shot-1]];});setSelected(s=>({...s,shot:s.shot-1}));}}>Move shot up</Button>
          <Button variant="outline" disabled={selected.shot===content.scenes[selected.scene].shots.length-1} onClick={()=>{edit(c=>{const a=c.scenes[selected.scene].shots;[a[selected.shot+1],a[selected.shot]]=[a[selected.shot],a[selected.shot+1]];});setSelected(s=>({...s,shot:s.shot+1}));}}>Move shot down</Button>
          <Button variant="outline" onClick={()=>{
            if (shot.spec.schemaVersion === '1') {
              setDuplicateV1Angle('EYE_LEVEL');
              return;
            }
            edit(c=>{c.scenes[selected.scene].shots.splice(selected.shot+1,0,{clientRef:`shot-${crypto.randomUUID()}`,spec:structuredClone(shot.spec)});});
          }}>Duplicate shot</Button>
          {duplicateV1Angle && shot.spec.schemaVersion === '1' && (
            <div className="w-full space-y-2 rounded border border-amber-700/60 bg-zinc-900/70 p-2 text-xs">
              <label className="block">
                Select camera angle to duplicate legacy shot
                <select className={inputClass} value={duplicateV1Angle} onChange={e=>setDuplicateV1Angle(e.target.value as CameraAngle)}>
                  {CAMERA_ANGLES.map(a=><option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <div className="flex gap-2">
                <Button type="button" onClick={()=>{
                  const nextSpec = createShotSpecV2({ ...shot.spec, camera: { angle: duplicateV1Angle, framing: shot.spec.camera.framing, movement: shot.spec.camera.movement } });
                  edit(c=>{c.scenes[selected.scene].shots.splice(selected.shot+1,0,{clientRef:`shot-${crypto.randomUUID()}`,spec:nextSpec});});
                  setDuplicateV1Angle(null);
                }}>Confirm duplicate</Button>
                <Button type="button" variant="outline" onClick={()=>setDuplicateV1Angle(null)}>Cancel</Button>
              </div>
            </div>
          )}
          <Button variant="outline" disabled={content.scenes[selected.scene].shots.length<2} onClick={()=>{edit(c=>{c.scenes[selected.scene].shots.splice(selected.shot,1);});setSelected(s=>({...s,shot:0}));}}>Remove shot</Button>
        </div>
        {content.scenes.length>1&&<label className="block text-sm">Move to scene<select className={inputClass} value={selected.scene} onChange={e=>{const target=Number(e.target.value);edit(c=>{const [moved]=c.scenes[selected.scene].shots.splice(selected.shot,1);c.scenes[target].shots.push(moved);});setSelected({scene:target,shot:content.scenes[target].shots.length});}}>{content.scenes.map((s,i)=><option key={s.clientRef} value={i}>{s.title}</option>)}</select></label>}
      </>}</aside>
    </fieldset>}
    <section className="mt-8 border-t border-zinc-800 py-5"><h2 className="font-semibold mb-3">Validation and approval evidence</h2>{historicalValidation&&<p role="status" className="text-amber-300">Historical evidence uses {board?.validation?.ruleSetVersion}; current G1 requires {board?.currentRuleSetVersion}. Create and approve a successor revision for current acceptance.</p>}{board?.validation?.findings.length===0&&!historicalValidation&&<p>No blocking findings under {board.currentRuleSetVersion}.</p>}{board?.validation?.findings.map(f=><div key={f.fingerprint} className="my-3 text-sm"><p className={f.severity==='ERROR'?'text-rose-300':'text-amber-300'}>{f.severity}: {f.message}</p><p className="text-zinc-500">{f.path}</p>{board.waivers.some(w=>w.findingFingerprint===f.fingerprint)?<p>Waived with producer reason.</p>:f.waivable&&<Button variant="outline" disabled={disabled||dirty||!['PLANNED','IN_REVIEW'].includes(board.active?.state??'')} onClick={()=>setDialogAction({kind:'waive',findingFingerprint:f.fingerprint,message:f.message,path:f.path})}>Waive finding</Button>}</div>)}{board?.approval&&<p className={historicalValidation?'text-amber-300':'text-emerald-300'}>Approval recorded for revision {board.revision?.revisionNo}. {historicalValidation?'This remains historical audit evidence only.':'Evidence is bound to this content, waiver set, and current ruleset.'}</p>}</section>
    <section className="border-t border-zinc-800 py-5"><h2 className="font-semibold mb-3">Revision history</h2><div className="flex gap-2 flex-wrap">{board?.history.map(r=><Button key={r.id} variant="outline" disabled={busy||dirty||Boolean(pending)} onClick={()=>void load(r.id).catch(()=>setError('Unable to read history.'))}>Revision {r.revisionNo} · {r.state}</Button>)}</div></section>
    <ReasonDialog
      open={dialogAction !== null}
      title={
        dialogAction?.kind === 'approve'
          ? `Approve story revision ${dialogAction.revisionNo}`
          : dialogAction?.kind === 'waive'
            ? 'Waive continuity finding'
            : dialogAction?.kind === 'discard-story'
              ? 'Discard local storyboard state'
              : dialogAction?.kind === 'discard-attempt'
                ? 'Discard pending attempt'
                : dialogAction?.kind === 'reload-dirty'
                  ? 'Discard unsaved edits'
                  : 'Upgrade Story Bible to v2'
      }
      description={
        dialogAction?.kind === 'approve'
          ? `Approve revision ${dialogAction.revisionNo}? This approves story intent (Gate 1); video and keyframe generation still require their own gates.`
          : dialogAction?.kind === 'waive'
            ? `${dialogAction.message} (${dialogAction.path})`
            : dialogAction?.kind === 'discard-story'
              ? 'Discard local work and pending request? An uncertain request may already have saved a revision on the server. Reload server state to reconcile.'
              : dialogAction?.kind === 'discard-attempt'
                ? `Discard pending attempt record (${dialogAction.attemptKind} · ${dialogAction.provider})? An uncertain request may already have committed on the ledger.`
                : dialogAction?.kind === 'reload-dirty'
                  ? 'Discard unsaved edits and reload the current server revision?'
                  : 'Binding a reference asset upgrades the Story Bible to v2, creates a new DRAFT StoryRevision when saved, and requires re-approval (existing selection badges will reset).'
      }
      confirmLabel={
        dialogAction?.kind === 'approve'
          ? 'Confirm approval'
          : dialogAction?.kind === 'waive'
            ? 'Confirm waiver'
            : dialogAction?.kind === 'reload-dirty'
              ? 'Discard & reload'
              : dialogAction?.kind === 'upgrade-bible-v2'
                ? 'Upgrade & bind'
                : 'Confirm discard'
      }
      tone={
        dialogAction?.kind === 'approve'
          ? 'primary'
          : dialogAction?.kind === 'discard-story' || dialogAction?.kind === 'discard-attempt'
            ? 'danger'
            : 'warning'
      }
      requireReason={dialogAction?.kind === 'waive'}
      maxReasonLength={dialogAction?.kind === 'waive' ? WAIVER_MAX_REASON_LENGTH : undefined}
      reasonLabel="Producer waiver reason"
      reasonPlaceholder="Reason for accepting this wardrobe/held-prop mismatch..."
      onCancel={() => setDialogAction(null)}
      onConfirm={reason => {
        if (!dialogAction) return;
        switch (dialogAction.kind) {
          case 'approve':
            mutate('approve', token);
            break;
          case 'waive':
            mutate('waivers', { ...token, findingFingerprint: dialogAction.findingFingerprint, reason });
            break;
          case 'discard-story':
            confirmDiscard();
            break;
          case 'discard-attempt':
            discardPendingAttempt();
            break;
          case 'reload-dirty':
            reloadCurrentRevision();
            break;
          case 'upgrade-bible-v2':
            handleBindReference(dialogAction.group, dialogAction.defId, true);
            break;
        }
        setDialogAction(null);
      }}
    />
    {shot?.id && board?.revision?.shotRevisions[shot.id] && (
      <>
        <KeyframeReviewModal
          filmId={filmId}
          shotId={shot.id}
          shotRevisionId={board.revision.shotRevisions[shot.id].id}
          keyframeRequirement={board.revision.shotRevisions[shot.id].policy.effectiveRequirement}
          isOpen={keyframeModalOpen}
          onClose={() => setKeyframeModalOpen(false)}
          onReviewSubmitted={() => {
            void load();
            void refreshBudget();
            if (content) void refreshShotMedia(content.scenes.flatMap(s => s.shots));
          }}
        />
        <VideoReviewModal
          filmId={filmId}
          shotId={shot.id}
          shotRevisionId={board.revision.shotRevisions[shot.id].id}
          shotPrompt={shot.spec.prompt}
          isOpen={videoModalOpen}
          onClose={() => setVideoModalOpen(false)}
          onReviewSubmitted={() => {
            void load();
            void refreshBudget();
            if (content) void refreshShotMedia(content.scenes.flatMap(s => s.shots));
          }}
        />
      </>
    )}
      </div>
    </FilmShell>
  );
}

/** Three-pane G1 editor wrapped in BudgetProvider and FilmShell (UI-01 strangler foundation). */
export function StoryboardWorkspace({filmId}:{filmId:string}){
  return <BudgetProvider filmId={filmId}><StoryboardWorkspaceInner filmId={filmId}/></BudgetProvider>;
}
