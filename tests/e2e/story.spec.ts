import { openPlanningTools } from './helpers/dialogs';
import { loadFixtureProposal } from './helpers/dialogs';
import { test, expect, type Page, type Cookie } from '@playwright/test';
import { canonicalStory, type Storyboard } from '@nolen/contracts';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { approveStoryViaDialog, confirmReasonDialog } from './helpers/dialogs';
const token='test-only-operator-token-32-bytes-minimum';
let cookies:Cookie[]=[];
test.beforeAll(async({browser})=>{
  test.setTimeout(90000);
  const context=await browser.newContext();const page=await context.newPage();
  try{
  await page.goto('/unlock');await page.getByLabel('Operator token').fill(token);
  const [login]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/operator/session')),page.getByRole('button',{name:'Unlock workspace',exact:true}).click()]);
  // FC tests intentionally consume the limiter. Respect its cooldown; never bypass production auth.
  if(login.status()===429){
    await page.waitForTimeout(Math.min(61,Number(login.headers()['retry-after']??60)+1)*1000);await page.getByRole('button',{name:'Unlock workspace',exact:true}).click();
  }
  await expect(page).toHaveURL(/\/films\/new$/);
  cookies=await context.cookies();
  }finally{await context.close();}
});
/** Reuse one session obtained through the real UI; each test still receives a fresh Film/tab. */
async function open(page:Page){
  await page.context().addCookies(cookies);
  const response=await page.request.post('/api/films',{headers:{Origin:'http://127.0.0.1:3000','Idempotency-Key':randomUUID()},data:{title:'Story browser Film',brief:'The Last Light',budgetLimitUsdMicros:'9007199254740993',durationTargetSeconds:45,aspectRatio:'9:16'}});
  expect(response.status()).toBe(201);const film=await response.json() as {id:string};
  await page.goto(`/films/${film.id}/storyboard`);await expect(page.getByRole('heading',{name:'Story Planning',exact:true})).toBeVisible();return film.id;
}
async function fixture(page:Page){await loadFixtureProposal(page);await expect(page.getByText(/FIXTURE proposal —/)).toBeVisible();}
async function save(page:Page){await page.getByRole('button',{name:'Save new revision',exact:true}).click();await expect(page.getByRole('button',{name:'Validate story',exact:true})).toBeEnabled();}

for (const status of [401, 409]) test(`preserves a pending-only legacy Story after HTTP ${status}`, async ({page}) => {
  const id = await open(page);
  const content = canonicalStory();
  const prompt = content.scenes[0].shots[0].spec.prompt;
  await page.evaluate(({id, content, key}) => {
    sessionStorage.removeItem(`nolen-story-${id}-draft`);
    sessionStorage.setItem(`nolen-story-${id}-pending`, JSON.stringify({key, route:'revisions', body:{expectedStoryRevisionId:null, expectedStateVersion:0, content}}));
  }, {id, content, key: randomUUID()});
  await page.reload();
  await page.route('**/storyboard/revisions', route => route.fulfill({status,contentType:'application/json',body:JSON.stringify({error:{code:status===401?'UNAUTHORIZED':'VERSION_CONFLICT',message:'Reload the current storyboard',requestId:'test'}})}));
  await page.getByRole('button',{name:'Retry same request',exact:true}).click();
  if (status === 401) {
    await expect(page).toHaveURL(/\/unlock\?/);
    await page.goto(`/films/${id}/storyboard`);
  }
  await expect(page.getByLabel('Shot prompt',{exact:true})).toHaveValue(prompt);
  await expect(page.getByRole('button',{name:'Review Film inputs for this draft'})).toBeVisible();
  await page.getByRole('button',{name:'VI',exact:true}).click();
  const dialogSeen = new Promise<void>(resolve => page.once('dialog', async dialog => {
    expect(dialog.message()).toContain('Kiểm tra thông tin phim trước khi lưu kịch bản hiện có.');
    expect(dialog.message()).toContain('The Last Light');
    expect(dialog.message()).toContain('Thời lượng: 45s');
    await dialog.dismiss(); resolve();
  }));
  await page.getByRole('button',{name:'Kiểm tra thông tin phim cho bản nháp này'}).click();
  await dialogSeen;
  await page.getByRole('button',{name:'EN',exact:true}).click();
  await page.reload();
  await expect(page.getByLabel('Shot prompt',{exact:true})).toHaveValue(prompt);
});

