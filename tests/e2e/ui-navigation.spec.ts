import { test, expect, type Cookie, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { openProduction as openProductionStage, production, story } from './helpers';

/** Existing matrix regression cases explicitly exercise the retained Overview view. */
async function openProduction(page: Page) {
  await openProductionStage(page);
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
}
import { approveStoryViaDialog } from './helpers/dialogs';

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

test('Costs is available before Story approval and requires an operator session', async ({ page }) => {
  const filmId = await createFilm(page, '9223372036854775807');
  const path = `/films/${filmId}/costs`;
  await page.goto(`/films/${filmId}/brief`);
  const costsLink = page.getByRole('link', { name: '6. Costs', exact: true });
  await expect(costsLink).toBeVisible();
  await costsLink.click();
  const costs = page.getByRole('region', { name: 'Film costs' });
  await expect(costs.getByRole('heading', { name: 'Costs', exact: true })).toBeVisible();
  await expect(costs.getByRole('region', { name: 'Cost overview' })).toContainText('$9223372036854.775807');
  await expect(costs).toContainText('No cost ledger events for this film');
  await expect(page.getByRole('link', { name: '6. Costs', exact: true })).toHaveAttribute('aria-current', 'step');

  await page.goto(`/films/${randomUUID()}/costs`);
  await expect(costs.getByRole('alert')).toContainText('Film not found');
  await expect(costs.getByRole('region', { name: 'Cost overview' })).toHaveCount(0);

  await page.context().clearCookies();
  for (const resource of ['/costs/summary', '/costs/ledger']) {
    const response = await page.request.get(`/api/films/${filmId}${resource}`);
    expect(response.status()).toBe(401);
  }
  await page.goto(path);
  await expect(page).toHaveURL(url => url.pathname === '/unlock' && url.searchParams.get('next') === path);
  await expect(costs.getByRole('region', { name: 'Cost overview' })).toHaveCount(0);
});

test('Costs keeps charged failed attempts, exact signed events and pending billing visible', async ({ page }) => {
  const filmId = await createFilm(page);
  const failed = randomUUID();
  const pending = randomUUID();
  let summaryReads = 0;
  let releaseSummary: () => void = () => {};
  const summaryGate = new Promise<void>(resolve => { releaseSummary = resolve; });
  await page.route(`**/api/films/${filmId}/costs/summary`, async route => {
    const version = ++summaryReads;
    if (version > 1) await summaryGate;
    const spent = version === 1 ? '700000' : '800000';
    const available = version === 1 ? '7300000' : '7200000';
    await route.fulfill({ json: {
      budgetLimitUsdMicros: '10000000', actualSpentUsdMicros: spent, reservedOpenUsdMicros: '2000000',
      pendingLiabilityUsdMicros: '1000000', availableUsdMicros: available, headroomUsdMicros: available,
      warning: false, warningThresholdBps: 8000, version,
    } });
  });
  const event = (attemptId: string, eventType: string, amountUsdMicros: string, billingStatus: string) => ({
    id: randomUUID(), attemptId, eventType, amountUsdMicros, billingStatus, evidence: {}, createdAt: '2026-10-24T00:00:00.000Z',
  });
  await page.route(`**/api/films/${filmId}/costs/ledger`, route => route.fulfill({ json: [
    event(failed, 'RESERVATION_CREATED', '1000000', 'PENDING'),
    event(pending, 'RESERVATION_CREATED', '2000000', 'PENDING'),
    event(failed, 'CHARGE_POSTED', '850001', 'FINAL'),
    event(failed, 'CHARGE_CORRECTED', '-150001', 'FINAL'),
  ] }));
  for (const [attemptId, billingStatus, state, realizedUsdMicros, pendingLiabilityUsdMicros] of [
    [failed, 'FINAL', 'FAILED', '700000', '0'],
    [pending, 'PENDING', 'SUBMISSION_UNCERTAIN', '0', '1000000'],
  ]) {
    await page.route(`**/api/attempts/${attemptId}/financials`, route => route.fulfill({ json: {
      filmId, attemptId, billingStatus, state, realizedUsdMicros, pendingLiabilityUsdMicros,
      reservationOpenUsdMicros: pendingLiabilityUsdMicros, rateCardSnapshotId: randomUUID(),
      outboxStatus: 'DELIVERED', enqueueOutcome: 'WORKER_CONFIRMED', version: 1,
    } }));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/films/${filmId}/costs`);
  const costs = page.getByRole('region', { name: 'Film costs' });
  await expect(costs.getByRole('heading', { name: 'Costs', exact: true })).toBeVisible();
  await expect(costs.getByRole('region', { name: 'Cost overview' })).toContainText('$0.700000');
  await expect(costs.getByRole('region', { name: 'Cost overview' })).toContainText('Pending liability is included in Reserved.');
  await expect(page.getByTestId('budget-bar')).toContainText('Spent $0.700000');
  await costs.getByRole('button', { name: `Attempt ${failed}`, exact: true }).click();
  const table = costs.getByRole('table', { name: 'Ledger events' });
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(table.getByRole('row').nth(3)).toContainText('-$0.150001');
  await expect(costs.getByRole('region', { name: 'Attempt financials' })).toContainText('FAILED');
  await expect(costs.getByRole('region', { name: 'Attempt financials' })).toContainText('$0.700000');
  await costs.getByRole('button', { name: `Attempt ${pending}`, exact: true }).click();
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(costs.getByRole('region', { name: 'Attempt financials' })).toContainText('PENDING');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await costs.getByRole('button', { name: 'Refresh costs', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Loading film costs');
  await expect(costs.getByRole('region', { name: 'Cost overview' })).toHaveCount(0);
  releaseSummary();
  await expect(costs.getByRole('region', { name: 'Cost overview' })).toContainText('$0.800000');
  await expect(page.getByTestId('budget-bar')).toContainText('Spent $0.800000');
});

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
  await approveStoryViaDialog(page);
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
  await approveStoryViaDialog(page);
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

async function approveFixtureStory(page: Page): Promise<string> {
  const filmId = await createFilm(page);
  await page.goto(`/films/${filmId}/storyboard`);
  await expect(story(page)).toBeVisible();
  await page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true }).click();
  await expect(page.getByText(/FIXTURE proposal —/)).toBeVisible();
  await page.getByRole('button', { name: 'Save new revision', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mark planned', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Mark planned', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('PLANNED');
  await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('IN_REVIEW');
  await approveStoryViaDialog(page);
  await expect(page.getByTestId('story-state')).toHaveText('APPROVED');
  return filmId;
}

test('UI-04 (1-2): Direct open #production and reload keep Production stage mounted without Story DOM', async ({ page }) => {
  const filmId = await approveFixtureStory(page);

  // 1. Direct open /films/:id/storyboard#production
  await page.goto('about:blank');
  await page.goto(`/films/${filmId}/storyboard#production`);
  await expect(production(page)).toBeVisible();
  await expect(production(page).getByTestId('nle-preview')).toBeVisible();
  await expect(story(page)).toHaveCount(0);

  // 2. Reload keeps Production stage active
  await page.reload();
  await expect(production(page)).toBeVisible();
  await expect(production(page).getByTestId('nle-preview')).toBeVisible();
  await expect(story(page)).toHaveCount(0);
});

test('UI-04 (3): #production while story is not APPROVED shows lock banner and no matrix', async ({ page }) => {
  const filmId = await createFilm(page);

  await page.goto('about:blank');
  await page.goto(`/films/${filmId}/storyboard#production`);
  await expect(production(page)).toBeVisible();
  await expect(production(page).getByTestId('production-lock-banner')).toContainText('Approve the story (Gate 1)');
  await expect(production(page).getByTestId('production-matrix')).toHaveCount(0);

  await production(page).getByRole('button', { name: 'Go to Story & Bible', exact: true }).click();
  await expect(story(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/films/${filmId}/storyboard#story$`));
});

test('Production groups saved shots and opens media cards in the matching Inspector on mobile', async ({ page }) => {
  const filmId = await approveFixtureStory(page);
  const saved = await (await page.request.get(`/api/films/${filmId}/storyboard`)).json();
  const shot4 = saved.active.content.scenes[0].shots[3];
  const thumbnailUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  await page.route(`**/api/films/${filmId}/shots/${shot4.id}/assets`, route => route.fulfill({
    json: [{
      id: randomUUID(), kind: 'IMAGE', shotRevisionId: saved.active.shotRevisions[shot4.id].id,
      mediaUrl: thumbnailUrl, latestReviewDecision: 'PENDING_REVIEW', isSelected: false,
    }],
  }));
  // The approved fixture has one scene. Split its saved presentation data into
  // two scenes while keeping the same shot IDs, revisions, and canonical order.
  await page.route(`**/api/films/${filmId}/storyboard`, async route => {
    const response = await route.fetch();
    const board = await response.json();
    const first = board.active.content.scenes[0];
    const scenes = [
      { ...first, title: 'Opening', shots: first.shots.slice(0, 3) },
      { ...first, id: randomUUID(), clientRef: 'closing', title: 'Closing', shots: first.shots.slice(3) },
    ];
    await route.fulfill({
      response,
      json: {
        ...board,
        active: { ...board.active, content: { ...board.active.content, scenes } },
        revision: { ...board.revision, content: { ...board.revision.content, scenes } },
      },
    });
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('about:blank');
  await page.goto(`/films/${filmId}/storyboard#production`);
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  const matrix = production(page).getByTestId('production-matrix');
  await expect(matrix.getByRole('button', { name: /Opening/ })).toBeVisible();
  await expect(production(page).getByRole('navigation', { name: 'Production scenes' })).toBeVisible();
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  const closing = matrix.getByRole('button', { name: /Closing/ });
  await expect(closing).toHaveAttribute('aria-expanded', 'true');
  await closing.click();
  const keyframe = matrix.getByRole('button', { name: /Keyframe for Shot 4/ });
  await expect(keyframe).toHaveCount(0);
  await closing.click();
  await expect(keyframe.locator('img')).toHaveAttribute('src', thumbnailUrl);
  await keyframe.focus();
  await page.keyboard.press('Enter');
  const inspector = production(page).getByTestId('production-inspector');
  await expect(inspector).toBeFocused();
  await expect(inspector).toContainText('Shot 4 of 8');
  await expect(inspector.getByTestId('inspector-keyframe-card')).toHaveAttribute('data-active-lens', 'true');
  await expect(inspector.getByRole('button', { name: 'Generate Video' })).not.toBeVisible();
  await matrix.getByRole('button', { name: /Video for Shot 4: Requires approved keyframe/ }).click();
  await expect(inspector.getByRole('button', { name: 'Generate Video' })).toBeDisabled();
  await expect(inspector.getByTestId('inspector-video-card')).toContainText('An approved keyframe is required');
  await expect(matrix.locator('video')).toHaveCount(0);
  await production(page).getByRole('button', { name: 'Ready (0)', exact: true }).click();
  await expect(matrix.getByRole('status')).toContainText('Shot 4 in the Inspector is outside this filter');
  await expect(inspector).toContainText('Shot 4 of 8');
});

test('UI-04 (4): Go to Production -> CTA appears after Approve story without auto-switching, and navigates to #production', async ({ page }) => {
  const filmId = await createFilm(page);
  await page.goto(`/films/${filmId}/storyboard`);
  await page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true }).click();
  await expect(page.getByText(/FIXTURE proposal —/)).toBeVisible();
  await page.getByRole('button', { name: 'Save new revision', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mark planned', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Mark planned', exact: true }).click();
  await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await approveStoryViaDialog(page);

  // Remains on Story stage after approval
  await expect(story(page)).toBeVisible();
  await expect(production(page)).toHaveCount(0);

  const cta = story(page).getByRole('button', { name: 'Go to Production →', exact: true });
  await expect(cta).toBeVisible();
  await cta.click();

  await expect(page).toHaveURL(new RegExp(`/films/${filmId}/storyboard#production$`));
  await expect(production(page)).toBeVisible();
  await expect(story(page)).toHaveCount(0);
});

test('UI-04 (5-6): Dirty draft and selected shot survive Story -> Production -> Story switches', async ({ page }) => {
  await approveFixtureStory(page);

  // Select Shot 3 and dirty Story draft
  await story(page).getByRole('button', { name: /Shot 3/i }).click();
  const approvedPrompt = await story(page).getByLabel('Shot prompt', { exact: true }).inputValue();
  const duration = story(page).getByLabel('Duration seconds', { exact: true });
  const approvedDuration = Number(await duration.inputValue());
  await story(page).getByLabel('Shot prompt', { exact: true }).fill('Unsaved draft surviving stage switch');
  await duration.fill(String(approvedDuration + 1));
  await expect(story(page).getByRole('status').filter({ hasText: 'Unsaved changes' })).toBeVisible();

  // Switch to Production -> Shot 3 stays selected
  await openProduction(page);
  const inspector = production(page).getByTestId('production-inspector');
  await expect(inspector).toContainText('Shot 3 of 8');
  await expect(inspector).toContainText(approvedPrompt);
  await expect(inspector).not.toContainText('Unsaved draft surviving stage switch');
  await inspector.getByRole('button', { name: 'Video', exact: true }).click();
  await expect(inspector).toContainText(`Estimated shot cost (${approvedDuration}s)`);

  // Select Shot 5 in Production -> switch back to Story -> both Shot 5 selection and dirty draft survive
  await production(page).getByRole('button', { name: 'Shot 5', exact: true }).click();
  await expect(production(page).getByTestId('production-inspector')).toContainText('Shot 5 of 8');

  await page.getByTestId('pipeline-stepper').getByRole('button', { name: /Story & Bible/ }).click();
  await expect(story(page)).toBeVisible();
  await expect(story(page).getByRole('button', { name: /Shot 5/i })).toHaveAttribute('aria-pressed', 'true');
  await expect(story(page).getByRole('status').filter({ hasText: 'Unsaved changes' })).toBeVisible();

  await story(page).getByRole('button', { name: /Shot 3/i }).click();
  await expect(story(page).getByLabel('Shot prompt', { exact: true })).toHaveValue('Unsaved draft surviving stage switch');
});

/** Holds an IMAGE attempt at the polling boundary so tests can control when it succeeds. */
async function holdKeyframeCompletion(page: Page, filmId: string) {
  const attemptId = randomUUID();
  let finish!: () => void;
  const completed = new Promise<void>(resolve => { finish = resolve; });
  await page.route(`**/api/films/${filmId}/attempts`, route => route.fulfill({
    json: { attemptId, jobState: 'QUEUED', reservedMicros: '0', budgetVersion: 1 },
    status: 201,
  }));
  const polling = page.waitForRequest(`**/api/attempts/${attemptId}/financials`);
  await page.route(`**/api/attempts/${attemptId}/financials`, async route => {
    await completed;
    await route.fulfill({ json: { state: 'SUCCEEDED' } });
  });
  const generate = production(page).getByRole('button', { name: 'Generate Keyframe', exact: true });
  await generate.click();
  await polling;
  return finish;
}

test('UI-04: An older attempt cannot replace the successor shot media or open its review', async ({ page }) => {
  const filmId = await approveFixtureStory(page);
  await openProduction(page);
  await expect(production(page).getByTestId('image-preview-panel')).toBeVisible();
  const firstRow = production(page).locator('[data-testid^="matrix-row-"]').first();
  const rowId = (await firstRow.getAttribute('data-testid'))!;
  const shotId = rowId.replace('matrix-row-', '');
  const finish = await holdKeyframeCompletion(page, filmId);

  await page.getByTestId('pipeline-stepper').getByRole('button', { name: /Story & Bible/ }).click();
  await story(page).getByLabel('Shot prompt', { exact: true }).fill('Successor shot prompt');
  await story(page).getByRole('button', { name: 'Save new revision', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('DRAFT');
  const board = await (await page.request.get(`/api/films/${filmId}/storyboard`)).json();
  const successorShotRevisionId = board.revision.shotRevisions[shotId].id;
  await page.route(`**/api/films/${filmId}/shots/${shotId}/assets`, route => route.fulfill({ json: [{
    kind: 'IMAGE', shotRevisionId: successorShotRevisionId, latestReviewDecision: 'APPROVED', isSelected: true,
  }] }));
  await story(page).getByRole('button', { name: 'Mark planned', exact: true }).click();
  await story(page).getByRole('button', { name: 'Submit for review', exact: true }).click();
  await expect(story(page).getByTestId('story-state')).toHaveText('IN_REVIEW');
  const storyboardUrl = `**/api/films/${filmId}/storyboard`;
  let releaseApprovalRefresh!: () => void;
  const approvalRefresh = new Promise<void>(resolve => { releaseApprovalRefresh = resolve; });
  // Reproduce a slow approval refresh after the confirmation dialog has closed.
  await page.route(storyboardUrl, async route => {
    await approvalRefresh;
    await route.continue();
  }, { times: 1 });
  try {
    const approvalReloadStarted = page.waitForRequest(storyboardUrl);
    await Promise.all([approveStoryViaDialog(page), approvalReloadStarted]);
    await expect(story(page).getByTestId('story-state')).toHaveText('IN_REVIEW');
    await expect(page.getByTestId('pipeline-stepper').getByRole('button', { name: /Production/ }))
      .toHaveAttribute('title', /Approve the story/);
  } finally {
    releaseApprovalRefresh();
  }
  await expect(story(page).getByTestId('story-state')).toHaveText('APPROVED');
  await openProduction(page);
  const successorRow = production(page).getByTestId(rowId);
  await expect(successorRow).toContainText('APPROVED');

  finish();
  await expect(production(page).getByRole('button', { name: 'Generate Keyframe', exact: true })).toBeEnabled();
  await expect(page.getByText('Keyframe Review & Approval', { exact: true })).toHaveCount(0);
  await expect(successorRow).toContainText('APPROVED');
});

test('UI-04: A completed attempt releases Generate while its media refresh is pending', async ({ page }) => {
  const filmId = await approveFixtureStory(page);
  await openProduction(page);
  await expect(production(page).getByTestId('image-preview-panel')).toBeVisible();
  const finish = await holdKeyframeCompletion(page, filmId);
  const attemptsUrl = `**/api/films/${filmId}/shots/*/attempts`;
  await page.route(attemptsUrl, () => { /* Keep terminal media refresh pending. */ });
  const refreshing = page.waitForRequest(attemptsUrl);

  finish();
  await refreshing;
  const review = page.getByRole('dialog', { name: 'Keyframe Review & Approval' });
  await expect(review).toBeVisible();
  await review.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(production(page).getByRole('button', { name: 'Generate Keyframe', exact: true })).toBeEnabled();
});

test('UI-04 (7): Go to Keyframe on Shot N opens Shot N inspector in keyframe lens even when Shot M is selected', async ({ page }) => {
  await approveFixtureStory(page);
  await openProduction(page);

  // Select Shot 2 and switch inspector lens to Video
  await production(page).getByRole('button', { name: 'Shot 2', exact: true }).click();
  await production(page).getByRole('button', { name: 'Video', exact: true }).click();
  await expect(production(page).getByTestId('production-inspector')).toContainText('Shot 2 of 8');
  await expect(production(page).getByTestId('inspector-video-card')).toHaveAttribute('data-active-lens', 'true');

  // Click Go to Keyframe inside Shot 4's row
  const row4 = production(page).locator('[data-testid^="matrix-row-"]').nth(3);
  await row4.getByRole('button', { name: 'Go to Keyframe', exact: true }).click();

  await expect(production(page).getByTestId('production-inspector')).toContainText('Shot 4 of 8');
  await expect(production(page).getByTestId('inspector-keyframe-card')).toHaveAttribute('data-active-lens', 'true');
});

test('UI-04 (8): Refresh race updates acted-on Shot A cell without changing newly selected Shot B', async ({ page }) => {
  const filmId = await approveFixtureStory(page);
  await openProduction(page);
  await expect(production(page).getByTestId('image-preview-panel')).toBeVisible();

  const row1 = production(page).locator('[data-testid^="matrix-row-"]').nth(0);
  const row2 = production(page).locator('[data-testid^="matrix-row-"]').nth(1);
  const row1TestId = await row1.getAttribute('data-testid');
  const row2TestId = await row2.getAttribute('data-testid');
  const shot1Id = row1TestId!.replace('matrix-row-', '');
  const shot2Id = row2TestId!.replace('matrix-row-', '');

  const fakeAttemptId = randomUUID();
  let releasePoll: (() => void) | null = null;
  let shot1GeneratedDone = false;
  let shot2RefreshesAfterStart = 0;
  let generateStarted = false;

  await page.route(`**/api/films/${filmId}/attempts`, async route => {
    generateStarted = true;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        attemptId: fakeAttemptId,
        jobState: 'QUEUED',
        reservedMicros: '67000',
        budgetVersion: 1,
      }),
    });
  });

  await page.route(`**/api/attempts/${fakeAttemptId}/financials`, async route => {
    await new Promise<void>(resolve => {
      releasePoll = resolve;
    });
    shot1GeneratedDone = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ state: 'SUCCEEDED' }),
    });
  });

  await page.route(`**/api/films/${filmId}/shots/${shot1Id}/assets`, async route => {
    if (!shot1GeneratedDone) {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: randomUUID(),
          filmId,
          attemptId: fakeAttemptId,
          shotRevisionId: null,
          kind: 'IMAGE',
          mediaUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          sha256Hash: 'a'.repeat(64),
          mimeType: 'image/png',
          byteSize: '68',
          metadata: {},
          createdAt: new Date().toISOString(),
          latestReviewDecision: 'APPROVED',
          isSelected: true,
        },
      ]),
    });
  });

  await page.route(`**/api/films/${filmId}/shots/${shot1Id}/attempts`, async route => {
    if (!shot1GeneratedDone) {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: fakeAttemptId,
          filmId,
          storyRevisionId: null,
          shotRevisionId: null,
          kind: 'IMAGE',
          state: 'SUCCEEDED',
          executionMode: 'REPLAY',
          provider: 'GEMINI',
          createdAt: new Date().toISOString(),
        },
      ]),
    });
  });

  await page.route(`**/api/films/${filmId}/shots/${shot2Id}/*`, async route => {
    if (generateStarted) shot2RefreshesAfterStart += 1;
    await route.continue();
  });

  // Start generate on Shot 1, then immediately select Shot 2 before completion
  await production(page).getByRole('button', { name: 'Generate Keyframe', exact: true }).click();
  await expect.poll(() => releasePoll).not.toBeNull();

  await production(page).getByRole('button', { name: 'Shot 2', exact: true }).click();
  await expect(production(page).getByTestId('production-inspector')).toContainText('Shot 2 of 8');

  // Complete Shot 1's attempt while Shot 2 stays selected
  releasePoll!();

  await expect(row1).toContainText('APPROVED');
  await expect(row1).toContainText('SUCCEEDED');
  await expect(row2).toContainText('Requires approved keyframe');
  await expect(row2).not.toContainText('APPROVED');
  await expect(production(page).getByTestId('production-inspector')).toContainText('Shot 2 of 8');
  expect(shot2RefreshesAfterStart).toBe(0);
});

