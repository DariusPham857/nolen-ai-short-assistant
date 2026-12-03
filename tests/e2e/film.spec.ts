import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
const token='test-only-operator-token-32-bytes-minimum';

/** Use the actual unlock form, never inject authenticated state into the app. */
async function unlock(page:import('@playwright/test').Page) {
  await page.goto('/unlock');await page.getByLabel('Operator token').fill(token);
  const submit=page.getByRole('button',{name:'Unlock workspace',exact:true});
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url().endsWith('/api/operator/session')&&r.request().method()==='POST'),
    submit.click(),
  ]);
  if(response.status()===429){
    await page.waitForTimeout((Number(response.headers()['retry-after']??60)+1)*1000);
    await submit.click();
  }
  await expect(page).toHaveURL(/\/films\/new$/);
}
/** Populate the real production form. */
async function fill(page:import('@playwright/test').Page,title:string) {
  await page.getByRole('button',{name:'Detailed setup'}).click();
  await page.getByLabel('Film title').fill(title);
  await page.getByLabel('Production brief').fill('A product walks through a quiet scene.');
  await page.getByLabel('Budget limit (USD)').fill('9007199254.740993');
}

test('unlock, create, budget persistence, reload, logout and copied-cookie replay',async({page,request})=>{
  await unlock(page);
  const database=postgres(process.env.DATABASE_URL!,{max:1});
  await database`ALTER TABLE operator_sessions RENAME TO operator_sessions_unavailable`;
  try {
    const unavailable=await page.request.get(`/api/films/${randomUUID()}`);
    expect(unavailable.status()).toBe(503);
    expect(await unavailable.text()).toContain('DATABASE_UNAVAILABLE');
  } finally {await database`ALTER TABLE operator_sessions_unavailable RENAME TO operator_sessions`;await database.end();}
  await fill(page,'Persistent Film');
  await page.getByRole('button',{name:'Create draft Film'}).click();
  await expect(page).toHaveURL(/\/films\/[0-9a-f-]+\/brief$/);
  await expect(page.getByRole('heading',{name:'Persistent Film'})).toBeVisible();
  await expect(page.getByText('Budget limit: $9007199254.740993')).toBeVisible();
  await page.screenshot({path:test.info().outputPath('film-brief.png'),fullPage:true});
  const url=page.url(); const reloaded=await page.reload();
  expect(reloaded?.headers()['cache-control']).toContain('no-store');
  await expect(page.getByRole('heading',{name:'Persistent Film'})).toBeVisible();
  await page.getByRole('link',{name:'Budget status'}).click();await expect(page).toHaveURL(/\/budget$/);
  await expect(page.getByText('$9007199254.740993').first()).toBeVisible();
  await page.getByLabel('New limit (USD)').fill('9007199255.000000');await page.getByLabel('Audit reason').fill('Owner-approved test adjustment');
  await page.getByRole('button',{name:'Update limit'}).click();await expect(page.getByText('$9007199255.000000').first()).toBeVisible();
  await page.reload();await expect(page.getByText('$9007199255.000000').first()).toBeVisible();
  await page.screenshot({path:test.info().outputPath('budget-status.png'),fullPage:true});
  const cookies=await page.context().cookies();
  const old=cookies.find(c=>c.name==='nolen_session')!;
  await page.getByRole('button',{name:'Lock workspace'}).click();
  await expect(page).toHaveURL(/\/unlock$/);
  const response=await request.get(`/api/films/${url.split('/')[4]}`,{headers:{Cookie:`nolen_session=${old.value}`}});
  expect(response.status()).toBe(401);
});

test('response lost after commit retains pending state across reload and retries same Film',async({page})=>{
  await unlock(page);await fill(page,'Uncertain Film');
  let createdId='';let key='';
  await page.route('**/api/films',async route=>{
    key=route.request().headers()['idempotency-key'];
    const response=await route.fetch();
    const body=await response.json() as {id:string};createdId=body.id;
    await route.abort('failed');
  },{times:1});
  await page.getByRole('button',{name:'Create draft Film'}).click();
  await expect(page.getByRole('alert',{name:'Create Film error'})).toContainText('Creation is not confirmed');
  await page.reload();await expect(page.getByRole('heading',{name:'Unconfirmed create request'})).toBeVisible();
  const retry=page.waitForRequest(r=>r.url().endsWith('/api/films')&&r.method()==='POST');
  await page.getByRole('button',{name:'Retry saved request'}).click();
  expect((await retry).headers()['idempotency-key']).toBe(key);
  await expect(page).toHaveURL(new RegExp(`/films/${createdId}/brief$`));
  expect(await page.evaluate(()=>sessionStorage.getItem('nolen-pending-film'))).toBeNull();
});