test('canonical 45s/eight-shot approval persists; edits fork history, mobile remains usable',async({page})=>{
  const id=await open(page);await fixture(page);
  await expect(page.getByText('45s · 8 shots · 9:16',{exact:true})).toBeVisible();await save(page);
  await expect(page.getByText('Keyframe: REQUIRED',{exact:true})).toBeVisible();await expect(page.getByText('No blocking findings under story-approval-2.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Mark planned',exact:true}).click();await expect(page.getByTestId('story-state')).toHaveText('PLANNED');
  await page.getByRole('button',{name:'Submit for review',exact:true}).click();await expect(page.getByTestId('story-state')).toHaveText('IN_REVIEW');
  await approveStoryViaDialog(page);
  await expect(page.getByTestId('story-state')).toHaveText('APPROVED');await page.reload();await expect(page.getByTestId('story-state')).toHaveText('APPROVED');
  await page.screenshot({path:test.info().outputPath('story-approved-desktop.png'),fullPage:true});
  await page.getByLabel('Shot prompt',{exact:true}).fill('Updated shot after approval');await save(page);
  await expect(page.getByTestId('story-state')).toHaveText('DRAFT');
  await page.getByRole('button',{name:'Revision 1 · APPROVED',exact:true}).click();
  await expect(page.getByTestId('story-state')).toHaveText('History · APPROVED');await expect(page.getByLabel('Shot prompt',{exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Actions for Shot 1',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Reload current revision',exact:true}).click();await expect(page.getByLabel('Shot prompt',{exact:true})).toHaveValue('Updated shot after approval');
  await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Actions for Shot 1',exact:true}).click();await expect(page.getByRole('button',{name:'Move shot down',exact:true})).toBeVisible();
  await page.screenshot({path:test.info().outputPath('story-mobile.png'),fullPage:true});
  const read=await page.request.get(`/api/films/${id}/storyboard`);const board=await read.json() as Storyboard;expect(board.history).toHaveLength(2);expect(board.currentRuleSetVersion).toBe('story-approval-2');
});

test('lost response preserves pending key/payload across reload and retry creates no duplicate revision',async({page})=>{
  const id=await open(page);await fixture(page);let key='';
  await page.route('**/storyboard/revisions',async route=>{key=route.request().headers()['idempotency-key'];await route.fetch();await route.abort();});
  await page.getByRole('button',{name:'Save new revision',exact:true}).click();await expect(page.getByRole('button',{name:'Retry same request',exact:true})).toBeEnabled();
  await page.unroute('**/storyboard/revisions');await page.reload();await expect(page.getByRole('button',{name:'Retry same request',exact:true})).toBeEnabled();
  let retry='';page.on('request',r=>{if(r.url().endsWith('/storyboard/revisions'))retry=r.headers()['idempotency-key'];});
  await page.getByRole('button',{name:'Retry same request',exact:true}).click();await expect(page.getByRole('button',{name:'Validate story',exact:true})).toBeEnabled();expect(retry).toBe(key);
  const board=await (await page.request.get(`/api/films/${id}/storyboard`)).json() as Storyboard;expect(board.history).toHaveLength(1);
});

test('stale external write rejects save without losing draft; manual planning, duplicate/remove/reorder controls work',async({page})=>{
  const id=await open(page);await openPlanningTools(page);await page.getByRole('button',{name:'Start manual plan',exact:true}).click();await save(page);
  await page.getByRole('button',{name:'Actions for Shot 1',exact:true}).click();
  await page.getByRole('button',{name:'Duplicate shot',exact:true}).click();await expect(page.getByText('60s · 2 shots · 9:16',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Actions for Shot 1',exact:true}).click();
  await page.getByRole('button',{name:'Move shot down',exact:true}).focus();await page.keyboard.press('Enter');
  await page.getByRole('button',{name:'Actions for Shot 2',exact:true}).click();await page.getByRole('button',{name:'Remove shot',exact:true}).click();
  await page.getByLabel('Shot prompt',{exact:true}).fill('Keep my unsaved draft');
  const board=await (await page.request.get(`/api/films/${id}/storyboard`)).json() as Storyboard;
  const external=await page.request.post(`/api/films/${id}/storyboard/revisions`,{headers:{Origin:'http://127.0.0.1:3000','Idempotency-Key':randomUUID()},data:{expectedStoryRevisionId:board.active!.id,expectedStateVersion:board.active!.stateVersion,content:canonicalStory()}});expect(external.status()).toBe(201);
  await page.getByRole('button',{name:'Save new revision',exact:true}).click();await expect(page.getByRole('alert').filter({hasText:'Reload the current storyboard'})).toContainText(/Reload/);
  await expect(page.getByLabel('Shot prompt',{exact:true})).toHaveValue('Keep my unsaved draft');await page.reload();await expect(page.getByLabel('Shot prompt',{exact:true})).toHaveValue('Keep my unsaved draft');
});

test('5xx after Story commit retains the same key and payload until a definite replay response',async({page})=>{
  const id=await open(page);await fixture(page);let key='';
  await page.route('**/storyboard/revisions',async route=>{key=route.request().headers()['idempotency-key'];const committed=await route.fetch();expect(committed.status()).toBe(201);await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'DATABASE_UNAVAILABLE',message:'Test response lost after commit',requestId:'test-only'}})});});
  await page.getByRole('button',{name:'Save new revision',exact:true}).click();await expect(page.getByRole('button',{name:'Retry same request',exact:true})).toBeEnabled();
  await page.unroute('**/storyboard/revisions');let replayKey='';page.on('request',r=>{if(r.url().endsWith('/storyboard/revisions'))replayKey=r.headers()['idempotency-key'];});
  await page.getByRole('button',{name:'Retry same request',exact:true}).click();await expect(page.getByRole('button',{name:'Validate story',exact:true})).toBeEnabled();expect(replayKey).toBe(key);
  const board=await(await page.request.get(`/api/films/${id}/storyboard`)).json() as Storyboard;expect(board.history).toHaveLength(1);
});

