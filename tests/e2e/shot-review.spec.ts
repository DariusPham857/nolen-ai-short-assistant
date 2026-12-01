import { test, expect, type Page, type Cookie } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { openProduction, production } from './helpers';
import { approveStoryViaDialog, confirmReasonDialog } from './helpers/dialogs';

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

/** Open a fresh film storyboard with an approved revision */
async function openStoryboard(page: Page): Promise<string> {
  await page.context().addCookies(cookies);
  const response = await page.request.post('/api/films', {
    headers: { Origin: 'http://127.0.0.1:3000', 'Idempotency-Key': randomUUID() },
    data: {
      title: 'Shot Review E2E Film',
      brief: 'Test shot video generation, attempt history, and review workstation',
      budgetLimitUsdMicros: '9007199254740993',
      durationTargetSeconds: 45,
      aspectRatio: '9:16',
    },
  });
  expect(response.status()).toBe(201);
  const film = (await response.json()) as { id: string };

  await page.goto(`/films/${film.id}/storyboard`);
  await expect(page.getByRole('heading', { name: 'Story Planning', exact: true })).toBeVisible();

  // Load fixture proposal and save
  await page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true }).click();
  await expect(page.getByText(/FIXTURE proposal —/)).toBeVisible();
  await page.getByRole('button', { name: 'Save new revision', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Validate story', exact: true })).toBeEnabled();

  // Approve the story revision
  await page.getByRole('button', { name: 'Mark planned', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('PLANNED');
  await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await expect(page.getByTestId('story-state')).toHaveText('IN_REVIEW');
  await approveStoryViaDialog(page);
  await expect(page.getByTestId('story-state')).toHaveText('APPROVED');
  await openProduction(page);

  return film.id;
}

test('EP-05: Keyframe gating blocks video generation before keyframe approval', async ({ page }) => {
  await openStoryboard(page);

  // Inspector displays Media Generation & Review card
  await expect(page.getByRole('region', { name: 'Media Generation & Review' })).toBeVisible();

  // Video generation is blocked because no keyframe is approved yet
  const generateVideoBtn = page.getByRole('button', { name: 'Generate Video', exact: true });
  await expect(generateVideoBtn).toBeDisabled();
  await expect(
    page.getByText('An approved keyframe is required before video generation', { exact: false })
  ).toBeVisible();
});

test('EP-05: Exact provider selection dispatches matching rate card without silent fallback', async ({ page }) => {
  await openStoryboard(page);

  // Read available rate cards and verify all 4 baseline providers are provisioned
  const rcRes = await page.request.get('/api/rate-cards');
  expect(rcRes.status()).toBe(200);
  const rateCards = (await rcRes.json()) as { id: string; provider: string; operation: string }[];
  const geminiCard = rateCards.find(rc => rc.provider === 'GEMINI' && rc.operation === 'IMAGE');
  expect(geminiCard).toBeDefined();
  expect(rateCards.find(rc => rc.provider === 'RUNWAY' && rc.operation === 'VIDEO')).toBeDefined();
  expect(rateCards.find(rc => rc.provider === 'FAL_KLING' && rc.operation === 'VIDEO')).toBeDefined();
  expect(rateCards.find(rc => rc.provider === 'LOCAL_PAN_ZOOM' && rc.operation === 'VIDEO')).toBeDefined();

  let interceptedBody: Record<string, unknown> | null = null;
  await page.route('**/api/films/*/attempts', async route => {
    interceptedBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        attemptId: randomUUID(),
        jobState: 'QUEUED',
        reservedMicros: '0',
        budgetVersion: 1,
      }),
    });
  });

  // Wait for authoritative server preview before dispatching
  await expect(page.getByTestId('image-preview-panel')).toBeVisible();

  // Generate keyframe
  const generateKeyframeBtn = page.getByRole('button', { name: 'Generate Keyframe', exact: true });
  await generateKeyframeBtn.click();

  expect(interceptedBody).not.toBeNull();
  expect(interceptedBody?.kind).toBe('IMAGE');
  expect(interceptedBody?.rateCardSnapshotId).toBe(geminiCard!.id);
  expect(typeof interceptedBody?.expectedPreviewHash).toBe('string');
  expect(String(interceptedBody?.expectedPreviewHash)).toMatch(/^[a-f0-9]{64}$/);
});

