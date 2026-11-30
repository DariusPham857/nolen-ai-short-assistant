import { test, expect, type Cookie, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const token = 'test-only-operator-token-32-bytes-minimum';
let cookies: Cookie[] = [];

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90000);
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto('/unlock');
    await page.getByLabel('Operator token').fill(token);
    const [login] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/api/operator/session')),
      page.getByRole('button', { name: 'Unlock workspace', exact: true }).click(),
    ]);
    if (login.status() === 429) {
      await page.waitForTimeout(Math.min(61, Number(login.headers()['retry-after'] ?? 60) + 1) * 1000);
      await page.getByRole('button', { name: 'Unlock workspace', exact: true }).click();
    }
    await expect(page).toHaveURL(/\/films\/new$/);
    cookies = await context.cookies();
  } finally {
    await context.close();
  }
});

async function createFilm(page: Page, budgetMicros = '10000000'): Promise<string> {
  await page.context().addCookies(cookies);
  const res = await page.request.post('/api/films', {
    headers: { Origin: 'http://127.0.0.1:3000', 'Idempotency-Key': randomUUID() },
    data: {
      title: 'UI Navigation Film',
      brief: 'The Last Light',
      budgetLimitUsdMicros: budgetMicros,
      durationTargetSeconds: 45,
      aspectRatio: '9:16',
    },
  });
  expect(res.status()).toBe(201);
  const film = (await res.json()) as { id: string };
  return film.id;
}