test('Gemini proposal loads LIVE_LLM provenance, preserves draft on error, survives reload, marks findings stale on edit, and saves without auto-approve (FP-AT-05)',async({page})=>{
  const id=await open(page);
  // Start manual plan and save so we have a baseline, then edit or start fresh
  await openPlanningTools(page);await page.getByRole('button',{name:'Start manual plan',exact:true}).click();
  await page.getByLabel('Shot prompt',{exact:true}).fill('Draft before Gemini error');

  // Generate button is locked when dirty
  await openPlanningTools(page);await expect(page.getByRole('button',{name:'Generate story with Gemini',exact:true})).toBeDisabled();
  await save(page);
  await openPlanningTools(page);await expect(page.getByRole('button',{name:'Generate story with Gemini',exact:true})).toBeEnabled();

  // Error preserves existing saved/loaded draft
  await page.route('**/storyboard/plan-proposals',async route=>{
    const body=route.request().postDataJSON() as {mode?:string};
    expect(body.mode).toBe('GEMINI_FREE_PLANNER');
    await route.fulfill({status:422,contentType:'application/json',body:JSON.stringify({error:{code:'FREE_PLANNER_BILLING_UNATTESTED',message:'Attestation required',requestId:'test-only'}})});
  });
  await openPlanningTools(page);await page.getByRole('button',{name:'Generate story with Gemini',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'Attestation required'})).toContainText('Attestation required');
  await expect(page.getByLabel('Shot prompt',{exact:true})).toHaveValue('Draft before Gemini error');
  await page.unroute('**/storyboard/plan-proposals');

  // Successful Gemini proposal
  await page.route('**/storyboard/plan-proposals',async route=>{
    await route.fulfill({
      status:200,
      contentType:'application/json',
      body:JSON.stringify({
        provenance:{source:'LIVE_LLM',model:'gemini-3.5-flash-lite',liveInference:true},
        content:canonicalStory(),
        filmBasis:{brief:'The Last Light',durationTargetSeconds:45,aspectRatio:'9:16',styleNotes:null},
        findings:[{fingerprint:'a'.repeat(64),code:'TARGET_DURATION',severity:'WARNING',path:'duration',message:'Total 45s sample finding',waivable:false}],
      }),
    });
  });
  await openPlanningTools(page);await page.getByRole('button',{name:'Generate story with Gemini',exact:true}).click();
  await expect(page.getByTestId('proposal-banner')).toContainText('LIVE_LLM proposal · gemini-3.5-flash-lite · liveInference: true');
  await expect(page.getByTestId('proposal-banner')).toContainText('TARGET_DURATION');
  await page.unroute('**/storyboard/plan-proposals');

  // Survives reload
  await page.reload();
  await expect(page.getByTestId('proposal-banner')).toContainText('LIVE_LLM proposal · gemini-3.5-flash-lite · liveInference: true');
  await expect(page.getByTestId('proposal-banner')).toContainText('TARGET_DURATION');

  // Editing marks findings stale and locks Gemini button
  await page.getByLabel('Shot prompt',{exact:true}).fill('Edited Gemini shot prompt');
  await expect(page.getByTestId('proposal-banner')).toContainText('stale (edited since proposal)');
  await openPlanningTools(page);await expect(page.getByRole('button',{name:'Generate story with Gemini',exact:true})).toBeDisabled();

  // Saving sends clean saveStorySchema without auto-approve and clears proposal banner
  await save(page);
  await expect(page.getByTestId('proposal-banner')).toHaveCount(0);
  await expect(page.getByTestId('story-state')).toHaveText('DRAFT');
  const board=await(await page.request.get(`/api/films/${id}/storyboard`)).json() as Storyboard;
  expect(board.history).toHaveLength(2);
});

