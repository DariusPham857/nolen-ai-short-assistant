import { test, expect, type Cookie } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { approveStoryViaDialog } from './helpers/dialogs';

let filmId: string;
let cookies: Cookie[];
let firstDuration: number;

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const login = await page.request.post('/api/operator/session', {
    headers: { Origin: 'http://127.0.0.1:3000' }, data: { token: 'test-only-operator-token-32-bytes-minimum' },
  });
  expect(login.ok()).toBe(true);
  cookies = await context.cookies();
  const created = await page.request.post('/api/films', {
    headers: { Origin: 'http://127.0.0.1:3000', 'Idempotency-Key': randomUUID() },
    data: { title: 'NLE redesign fixture', brief: 'The Last Light', budgetLimitUsdMicros: '10000000', durationTargetSeconds: 45, aspectRatio: '9:16' },
  });
  expect(created.status()).toBe(201);
  filmId = (await created.json()).id as string;
  await page.goto(`/films/${filmId}/storyboard`);
  await expect(page.getByText('NLE redesign fixture', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true }).click();
  await page.getByRole('button', { name: 'Save new revision', exact: true }).click();
  await page.getByRole('button', { name: 'Mark planned', exact: true }).click();
  await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await approveStoryViaDialog(page);
  const board = await (await page.request.get(`/api/films/${filmId}/storyboard`)).json();
  firstDuration = board.revision.content.scenes[0].shots[0].spec.durationSeconds as number;
  await context.close();
});

test.beforeEach(async ({ page }) => {
  await page.context().addCookies(cookies);
  await page.goto(`/films/${filmId}/storyboard#production`);
  await expect(page.getByTestId('nle-preview')).toBeVisible();
});

test('UI2-AT-01/02: NLE defaults, selection survives Overview, timeline and inspector agree', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'NLE Studio', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const timeline = page.locator('.nle-timeline');
  await timeline.getByRole('button').nth(2).click();
  await expect(page.getByTestId('production-inspector')).toContainText('Shot 3 of 8');
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.getByTestId('nle-preview')).toHaveCount(0);
  await expect(page.getByTestId('production-inspector')).toContainText('Shot 3 of 8');
  await page.getByRole('button', { name: 'NLE Studio', exact: true }).click();
  await expect(page.locator('.nle-timeline button').nth(2)).toHaveAttribute('aria-pressed', 'true');
});

test('UI2-AT-03: placeholder sequence crosses a cut and explicit selection pauses', async ({ page }) => {
  const seek = page.getByLabel('Sequence position', { exact: true });
  await seek.fill(String(firstDuration - 0.1));
  await page.getByRole('button', { name: 'Play sequence', exact: true }).click();
  await expect(page.getByTestId('production-inspector')).toContainText('Shot 2 of 8');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.locator('.nle-timeline button').nth(3).click();
  await expect(page.getByRole('button', { name: 'Play sequence', exact: true })).toBeVisible();
  await expect(page.getByTestId('production-inspector')).toContainText('Shot 4 of 8');
  await expect(page.getByTestId('nle-frame')).toContainText('Missing video');
});

test('UI2-AT-06: VI/EN persists across reload while retaining the selected shot', async ({ page }) => {
  await page.locator('.nle-timeline button').nth(2).click();
  await page.getByRole('button', { name: 'VI', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect(page.getByRole('button', { name: 'Tổng quan', exact: true })).toBeVisible();
  await expect(page.locator('.nle-timeline button').nth(2)).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Tổng quan', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: 'Overview', exact: true })).toBeVisible();
});

test('UI2-AT-05/08: responsive NLE and missing-reference comparison remain usable', async ({ page }) => {
  for (const [width, height] of [[1440,900],[1280,720],[1024,768],[390,844]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByTestId('nle-preview')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.getByTestId('budget-bar')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Compare reference', exact: true }).click();
  await expect(page.getByText('No bound reference for this shot', { exact: true })).toBeVisible();
});


test('UI2-AT-06: language changes retain unsaved story edits without posting mutations', async ({ page }) => {
  await page.getByTestId('pipeline-stepper').getByRole('button', { name: '3. Story & Bible', exact: true }).click();
  await page.getByLabel('Shot prompt', { exact: true }).fill('Original unsaved prompt · giữ nguyên nội dung');
  let writes = 0;
  page.on('request', request => { if (request.method() !== 'GET') writes++; });
  await page.getByRole('button', { name: 'VI', exact: true }).click();
  await expect(page.getByLabel('Prompt của shot', { exact: true })).toHaveValue('Original unsaved prompt · giữ nguyên nội dung');
  await expect(page.getByRole('button', { name: 'Lưu phiên bản mới', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(page.getByLabel('Shot prompt', { exact: true })).toHaveValue('Original unsaved prompt · giữ nguyên nội dung');
  expect(writes).toBe(0);
});