test('UI-01: Stepper uses real Gate 1 state from Brief/Budget and jumps directly to #production', async ({ page }) => {
  const filmId = await createFilm(page);

  // 1. On unapproved film Brief, clicking Production shows real Gate 1 lock reason
  await page.goto(`/films/${filmId}/brief`);
  await expect(page.getByTestId('pipeline-stepper')).toBeVisible();
  await page.getByRole('button', { name: '4. Production' }).click();
  await expect(page.getByTestId('stage-lock-reason')).toContainText('Approve the story (Gate 1)');

  // 2. Approve the story on Storyboard
  await page.goto(`/films/${filmId}/storyboard`);
  await expect(page.getByRole('heading', { name: 'Story Planning', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true }).click();
  await expect(page.getByText(/FIXTURE proposal —/)).toBeVisible();
  await page.getByRole('button', { name: 'Save new revision', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mark planned', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Mark planned', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('PLANNED');
  await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('IN_REVIEW');
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Approve story', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('APPROVED');

  // 3. Clicking 4. Production on Storyboard highlights Production and scrolls to #production
  await page.getByRole('button', { name: '4. Production' }).click();
  await expect(page).toHaveURL(new RegExp(`/films/${filmId}/storyboard#production$`));
  await expect(page.getByTestId('stage-lock-reason')).toHaveCount(0);
  await expect(page.locator('#production')).toBeVisible();

  // 4. Returning to Brief and Budget shows 4. Production unlocked (link) and navigates to #production
  await page.goto(`/films/${filmId}/brief`);
  const prodFromBrief = page.getByTestId('pipeline-stepper').getByRole('link', { name: '4. Production' });
  await expect(prodFromBrief).toBeVisible();
  await prodFromBrief.click();
  await expect(page).toHaveURL(new RegExp(`/films/${filmId}/storyboard#production$`));
  await expect(page.locator('#production')).toBeVisible();

  await page.goto(`/films/${filmId}/budget`);
  const prodFromBudget = page.getByTestId('pipeline-stepper').getByRole('link', { name: '4. Production' });
  await expect(prodFromBudget).toBeVisible();
  await prodFromBudget.click();
  await expect(page).toHaveURL(new RegExp(`/films/${filmId}/storyboard#production$`));
  await expect(page.locator('#production')).toBeVisible();
});

test('UI-01: Approved Production unlocks immediately on storyboard response even while shot asset fetches remain pending', async ({ page }) => {
  const filmId = await createFilm(page);

  // Approve story first
  await page.goto(`/films/${filmId}/storyboard`);
  await page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true }).click();
  await expect(page.getByText(/FIXTURE proposal —/)).toBeVisible();
  await page.getByRole('button', { name: 'Save new revision', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mark planned', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Mark planned', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('PLANNED');
  await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('IN_REVIEW');
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Approve story', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('APPROVED');

  // Hold storyboard briefly and hold shot asset fetches indefinitely
  let releaseStoryboard: (() => void) | null = null;
  let storyboardIntercepted = false;
  await page.route(`**/api/films/${filmId}/storyboard`, async route => {
    if (!storyboardIntercepted && route.request().method() === 'GET') {
      storyboardIntercepted = true;
      await new Promise<void>(resolve => {
        releaseStoryboard = resolve;
      });
    }
    await route.continue();
  });
  await page.route(`**/api/films/${filmId}/shots/*/assets`, async () => {
    // Intentionally keep asset requests pending to verify Gate 1 does not wait for them
  });

  await page.goto(`/films/${filmId}/brief`);
  await expect(page.getByTestId('pipeline-stepper')).toBeVisible();

  // Clicking Production while storyboard is still loading shows checking status, never "Approve the story"
  await page.getByRole('button', { name: '4. Production' }).click();
  await expect(page.getByTestId('stage-lock-reason')).toContainText('Checking story approval status');
  await expect(page.getByTestId('stage-lock-reason')).not.toContainText('Approve the story');

  // Release storyboard while shot asset requests are still hanging
  expect(releaseStoryboard).not.toBeNull();
  releaseStoryboard!();

  // Stale banner must clear automatically and 4. Production link must unlock immediately
  await expect(page.getByTestId('stage-lock-reason')).toHaveCount(0);
  const prodLink = page.getByTestId('pipeline-stepper').getByRole('link', { name: '4. Production' });
  await expect(prodLink).toBeVisible();

  await page.unroute(`**/api/films/${filmId}/shots/*/assets`);
  await page.unroute(`**/api/films/${filmId}/storyboard`);
  await prodLink.click();
  await expect(page).toHaveURL(new RegExp(`/films/${filmId}/storyboard#production$`));
  await expect(page.locator('#production')).toBeVisible();
});

test('UI-01: Production banner updates from Checking... to Gate 1 reason and Go to Story & Bible when storyboard resolves DRAFT', async ({ page }) => {
  const filmId = await createFilm(page);

  // Create a saved DRAFT story revision (not yet approved)
  await page.goto(`/films/${filmId}/storyboard`);
  await page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true }).click();
  await expect(page.getByText(/FIXTURE proposal —/)).toBeVisible();
  await page.getByRole('button', { name: 'Save new revision', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('DRAFT');

  // Hold storyboard GET on /brief
  let releaseStoryboard: (() => void) | null = null;
  let storyboardIntercepted = false;
  await page.route(`**/api/films/${filmId}/storyboard`, async route => {
    if (!storyboardIntercepted && route.request().method() === 'GET') {
      storyboardIntercepted = true;
      await new Promise<void>(resolve => {
        releaseStoryboard = resolve;
      });
    }
    await route.continue();
  });

  await page.goto(`/films/${filmId}/brief`);
  await expect(page.getByTestId('pipeline-stepper')).toBeVisible();

  // Click Production while storyboard request is still pending -> shows Checking... without Story link
  await page.getByRole('button', { name: '4. Production' }).click();
  const banner = page.getByTestId('stage-lock-reason');
  await expect(banner).toContainText('Checking story approval status');
  await expect(banner.getByRole('link', { name: 'Go to Story & Bible' })).toHaveCount(0);

  // Release storyboard returning DRAFT -> banner must automatically update to real Gate 1 reason + Story link
  expect(releaseStoryboard).not.toBeNull();
  releaseStoryboard!();

  await expect(banner).toContainText('Approve the story (Gate 1)');
  const storyLink = banner.getByRole('link', { name: 'Go to Story & Bible' });
  await expect(storyLink).toBeVisible();

  await page.unroute(`**/api/films/${filmId}/storyboard`);
  await storyLink.click();
  await expect(page).toHaveURL(new RegExp(`/films/${filmId}/storyboard$`));
});

test('UI-01: Budget page uses single GET source and delayed GET cannot overwrite newer PATCH limit', async ({ page }) => {
  const filmId = await createFilm(page, '10000000');

  let getCount = 0;
  let releaseDelayedGet: (() => void) | null = null;
  let patchCount = 0;

  await page.route(`**/api/films/${filmId}/budget`, async route => {
    const req = route.request();
    if (req.method() === 'GET') {
      getCount += 1;
      if (getCount === 1) {
        // Initial load passes through normally
        await route.continue();
        return;
      }
      // Subsequent GET (triggered by 409 refresh) is held until after PATCH succeeds, returning stale version 0
      await new Promise<void>(resolve => {
        releaseDelayedGet = resolve;
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          budgetLimitUsdMicros: '10000000',
          actualSpentUsdMicros: '0',
          reservedOpenUsdMicros: '0',
          pendingLiabilityUsdMicros: '0',
          availableUsdMicros: '10000000',
          headroomUsdMicros: '10000000',
          version: 0,
          warningThresholdBps: 8000,
          warning: false,
        }),
      });
      return;
    }

    if (req.method() === 'PATCH') {
      patchCount += 1;
      if (patchCount === 1) {
        // Force a 409 conflict so BudgetWorkspace triggers refresh() (GET #2)
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'VERSION_CONFLICT', message: 'Budget version changed', requestId: 'e2e-req-1' } }),
        });
        return;
      }
      await route.continue();
      return;
    }

    await route.continue();
  });

  await page.goto(`/films/${filmId}/budget`);
  await expect(page.getByText('$10.000000').first()).toBeVisible();
  expect(getCount).toBe(1);

  // Trigger 409 so stale GET #2 starts and stays in-flight
  await page.getByLabel('New limit (USD)').fill('25.000000');
  await page.getByLabel('Audit reason').fill('Increase budget for test');
  await page.getByRole('button', { name: 'Update limit' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Budget version changed' })).toBeVisible();
  expect(getCount).toBe(2);

  // Now submit successful PATCH (version 0 -> 1, $25.000000) while GET #2 is still in-flight
  await page.getByRole('button', { name: 'Update limit' }).click();
  await expect(page.getByTestId('budget-bar')).toContainText('Limit $25.000000');
  await expect(page.getByText('$25.000000').first()).toBeVisible();

  // Release stale GET #2 after PATCH succeeded; neither card nor pinned bar may revert to $10.000000
  expect(releaseDelayedGet).not.toBeNull();
  releaseDelayedGet!();
  await page.waitForTimeout(200);

  await expect(page.getByTestId('budget-bar')).toContainText('Limit $25.000000');
  await expect(page.getByTestId('budget-bar')).not.toContainText('Limit $10.000000');
  await expect(page.locator('section', { hasText: 'Limit' }).first()).toContainText('$25.000000');
});