test('Gemini proposal locks workspace with storageBlocked when sessionStorage.setItem fails (FP-AT-05b)',async({page})=>{
  await open(page);
  await openPlanningTools(page);await page.getByRole('button',{name:'Start manual plan',exact:true}).click();
  await page.getByLabel('Shot prompt',{exact:true}).fill('Saved before quota error');
  await save(page);

  await page.route('**/storyboard/plan-proposals',async route=>{
    await route.fulfill({
      status:200,
      contentType:'application/json',
      body:JSON.stringify({
        provenance:{source:'LIVE_LLM',model:'gemini-3.5-flash-lite',liveInference:true},
        content:canonicalStory(),
        findings:[],
        filmBasis:{brief:'The Last Light',durationTargetSeconds:45,aspectRatio:'9:16',styleNotes:null},
      }),
    });
  });

  await page.evaluate(()=>{
    const orig=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k:string,v:string){
      if(k.endsWith('-draft'))throw new DOMException('Quota exceeded','QuotaExceededError');
      return orig.call(this,k,v);
    };
  });

  await openPlanningTools(page);await page.getByRole('button',{name:'Generate story with Gemini',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'Tab storage is unavailable. Restore storage before sending changes.'})).toContainText('Tab storage is unavailable. Restore storage before sending changes.');
  await expect(page.getByRole('button',{name:'Discard local state',exact:true})).toBeEnabled();
  await expect(page.getByLabel('Shot prompt',{exact:true})).toBeDisabled();
  await expect(page.getByLabel('Shot prompt',{exact:true})).toHaveValue('Saved before quota error');
  await page.getByRole('button', { name: 'Expand all', exact: true }).click();
  await expect(page.locator('[data-story-section][open]')).toHaveCount(8);
  await expect(page.getByLabel('Script', { exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Collapse all', exact: true }).click();
  await page.getByTestId('story-section-script').locator('summary').click();
  await expect(page.getByLabel('Script', { exact: true })).toBeDisabled();
  await page.unroute('**/storyboard/plan-proposals');
});

test('UI-AT-04: ReasonDialog enforces non-empty reason and 2000-char waiverSchema limit on Waive finding',async({page})=>{
  await open(page);await fixture(page);
  await page.getByLabel('end held: Lamp',{exact:true}).check();
  await save(page);
  await page.getByRole('button',{name:'Mark planned',exact:true}).click();
  await expect(page.getByTestId('story-state')).toHaveText('PLANNED');
  await page.getByRole('button',{name:'Validate story',exact:true}).click();

  const waiveBtn=page.getByRole('button',{name:'Waive finding',exact:true}).first();
  await expect(waiveBtn).toBeEnabled();
  await waiveBtn.click();

  const waiveDialog=page.getByRole('dialog',{name:'Waive continuity finding'});
  await expect(waiveDialog).toBeVisible();
  const confirmWaiverBtn=waiveDialog.getByRole('button',{name:'Confirm waiver',exact:true});
  await expect(confirmWaiverBtn).toBeDisabled();

  await waiveDialog.getByRole('textbox').fill('   ');
  await expect(confirmWaiverBtn).toBeDisabled();
  await expect(waiveDialog.getByRole('alert')).toContainText('A non-empty reason is required.');

  // Exceeding waiverSchema max (2000 chars) surfaces error immediately without submitting
  await waiveDialog.getByRole('textbox').fill('w'.repeat(2001));
  await expect(confirmWaiverBtn).toBeDisabled();
  await expect(waiveDialog.getByRole('alert')).toContainText('Reason must be 2000 characters or fewer.');

  // 1200-char reason (>1000 asset review limit, <=2000 waiverSchema limit) is accepted and saved
  const longValidWaiver='Intentional prop pickup between Shot 1 and Shot 2. '.padEnd(1200,'x');
  await waiveDialog.getByRole('textbox').fill(longValidWaiver);
  await expect(waiveDialog.getByRole('alert')).toHaveCount(0);
  await expect(confirmWaiverBtn).toBeEnabled();
  await confirmWaiverBtn.click();

  await expect(waiveDialog).toBeHidden();
  await expect(page.getByText('Waived with producer reason.',{exact:true})).toBeVisible();
});

test('UI-AT-05: computeGate1 surfaces TARGET_DURATION warning without blocking, blocks on unwaived ERROR, and renders Impact Preview + N-1->N continuity strip',async({page})=>{
  // Part 1: 30s manual plan on 45s target film triggers TARGET_DURATION WARNING without blocking Gate 1
  await open(page);
  await openPlanningTools(page);await page.getByRole('button',{name:'Start manual plan',exact:true}).click();
  await save(page);
  const drawer=page.getByTestId('top-findings-drawer');
  await expect(drawer).toContainText('TARGET_DURATION');
  await expect(page.getByTestId('gate1-status')).toHaveText('NEEDS_PROGRESSION');

  await page.getByRole('button',{name:'Mark planned',exact:true}).click();
  await expect(page.getByTestId('story-state')).toHaveText('PLANNED');
  await page.getByRole('button',{name:'Submit for review',exact:true}).click();
  await expect(page.getByTestId('story-state')).toHaveText('IN_REVIEW');
  await expect(page.getByTestId('gate1-status')).toHaveText('READY_TO_APPROVE');
  await expect(page.getByRole('button',{name:'Approve story',exact:true})).toBeEnabled();
  await approveStoryViaDialog(page);
  await expect(page.getByTestId('story-state')).toHaveText('APPROVED');

  // Part 2: Multi-shot fixture -> Impact Preview on approved edit -> N-1->N continuity strip -> blocking ERROR gating until waived
  await open(page);await fixture(page);await save(page);
  await page.getByRole('button',{name:'Mark planned',exact:true}).click();
  await page.getByRole('button',{name:'Submit for review',exact:true}).click();
  await approveStoryViaDialog(page);
  await expect(page.getByTestId('story-state')).toHaveText('APPROVED');

  // Edit Shot 2 -> Impact Preview shows Revision 2 (DRAFT) and affected Shot 2
  await page.getByRole('button',{name:'Shot 2',exact:true}).click();
  await page.getByLabel('Shot prompt',{exact:true}).fill('Edited Shot 2 prompt after approval');
  const impact=page.getByTestId('impact-preview-banner');
  await expect(impact).toBeVisible();
  await expect(impact).toContainText('Revision 2 (DRAFT)');
  await expect(impact).toContainText('Scene 1 · Shot 2');

  // Create continuity mismatch between Shot 1 End and Shot 2 Start
  await page.getByRole('button',{name: 'Shot 1', exact: true}).click();
  await page.getByLabel('end held: Lamp',{exact:true}).check();
  await page.getByRole('button',{name:'Shot 2',exact:true}).click();
  const strip=page.getByTestId('continuity-strip');
  await expect(strip).toContainText('Shot 1 End → Shot 2 Start');
  await expect(strip).toContainText('MISMATCH');

  await save(page);
  await page.getByRole('button',{name:'Mark planned',exact:true}).click();
  await page.getByRole('button',{name:'Submit for review',exact:true}).click();
  await expect(page.getByTestId('gate1-status')).toHaveText('BLOCKED');
  await expect(page.getByRole('button',{name:'Approve story',exact:true})).toBeDisabled();

  const blocker = drawer.getByTestId('gate-finding').filter({ hasText: 'WARDROBE_PROP' }).first();
  const shotLink = blocker.getByRole('link', { name: 'Go to Shot 2', exact: true });
  await expect(shotLink).toBeVisible();
  await shotLink.click();
  const inspector = page.getByRole('heading', { name: 'Editing Scene 1 · Shot 2', exact: true });
  await expect(inspector).toBeFocused();
  await expect(strip).toContainText('Shot 1 End → Shot 2 Start');
  await page.getByTestId('story-section-characters').locator('summary').click();
  await blocker.getByRole('link', { name: 'Go to Hero', exact: true }).click();
  const heroCard = page.getByTestId('bible-card-characters-hero');
  await expect(heroCard).toBeFocused();
  await expect(heroCard).toContainText('Used by 8 shots');
  await page.getByTestId('story-section-characters').locator('summary').click();
  await blocker.getByRole('link', { name: 'Go to Hero', exact: true }).click();
  await expect(heroCard).toBeFocused();
  const sceneCard = page.getByTestId('story-scene-card').first();
  await expect(sceneCard).toContainText('8 shots · 45s');
  await expect(sceneCard.getByRole('button', { name: 'Shot 2', exact: true })).toContainText('1 blocking');
  await page.getByRole('button', { name: 'Expand all', exact: true }).click();

  await page.getByRole('button',{name:'Waive finding',exact:true}).first().click();
  await confirmReasonDialog(page,{
    title:'Waive continuity finding',
    confirmLabel:'Confirm waiver',
    reason:'Intentional prop handoff between Shot 1 and Shot 2',
  });
  await expect(page.getByTestId('gate1-status')).toHaveText('READY_TO_APPROVE');
  await expect(page.getByRole('button',{name:'Approve story',exact:true})).toBeEnabled();
  await approveStoryViaDialog(page);
  await expect(page.getByTestId('story-state')).toHaveText('APPROVED');

  // Part 3: Removing a shot or reordering on an APPROVED revision keeps Impact Preview visible;
  // Sync mismatches preserves INTENDED_TRANSITION on location while syncing lighting MISMATCH
  await page.getByRole('button',{name:'Shot 8',exact:true}).click();
  await page.getByRole('button',{name:'Actions for Shot 8',exact:true}).click();
  await page.getByRole('button',{name:'Remove shot',exact:true}).click();
  await expect(impact).toBeVisible();
  await expect(impact).toContainText('1 removed');
  await expect(impact).toContainText('Removed from revision');

  await page.getByRole('button',{name:'Reload current revision',exact:true}).click();
  await confirmReasonDialog(page,{title:'Discard unsaved edits',confirmLabel:'Discard & reload'});
  await expect(impact).toBeHidden();

  await expect(shotLink).toBeVisible();
  await page.getByRole('button',{name:'Shot 2',exact:true}).click();
  await page.getByRole('button',{name:'Actions for Shot 2',exact:true}).click();
  await page.getByRole('button',{name:'Move shot up',exact:true}).click();
  await expect(drawer.getByRole('link', { name: 'Go to Shot 2', exact: true })).toHaveCount(0);
  await expect(impact).toBeVisible();
  await expect(impact).toContainText('2 reordered');
  await expect(impact).toContainText('ShotRevisions can be reused');

  await page.getByRole('button',{name:'Reload current revision',exact:true}).click();
  await confirmReasonDialog(page,{title:'Discard unsaved edits',confirmLabel:'Discard & reload'});

  // Selective sync on Shot 3 (Shot 2 -> Shot 3): switch Shot 3 to Hallway with Intentional location change + lighting mismatch
  await page.getByRole('button',{name:'Add locations',exact:true}).click();
  await page.getByLabel('locations 2 name',{exact:false}).fill('Hallway');
  await page.getByRole('button',{name: 'Shot 3', exact: true}).click();
  await page.getByLabel('Shot location',{exact:true}).selectOption({label:'Hallway'});
  await page.getByLabel('Intentional location change',{exact:true}).check();
  await page.getByLabel('start lighting',{exact:true}).fill('Harsh neon');
  await expect(strip).toContainText('Shot 2 End → Shot 3 Start');
  await expect(strip).toContainText('INTENDED_TRANSITION');
  await expect(strip).toContainText('1 MISMATCH');
  await page.getByRole('button',{name:'Sync mismatches from Shot 2 end',exact:true}).click();
  await expect(page.getByLabel('start lighting',{exact:true})).toHaveValue('Warm evening');
  await expect(page.getByLabel('Shot location',{exact:true})).toHaveValue(/ref-/);
  await expect(strip).toContainText('INTENDED_TRANSITION');
  await expect(strip).toContainText('ALIGNED');
});


test('UI-AT-07: collapsible Story and Bible preserves drafts and supports keyboard and mobile', async ({ page }) => {
  await open(page); await fixture(page); await save(page);
  if (process.env.UI07_CAPTURE) {
    mkdirSync('docs/design/evidence/ui-07', { recursive: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('region', { name: 'Script and Story Bible', exact: true }).evaluate(element => {
      const headerHeight = document.querySelector('header.sticky')?.getBoundingClientRect().height ?? 0;
      window.scrollTo(0, element.getBoundingClientRect().top + scrollY - headerHeight - 16);
    });
    await page.screenshot({ path: `docs/design/evidence/ui-07/${process.env.UI07_CAPTURE}-desktop.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('region', { name: 'Script and Story Bible', exact: true }).evaluate(element => {
      const headerHeight = document.querySelector('header.sticky')?.getBoundingClientRect().height ?? 0;
      window.scrollTo(0, element.getBoundingClientRect().top + scrollY - headerHeight - 16);
    });
    await page.screenshot({ path: `docs/design/evidence/ui-07/${process.env.UI07_CAPTURE}-mobile.png` });
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  const mutationRequests: string[] = [];
  page.on('request', request => { if (request.method() !== 'GET' && /storyboard|reference-assets/.test(request.url())) mutationRequests.push(request.url()); });
  const section = (key: string) => page.getByTestId(`story-section-${key}`);
  await expect(section('script')).toHaveAttribute('open', '');
  await expect(section('characters')).toHaveAttribute('open', '');
  for (const key of ['narrative', 'references', 'wardrobes', 'props', 'locations', 'styleRefs']) {
    await expect(section(key)).not.toHaveAttribute('open', '');
  }
  await page.getByRole('button', { name: 'Expand all', exact: true }).click();
  await expect(page.locator('[data-story-section][open]')).toHaveCount(8);
  await page.getByRole('button', { name: 'Collapse all', exact: true }).click();
  await expect(page.locator('[data-story-section][open]')).toHaveCount(0);
  if (process.env.UI07_CAPTURE) {
    const region = page.getByRole('region', { name: 'Script and Story Bible', exact: true });
    await region.evaluate(element => {
      const headerHeight = document.querySelector('header.sticky')?.getBoundingClientRect().height ?? 0;
      window.scrollTo(0, element.getBoundingClientRect().top + scrollY - headerHeight - 16);
    });
    const bounds = await region.boundingBox();
    const last = await section('styleRefs').boundingBox();
    if (bounds && last) await page.screenshot({ path: `docs/design/evidence/ui-07/${process.env.UI07_CAPTURE}-collapsed-overview.png`, clip: { x: bounds.x, y: bounds.y, width: bounds.width, height: last.y + last.height - bounds.y } });
  }
  await expect(page.getByRole('button', { name: 'Validate story', exact: true })).toBeEnabled();
  const scriptToggle = section('script').locator('summary');
  await scriptToggle.focus(); await page.keyboard.press('Enter');
  await expect(section('script')).toHaveAttribute('open', '');
  await page.keyboard.press('Space');
  await expect(section('script')).not.toHaveAttribute('open', '');
  await page.keyboard.press('Tab');
  // Script now precedes Scene/Shot editing in the left pane.
  await expect(page.getByLabel('Scene 1 title', { exact: true })).toBeFocused();
  await section('narrative').locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(section('narrative')).toHaveAttribute('open', '');
  await scriptToggle.focus(); await page.keyboard.press('Enter');
  await page.getByLabel('Script', { exact: true }).fill('Unsaved script survives collapse');
  await scriptToggle.click(); await scriptToggle.click();
  await expect(page.getByLabel('Script', { exact: true })).toHaveValue('Unsaved script survives collapse');
  await section('references').locator('summary').click();
  await page.getByLabel('Reference label', { exact: true }).fill('Unsubmitted reference');
  await page.locator('input[type="file"]').setInputFiles({ name: 'draft.png', mimeType: 'image/png', buffer: Buffer.from('draft-file') });
  await section('references').locator('summary').click();
  await section('references').locator('summary').click();
  await expect(page.getByLabel('Reference label', { exact: true })).toHaveValue('Unsubmitted reference');
  expect(await page.locator('input[type="file"]').evaluate((input: HTMLInputElement) => input.files?.length)).toBe(1);
  expect(mutationRequests).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Expand all', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await expect(section('script')).toHaveAttribute('open', '');
  await expect(section('characters')).toHaveAttribute('open', '');
  await expect(section('references')).not.toHaveAttribute('open', '');
  await page.getByRole('button', { name: 'Expand all', exact: true }).click();
  await page.getByRole('button', { name: 'Add locations', exact: true }).click();
  await expect(page.getByLabel('locations 2 name', { exact: false })).toBeFocused();
});