test('5xx after commit remains uncertain and is retried with original key',async({page})=>{
  await unlock(page);await fill(page,'Server response uncertain');
  let id='';
  await page.route('**/api/films',async route=>{
    const response=await route.fetch();id=(await response.json() as {id:string}).id;
    await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'DATABASE_UNAVAILABLE',message:'Storage unavailable',requestId:randomUUID()}})});
  },{times:1});
  await page.getByRole('button',{name:'Create draft Film'}).click();
  await expect(page.getByRole('button',{name:'Retry saved request'})).toBeVisible();
  await page.getByRole('button',{name:'Retry saved request'}).click();
  await expect(page).toHaveURL(new RegExp(`/films/${id}/brief$`));
});

test('bigint overflow rejected before request and narrow screen remains usable',async({page})=>{
  await unlock(page);await page.setViewportSize({width:390,height:844});
  await fill(page,'Overflow');await page.getByLabel('Budget limit (USD)').fill('9223372036854.775808');
  let submitted=false;page.on('request',r=>{if(r.url().endsWith('/api/films')&&r.method()==='POST')submitted=true;});
  await page.getByRole('button',{name:'Create draft Film'}).click();
  await expect(page.getByRole('alert',{name:'Create Film error'})).toContainText('Budget');expect(submitted).toBe(false);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:test.info().outputPath('create-mobile.png'),fullPage:true});
});

test('definitive validation refusal preserves form values for correction',async({page})=>{
  await unlock(page);await fill(page,'Preserved draft');
  await page.route('**/api/films',route=>route.fulfill({status:422,contentType:'application/json',body:JSON.stringify({error:{code:'VALIDATION_ERROR',message:'Check the submitted fields',requestId:randomUUID()}})}),{times:1});
  await page.getByRole('button',{name:'Create draft Film'}).click();
  await expect(page.getByRole('alert',{name:'Create Film error'})).toContainText('Check');
  await expect(page.getByLabel('Film title')).toHaveValue('Preserved draft');
  await expect(page.getByLabel('Budget limit (USD)')).toHaveValue('9007199254.740993');
});

test('canonical Host covers pages and cross-origin mutation is rejected before auth',async({request})=>{
  expect((await request.get('/',{headers:{Host:'localhost:3000'}})).status()).toBe(403);
  const rejected=await request.post('/api/operator/session',{headers:{Origin:'http://evil.invalid'},data:{token}});
  expect(rejected.status()).toBe(403);
  expect(rejected.headers()['set-cookie']).toBeUndefined();
});

test('AT-FC-QUICK-01/02: prepare an idea, edit shared fields, and confirm one Film at 390px', async ({page}, testInfo) => {
  test.setTimeout(100000);
  await page.setViewportSize({width:390,height:844});
  await unlock(page);
  const payloads: Record<string, unknown>[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/films')) {
      payloads.push(request.postDataJSON() as Record<string, unknown>);
    }
  });
  await expect(page.getByRole('button', {name:'Quick Create'})).toHaveAttribute('aria-pressed','true');
  const idea=page.getByLabel('Film idea');
  const prepare=page.getByRole('button', {name:'Prepare draft'});
  await idea.fill('   ');
  await prepare.click();
  await expect(page.getByRole('alert', {name:'Create Film error'})).toHaveText('Enter a film idea.');

  const longLine='Cà phê mang đi '.repeat(12).trim();
  const brief=`${longLine}\nMột buổi sáng vui vẻ.`;
  await idea.fill(`  ${brief}  `);
  await prepare.click();
  const preview=page.getByRole('region', {name:'Draft preview'});
  await expect(preview.getByText(longLine.slice(0,80).trim(), {exact:true})).toBeVisible();
  await expect(preview).toContainText('30 seconds');
  await expect(preview).toContainText('$0.000000');
  await expect(preview).toContainText('9:16');
  await expect(preview).toContainText('Một buổi sáng vui vẻ.');
  expect(payloads).toHaveLength(0);
  await testInfo.attach('quick-create-390', {body:await page.screenshot({fullPage:true}), contentType:'image/png'});

  await page.getByRole('button', {name:'Detailed setup'}).click();
  await expect(page.getByLabel('Production brief')).toHaveValue(brief);
  const title=`Cà phê sáng ${randomUUID()}`;
  await page.getByLabel('Film title').fill(title);
  await page.getByLabel('Duration (seconds)').fill('45');
  await page.getByLabel('Budget limit (USD)').fill('1.234567');
  await page.getByRole('button', {name:'Quick Create'}).click();
  await expect(preview).toContainText(title);
  await expect(preview).toContainText('45 seconds');
  await expect(preview).toContainText('$1.234567');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  expect(payloads).toHaveLength(0);

  await page.getByRole('button', {name:'Create draft Film'}).click();
  await expect(page).toHaveURL(/\/films\/[0-9a-f-]+\/brief$/);
  expect(payloads).toEqual([{
    title, brief, durationTargetSeconds:45, budgetLimitUsdMicros:'1234567', aspectRatio:'9:16', styleNotes:null,
  }]);
  const filmUrl=page.url().replace('/films/','/api/films/').replace(/\/brief$/,'');
  expect(await (await page.request.get(filmUrl)).json()).toMatchObject({title,status:'DRAFT',activeStoryRevisionId:null});
});