test('UI-04 (9): Matrix renders LOCAL_PAN_ZOOM as $0.000000 and unavailable provider estimate as em-dash', async ({ page }) => {
  const filmId = await approveFixtureStory(page);

  const boardRes = await page.request.get(`/api/films/${filmId}/storyboard`);
  expect(boardRes.status()).toBe(200);
  const board = (await boardRes.json()) as {
    revision: {
      content: { scenes: Array<{ shots: Array<{ id: string }> }> };
      shotRevisions: Record<string, { id: string }>;
    };
  };
  const flatShots = board.revision.content.scenes.flatMap(s => s.shots);
  const shot1Id = flatShots[0].id;
  const shot2Id = flatShots[1].id;
  const shot1RevId = board.revision.shotRevisions[shot1Id].id;
  const shot2RevId = board.revision.shotRevisions[shot2Id].id;

  // Omit FAL_KLING rate card so FAL_KLING has no estimate while LOCAL_PAN_ZOOM ($0.000000) & RUNWAY exist
  await page.route('**/api/rate-cards', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: '00000000-0000-4000-a000-000000000001',
          provider: 'GEMINI',
          model: 'gemini-3.1-flash-image',
          operation: 'IMAGE',
          rateType: 'FIXED_PER_REQUEST',
          unitPriceUsdMicros: '67000',
          sourceRef: 'MODELED_ONLY',
        },
        {
          id: '00000000-0000-4000-a000-000000000002',
          provider: 'RUNWAY',
          model: 'gen4_turbo',
          operation: 'VIDEO',
          rateType: 'PER_SECOND',
          unitPriceUsdMicros: '50000',
          sourceRef: 'MODELED_ONLY',
        },
        {
          id: '00000000-0000-4000-a000-000000000004',
          provider: 'LOCAL_PAN_ZOOM',
          model: 'ffmpeg-pan-zoom',
          operation: 'VIDEO',
          rateType: 'FIXED_PER_REQUEST',
          unitPriceUsdMicros: '0',
          sourceRef: 'MODELED_ONLY',
        },
      ]),
    });
  });

  // Shot 1 has an approved keyframe and selected LOCAL_PAN_ZOOM clip.
  const selectedVideoUrl = `/api/assets/${randomUUID()}/media`;
  await page.route(`**/api/films/${filmId}/shots/${shot1Id}/assets`, async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: randomUUID(),
          shotRevisionId: shot1RevId,
          kind: 'IMAGE',
          mediaUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          latestReviewDecision: 'APPROVED',
          isSelected: true,
        },
        {
          id: randomUUID(),
          shotRevisionId: shot1RevId,
          kind: 'VIDEO',
          mediaUrl: selectedVideoUrl,
          latestReviewDecision: 'APPROVED',
          isSelected: true,
        },
      ]),
    });
  });
  await page.route(`**/api/films/${filmId}/shots/${shot1Id}/attempts`, async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: randomUUID(),
          shotRevisionId: shot1RevId,
          kind: 'VIDEO',
          state: 'SUCCEEDED',
          provider: 'LOCAL_PAN_ZOOM',
          createdAt: new Date().toISOString(),
        },
      ]),
    });
  });

  // Shot 2 has approved keyframe + FAL_KLING latest video attempt (missing rate card -> '—')
  await page.route(`**/api/films/${filmId}/shots/${shot2Id}/assets`, async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: randomUUID(),
          shotRevisionId: shot2RevId,
          kind: 'IMAGE',
          mediaUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          latestReviewDecision: 'APPROVED',
          isSelected: true,
        },
      ]),
    });
  });
  await page.route(`**/api/films/${filmId}/shots/${shot2Id}/attempts`, async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: randomUUID(),
          shotRevisionId: shot2RevId,
          kind: 'VIDEO',
          state: 'FAILED',
          provider: 'FAL_KLING',
          createdAt: new Date().toISOString(),
        },
      ]),
    });
  });

  await page.goto('about:blank');
  await page.goto(`/films/${filmId}/storyboard#production`);
  await expect(production(page)).toBeVisible();

  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  const row1 = production(page).getByTestId(`matrix-row-${shot1Id}`);
  const row2 = production(page).getByTestId(`matrix-row-${shot2Id}`);
  await expect(row1).toContainText('LOCAL_PAN_ZOOM');
  await expect(row1).toContainText('$0.000000');
  await expect(row2).toContainText('FAL_KLING');
  await expect(row2).toContainText('—');
  await expect(row2).not.toContainText('$0.000000');

  await row1.getByRole('button', { name: /Video for Shot 1/ }).click();
  const videoCard = production(page).getByTestId('inspector-video-card');
  await expect(videoCard.locator('video')).toHaveAttribute('src', selectedVideoUrl);
  await expect(videoCard).toContainText('Selected for export');
  await expect(production(page).getByTestId('production-matrix').locator('video')).toHaveCount(0);
  const comparison = production(page).getByTestId('provider-cost-comparison');
  await comparison.locator('summary').click();
  await expect(comparison).toContainText('LOCAL_PAN_ZOOM');
  await expect(comparison).toContainText('Cheapest');
  await expect(comparison).toContainText('$0.000000');
  await expect(comparison).toContainText('—');
});
