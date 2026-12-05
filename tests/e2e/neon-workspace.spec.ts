import { test, expect, type Cookie } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { approveStoryViaDialog } from './helpers/dialogs';

let filmId: string;
let cookies: Cookie[];
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const login = await page.request.post('/api/operator/session', { headers: { Origin: 'http://127.0.0.1:3000' }, data: { token: 'test-only-operator-token-32-bytes-minimum' } });
  expect(login.ok()).toBe(true);
  cookies = await context.cookies();
  const created = await page.request.post('/api/films', { headers: { Origin: 'http://127.0.0.1:3000', 'Idempotency-Key': randomUUID() }, data: { title: 'Neon presentation fixture', brief: 'The Last Light', budgetLimitUsdMicros: '10000000', durationTargetSeconds: 45, aspectRatio: '9:16' } });
  expect(created.status()).toBe(201);
  filmId = (await created.json()).id;
  await page.goto('/films/' + filmId + '/storyboard');
  await page.getByRole('button', { name: 'Planning tools', exact: true }).click();
  await page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true }).click();
  await page.getByRole('button', { name: 'Save new revision', exact: true }).click();
  await page.getByRole('button', { name: 'Mark planned', exact: true }).click();
  await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await approveStoryViaDialog(page);
  await context.close();
});
test.beforeEach(async ({ page }) => {
  await page.context().addCookies(cookies);
  await page.goto('/films/' + filmId + '/storyboard#production');
  await expect(page.getByTestId('nle-preview')).toBeVisible();
});

test('NG-01: scene drawer is closed initially and selecting a shot restores trigger focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const trigger = page.getByRole('button', { name: 'Show scenes', exact: true });
  await expect(page.locator('.nle-drawer')).toBeHidden();
  await trigger.focus(); await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.nle-drawer button').nth(2).click();
  await expect(page.locator('.nle-drawer')).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.getByTestId('production-inspector')).toContainText('Shot 3 of 8');
});

test('NG-02: inspector sections retain active shot and expose existing review actions', async ({ page }) => {
  const inspector = page.getByTestId('production-inspector');
  await page.locator('.nle-timeline button').nth(2).click();
  const sections = inspector.getByRole('group', { name: 'Inspector sections', exact: true });
  await expect(sections).toBeVisible();
  await sections.getByRole('button', { name: 'Shot', exact: true }).click();
  await expect(inspector.getByTestId('shot-intent')).toBeVisible();
  await expect(inspector.getByRole('button', { name: 'Review KF', exact: true })).toBeHidden();
  await sections.getByRole('button', { name: 'Continuity', exact: true }).click();
  await expect(inspector.getByTestId('shot-continuity')).toBeVisible();
  await sections.getByRole('button', { name: 'Actions', exact: true }).click();
  await expect(inspector.getByRole('button', { name: 'Review KF', exact: true })).toBeVisible();
  await expect(inspector).toContainText('Shot 3 of 8');
});

test('NG-03: mobile inspector disclosure restores focus without losing timeline selection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const open = page.getByRole('button', { name: 'Show inspector', exact: true });
  await expect(page.getByTestId('production-inspector')).toBeHidden();
  await open.click();
  await expect(page.getByTestId('production-inspector')).toBeFocused();
  await page.getByRole('button', { name: 'Close inspector', exact: true }).click();
  await expect(open).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});


test('NG-04: secondary planning actions are grouped without hiding revision and approval', async ({ page }) => {
  await page.goto('/films/' + filmId + '/storyboard');
  const tools = page.getByRole('button', { name: 'Planning tools', exact: true });
  await expect(tools).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true })).toBeHidden();
  await tools.click();
  await expect(page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tools).toBeFocused();
  await expect(page.getByRole('button', { name: 'Save new revision', exact: true })).toBeVisible();
});