test('EP-05: Lost attempt response preserves retry identity across retries', async ({ page }) => {
  await openStoryboard(page);
  await expect(page.getByTestId('image-preview-panel')).toBeVisible();

  // Intercept attempts endpoint and abort to simulate lost connection
  let originalKey = '';
  let originalBody: Record<string, unknown> | null = null;
  await page.route('**/api/films/*/attempts', async route => {
    originalKey = route.request().headers()['idempotency-key'] ?? '';
    originalBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.abort('failed');
  });

  // Attempt to generate keyframe
  const generateKeyframeBtn = page.getByRole('button', { name: 'Generate Keyframe', exact: true });
  await generateKeyframeBtn.click();

  // Recovery banner must appear with the preserved idempotency key
  const recoveryBanner = page.getByTestId('pending-attempt-banner');
  await expect(recoveryBanner).toBeVisible();
  await expect(recoveryBanner).toContainText('RETRY KEY PRESERVED');
  await expect(recoveryBanner).toContainText(originalKey);

  // Unroute the network abort and mock successful response
  await page.unroute('**/api/films/*/attempts');
  let retriedKey = '';
  let retriedBody: Record<string, unknown> | null = null;

  await page.route('**/api/films/*/attempts', async route => {
    retriedKey = route.request().headers()['idempotency-key'] ?? '';
    retriedBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        attemptId: randomUUID(),
        jobState: 'QUEUED',
        reservedMicros: '0',
        budgetVersion: 1,
      }),
    });
  });

  const retryBtn = page.getByRole('button', { name: 'Retry same attempt', exact: true });
  await retryBtn.click();

  // Assert both key and full payload match verbatim
  expect(retriedKey).toBe(originalKey);
  expect(retriedBody).not.toBeNull();
  expect(retriedBody?.storyRevisionId).toBe(originalBody?.storyRevisionId);
  expect(retriedBody?.shotRevisionId).toBe(originalBody?.shotRevisionId);
  expect(retriedBody?.kind).toBe(originalBody?.kind);
  expect(retriedBody?.rateCardSnapshotId).toBe(originalBody?.rateCardSnapshotId);
  expect(retriedBody?.pricingUnits).toBe(originalBody?.pricingUnits);
  expect(retriedBody?.executionMode).toBe(originalBody?.executionMode);
  expect(retriedBody?.expectedPreviewHash).toBe(originalBody?.expectedPreviewHash);
});

test('EP-05: Video review modal opens and displays review controls', async ({ page }) => {
  await openStoryboard(page);

  // Click Review Video
  const reviewVideoBtn = page.getByRole('button', { name: 'Review Video', exact: true });
  await reviewVideoBtn.click();

  // Video review modal should open matching component aria-labelledby
  const modal = page.getByRole('dialog', { name: 'Shot Video Review & Asset Selection' });
  await expect(modal).toBeVisible();
  await expect(page.getByText('No video assets generated for this shot yet.')).toBeVisible();

  // Close modal using accessible name
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(modal).not.toBeVisible();
});

test('EP-05: Pending attempt on Shot 1 locks fresh generation on Shot 2 and preserves record A', async ({ page }) => {
  const filmId = await openStoryboard(page);
  await expect(page.getByTestId('image-preview-panel')).toBeVisible();

  // 1. Intercept attempts endpoint and abort to simulate lost connection on Shot 1
  let shot1Key = '';
  let postCount = 0;
  await page.route('**/api/films/*/attempts', async route => {
    postCount++;
    shot1Key = route.request().headers()['idempotency-key'] ?? '';
    await route.abort('failed');
  });

  // 2. Trigger Keyframe generation on Shot 1 -> network failure
  const generateKeyframeBtn = page.getByRole('button', { name: 'Generate Keyframe', exact: true });
  await generateKeyframeBtn.click();
  expect(postCount).toBe(1);

  // Verify recovery banner on Shot 1 with shot1Key
  const bannerShot1 = page.getByTestId('pending-attempt-banner');
  await expect(bannerShot1).toBeVisible();
  await expect(bannerShot1).toContainText(shot1Key);

  // Read stored record from sessionStorage
  const attemptSlot = `nolen-attempt-${filmId}`;
  const recordBefore = await page.evaluate(slot => sessionStorage.getItem(slot), attemptSlot);
  expect(recordBefore).not.toBeNull();
  const parsedBefore = JSON.parse(recordBefore!);
  expect(parsedBefore.key).toBe(shot1Key);

  // 3. Switch to Shot 2 in the Production matrix
  const shot2Btn = production(page).getByRole('button', { name: /Shot 2/i });
  await shot2Btn.click();

  // 4. Assert cross-shot pending banner is visible on Shot 2
  const crossBanner = production(page).getByTestId('cross-shot-pending-banner');
  await expect(crossBanner).toBeVisible();

  // 5. Assert generation buttons on Shot 2 are disabled
  await expect(production(page).getByRole('button', { name: 'Generate Keyframe', exact: true })).toBeDisabled();
  await expect(production(page).getByRole('button', { name: 'Generate Video', exact: true })).toBeDisabled();

  // POST count must NOT increase
  expect(postCount).toBe(1);

  // 6. Verify sessionStorage record A is completely unchanged and not overwritten
  const recordAfter = await page.evaluate(slot => sessionStorage.getItem(slot), attemptSlot);
  expect(recordAfter).toBe(recordBefore);
  const parsedAfter = JSON.parse(recordAfter!);
  expect(parsedAfter.key).toBe(shot1Key);
  expect(parsedAfter.shotId).toBe(parsedBefore.shotId);

  // 7. Return to Shot 1 and verify original retry banner is intact
  const shot1Btn = production(page).getByRole('button', { name: /Shot 1/i });
  await shot1Btn.click();
  await expect(production(page).getByTestId('pending-attempt-banner')).toBeVisible();
  await expect(production(page).getByTestId('pending-attempt-banner')).toContainText(shot1Key);
});

test('UI-AT-04: ReasonDialog enforces non-empty/length rules, traps Tab/Shift+Tab above KeyframeReviewModal, restores focus on Escape, and confirms discard', async ({ page }) => {
  test.setTimeout(90000);
  const filmId = await openStoryboard(page);
  await expect(page.getByTestId('image-preview-panel')).toBeVisible();

  // 1. Generate REPLAY keyframe (auto-opens KeyframeReviewModal)
  await page.getByRole('button', { name: 'Generate Keyframe', exact: true }).click();
  const reviewModal = page.getByRole('dialog', { name: 'Keyframe Review & Approval' });
  await expect(reviewModal).toBeVisible({ timeout: 30000 });

  // 2. Open Reject ReasonDialog above KeyframeReviewModal
  const rejectTrigger = reviewModal.getByRole('button', { name: 'Reject…', exact: true });
  await rejectTrigger.focus();
  await rejectTrigger.click();
  const rejectDialog = page.getByRole('dialog', { name: 'Reject Keyframe' });
  await expect(rejectDialog).toBeVisible();
  await expect(rejectDialog.getByRole('textbox')).toBeFocused();

  // Background modal must be inert while ReasonDialog is open
  const backgroundInert = await reviewModal.evaluate(el => Boolean(el.closest('[inert]')));
  expect(backgroundInert).toBe(true);

  const confirmRejectBtn = rejectDialog.getByRole('button', { name: 'Confirm Rejection', exact: true });
  const approveKeyframeBtn = reviewModal.getByRole('button', { name: 'Approve Keyframe', exact: true });
  await expect(confirmRejectBtn).toBeDisabled();

  // Tab and Shift+Tab must remain trapped inside Reject Keyframe (never reaching Approve Keyframe)
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    const insideAfterTab = await rejectDialog.evaluate(el => el.contains(document.activeElement));
    expect(insideAfterTab).toBe(true);
    await expect(approveKeyframeBtn).not.toBeFocused();
  }
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Shift+Tab');
    const insideAfterShiftTab = await rejectDialog.evaluate(el => el.contains(document.activeElement));
    expect(insideAfterShiftTab).toBe(true);
    await expect(approveKeyframeBtn).not.toBeFocused();
  }

  // Immediate validation on whitespace and >1000-char asset review limit
  await rejectDialog.getByRole('textbox').fill('   ');
  await expect(confirmRejectBtn).toBeDisabled();
  await expect(rejectDialog.getByRole('alert')).toContainText('A non-empty reason is required.');

  await rejectDialog.getByRole('textbox').fill('x'.repeat(1001));
  await expect(confirmRejectBtn).toBeDisabled();
  await expect(rejectDialog.getByRole('alert')).toContainText('Reason must be 1000 characters or fewer.');

  // Escape closes only ReasonDialog, restores background interactivity, and returns focus to Reject…
  await page.keyboard.press('Escape');
  await expect(rejectDialog).toBeHidden();
  await expect(reviewModal).toBeVisible();
  await expect(rejectTrigger).toBeFocused();

  // Reopen, enter valid reason, and submit
  await rejectTrigger.click();
  await expect(rejectDialog).toBeVisible();
  await rejectDialog.getByRole('textbox').fill('Character face distortion in frame 1');
  await expect(confirmRejectBtn).toBeEnabled();
  await confirmRejectBtn.click();

  await expect(rejectDialog).toBeHidden();
  await expect(reviewModal.getByText('REJECTED', { exact: true })).toBeVisible();
  await expect(reviewModal.getByText('Character face distortion in frame 1')).toBeVisible();
  await reviewModal.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(reviewModal).toBeHidden();

  // 3. Simulate failed attempt dispatch and confirm discard through ReasonDialog
  await page.route('**/api/films/*/attempts', async route => {
    await route.abort('failed');
  });
  await page.getByRole('button', { name: 'Generate Keyframe', exact: true }).click();
  await expect(page.getByTestId('pending-attempt-banner')).toBeVisible();

  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await confirmReasonDialog(page, {
    title: 'Discard pending attempt',
    confirmLabel: 'Confirm discard',
  });
  await expect(page.getByTestId('pending-attempt-banner')).toHaveCount(0);
  const storedAttempt = await page.evaluate(slot => sessionStorage.getItem(slot), `nolen-attempt-${filmId}`);
  expect(storedAttempt).toBeNull();
});
