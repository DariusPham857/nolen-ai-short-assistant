import { loadFixtureProposal } from './helpers/dialogs';
import { test, expect, type Page, type Cookie } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { openProduction, production } from './helpers';
import { approveStoryViaDialog, confirmReasonDialog } from './helpers/dialogs';

/** Build a small real PCM WAV fixture without provider calls. */
function fixtureWav(seconds: number) {
  const sampleRate = 8000;
  const length = sampleRate * seconds * 2;
  const data = Buffer.alloc(44 + length);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(sampleRate, 24);
  data.writeUInt32LE(sampleRate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(length, 40);
  for (let offset = 0; offset < length; offset += 2) {
    data.writeInt16LE(Math.round(2000 * Math.sin(offset * Math.PI * 440 / sampleRate)), 44 + offset);
  }
  return data;
}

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
  await loadFixtureProposal(page);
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
  await production(page).getByRole('button', { name: 'Video', exact: true }).click();

  // Inspector displays Media Generation & Review card
  await expect(page.getByRole('region', { name: 'Media Generation & Review' })).toBeVisible();

  // Video generation is blocked because no keyframe is approved yet
  const generateVideoBtn = page.getByRole('button', { name: 'Generate Video', exact: true });
  await expect(generateVideoBtn).toBeDisabled();
  await expect(
    page.getByText('An approved keyframe is required before video generation', { exact: false })
  ).toBeVisible();
});

test('EP-06: export approved replay clips with WAV provenance, subtitles, and approval proof', async ({ page }, testInfo) => {
  test.setTimeout(150000);
  const filmId = await openStoryboard(page);
  const base = `/api/films/${filmId}`;
  const headers = { Origin: 'http://127.0.0.1:3000' };
  await page.goto(`/films/${filmId}/export`);
  await expect(page.getByRole('region', { name: 'Export' }).getByRole('alert')).toContainText('shot(s) blocked');
  const blockers = page.getByRole('list', { name: 'Blocked shots' });
  await expect(blockers.getByRole('listitem')).toHaveCount(8);
  await expect(blockers.getByRole('listitem').nth(7)).toContainText('Shot 8');
  await expect(blockers.getByRole('listitem').nth(7)).toContainText('Select an approved video');
  await expect(page.getByRole('button', { name: 'Confirm and export' })).toHaveCount(0);
  const { active } = await (await page.request.get(`${base}/storyboard`)).json() as { active: {
    id: string;
    content: { scenes: { shots: { id: string; spec: { durationSeconds: number } }[] }[] };
    shotRevisions: Record<string, { id: string }>;
  } };
  const cards = await (await page.request.get('/api/rate-cards')).json() as { id: string; provider: string; operation: string }[];
  const shots = active.content.scenes.flatMap(scene => scene.shots);
  async function reviewFixture(shot: typeof shots[number], kind: 'IMAGE' | 'VIDEO') {
    const shotRevisionId = active.shotRevisions[shot.id].id;
    const rateCardSnapshotId = cards.find(card => card.operation === kind &&
      card.provider === (kind === 'IMAGE' ? 'GEMINI' : 'RUNWAY'))!.id;
    const input = {
      storyRevisionId: active.id, shotRevisionId, rateCardSnapshotId, kind, executionMode: 'REPLAY',
      pricingUnits: kind === 'IMAGE' ? 1 : shot.spec.durationSeconds,
    };
    const preview = await page.request.post(`${base}/generation-previews`, { data: input, headers });
    expect(preview.status(), await preview.text()).toBe(200);
    const { previewHash } = await preview.json() as { previewHash: string };
    const dispatch = await page.request.post(`${base}/attempts`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() }, data: { ...input, expectedPreviewHash: previewHash },
    });
    expect(dispatch.status(), await dispatch.text()).toBe(201);
    const { attemptId } = await dispatch.json() as { attemptId: string };
    const shotPath = `${base}/shots/${shot.id}`;
    let assetId = '';
    await expect.poll(async () => {
      const assets = await (await page.request.get(`${shotPath}/assets`)).json() as { id: string; attemptId: string }[];
      assetId = assets.find(asset => asset.attemptId === attemptId)?.id ?? '';
      return assetId;
    }, { timeout: 45_000 }).not.toBe('');
    const review = await page.request.post(`/api/assets/${assetId}/review`, { headers, data: {
      decision: 'APPROVED', expectedShotRevisionId: shotRevisionId, expectedReviewCount: 0,
    } });
    expect(review.status(), await review.text()).toBe(200);
    const select = await page.request.post(`${shotPath}/selections`, { headers, data: { assetId, kind } });
    expect(select.status(), await select.text()).toBe(200);
    return assetId;
  }
  // Run the approval phases separately so VIDEO admission sees all required keyframes.
  const keyframes = await Promise.all(shots.map(shot => reviewFixture(shot, 'IMAGE')));
  await Promise.all(shots.map(shot => reviewFixture(shot, 'VIDEO')));
  await page.goto(`/films/${filmId}/storyboard#production`);
  await page.getByRole('link', { name: '5. Export' }).click();
  await expect(page.getByRole('heading', { name: 'Approved clips' })).toBeVisible();
  const timeline = page.getByRole('list', { name: 'Clip timeline' });
  await expect(timeline.getByRole('listitem').first()).toContainText('00:00 – 00:05');
  await expect(timeline.getByRole('listitem').nth(7)).toContainText('00:40 – 00:45');
  for (const [name, duration] of [['Voice-over', 2], ['Background music', 20]] as const) {
    const track = page.getByRole('group', { name });
    await track.getByLabel('WAV file').setInputFiles({ name: 'fixture.wav', mimeType: 'audio/wav', buffer: fixtureWav(duration) });
    await track.getByLabel('Source').fill('Generated PCM fixture');
    await track.getByLabel('License or rights evidence').fill('Original synthetic QA fixture');
    await track.getByRole('checkbox').check();
  }
  await page.getByLabel(/^Subtitles/).fill('0 --> 2500 Fixture caption.');
  // Review and select the replacement after the browser has loaded the first selection.
  const replacement = await reviewFixture(shots[0], 'VIDEO');
  let confirmations = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith(`${base}/export`)) confirmations++;
  });
  const confirm = page.getByRole('button', { name: 'Confirm and export' });
  const [conflict] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith(`${base}/export`) && r.request().method() === 'POST'),
    confirm.click(),
  ]);
  expect(conflict.status()).toBe(409);
  expect((await conflict.json()).error.code).toBe('STALE_SELECTION');
  await expect(page.getByRole('status').filter({ hasText: 'Clip selection refreshed' })).toBeVisible();
  await expect(confirm).toBeEnabled();
  expect(confirmations).toBe(1);
  for (const name of ['Voice-over', 'Background music']) {
    const track = page.getByRole('group', { name });
    expect(await track.getByLabel('WAV file').evaluate((input: HTMLInputElement) => input.files?.[0]?.name)).toBe('fixture.wav');
    await expect(track.getByLabel('Source')).toHaveValue('Generated PCM fixture');
    await expect(track.getByLabel('License or rights evidence')).toHaveValue('Original synthetic QA fixture');
    await expect(track.getByRole('checkbox')).toBeChecked();
  }
  await expect(page.getByLabel(/^Subtitles/)).toHaveValue('0 --> 2500 Fixture caption.');
  const [receipt] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith(`${base}/export`) && response.request().method() === 'POST'),
    confirm.click(),
  ]);
  expect(receipt.status(), await receipt.text()).toBe(202);
  await expect(page.getByRole('heading', { name: 'REPLAY export ready · 45s' })).toBeVisible({ timeout: 90_000 });
  const proofUrl = await page.getByRole('link', { name: 'Download approval proof' }).getAttribute('href');
  const proofResponse = await page.request.get(proofUrl!);
  expect(proofResponse.status()).toBe(200);
  const proof = await proofResponse.json() as {
    clips: { assetId: string; reviewId: string }[]; result: { mp4Sha256: string; srtSha256: string }; executionMode: string;
  };
  expect(proof.executionMode).toBe('REPLAY');
  expect(proof.clips).toHaveLength(shots.length);
  expect(proof.clips.every(clip => !!clip.reviewId)).toBe(true);
  expect(proof.clips[0].assetId).toBe(replacement);
  const manifestUrl = await page.getByRole('link', { name: 'Download AI Usage Manifest' }).getAttribute('href');
  const manifestResponse = await page.request.get(manifestUrl!);
  expect(manifestResponse.status(), await manifestResponse.text()).toBe(200);
  expect(manifestResponse.headers()['content-disposition']).toContain('REPLAY-ai-usage-manifest.json');
  const manifest = await manifestResponse.json() as {
    schemaVersion: string; executionMode: string; output: typeof proof.result;
    clips: { assetId: string; reviewId: string; prompt: string; aiGenerated: boolean | null;
      inputs: { role: string; assetId: string; attemptId?: string }[] }[];
  };
  expect(manifest).toMatchObject({ schemaVersion: '1', executionMode: 'REPLAY', output: proof.result });
  expect(manifest.clips.map(clip => [clip.assetId, clip.reviewId])).toEqual(proof.clips.map(clip => [clip.assetId, clip.reviewId]));
  expect(manifest.clips[0]).toMatchObject({
    prompt: expect.any(String), aiGenerated: null,
    inputs: expect.arrayContaining([
      expect.objectContaining({ role: 'START_FRAME', assetId: keyframes[0], attemptId: expect.any(String) }),
    ]),
  });
  for (const [label, checksum] of [['Download MP4', proof.result.mp4Sha256], ['Download subtitles', proof.result.srtSha256]]) {
    const url = await page.getByRole('link', { name: label }).getAttribute('href');
    const response = await page.request.get(url!);
    expect(response.status()).toBe(200);
    expect(createHash('sha256').update(await response.body()).digest('hex')).toBe(checksum);
  }
  const master = page.locator('video[aria-label="Completed export"]');
  await expect(master).toBeVisible();
  await expect.poll(() => master.evaluate((media: HTMLVideoElement) => media.readyState)).toBeGreaterThanOrEqual(1);
  await master.evaluate((media: HTMLVideoElement) => { media.currentTime = 10; });
  await expect.poll(() => master.evaluate((media: HTMLVideoElement) => media.currentTime)).toBeGreaterThanOrEqual(10);
  await master.evaluate((media: HTMLVideoElement) => media.play());
  await expect.poll(() => master.evaluate((media: HTMLVideoElement) => media.currentTime)).toBeGreaterThan(10.1);
  await master.evaluate((media: HTMLVideoElement) => media.pause());
  await page.screenshot({ path: testInfo.outputPath('export-result.png') });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'REPLAY export ready · 45s' })).toBeVisible();
});

test('EP-06: blocked refresh retains export inputs and requires a new preview', async ({ page }) => {
  const filmId = await openStoryboard(page);
  const endpoint = `**/api/films/${filmId}/export`;
  const shotId = randomUUID();
  let reads = 0;
  let confirmations = 0;
  await page.route(endpoint, route => {
    if (route.request().method() === 'POST') {
      confirmations++;
      return route.fulfill({
        status: 409,
        json: { error: { code: 'STALE_SELECTION', message: 'Review the current clip selection before exporting', requestId: 'ui2-stale' } },
      });
    }
    reads++;
    if (reads === 2) {
      return route.fulfill({
        status: 422,
        json: { error: { code: 'ASSET_NOT_APPROVED', message: 'Clip selection is blocked', requestId: 'ui2-blocked', details: [
          { shotId, position: 0, reason: 'REJECTED' },
        ] } },
      });
    }
    return route.fulfill({ json: {
      durationSeconds: 45, executionMode: 'REPLAY', latest: null,
      selection: {
        storyRevisionId: randomUUID(), selectedAssetsHash: String(reads).repeat(64),
        clips: [{ shotId, durationSeconds: 45, executionMode: 'REPLAY' }],
      },
    } });
  });
  await page.goto(`/films/${filmId}/export`);
  const confirm = page.getByRole('button', { name: 'Confirm and export' });
  await expect(confirm).toBeEnabled();
  for (const name of ['Voice-over', 'Background music']) {
    const track = page.getByRole('group', { name });
    await track.getByLabel('WAV file').setInputFiles({ name: 'retained.wav', mimeType: 'audio/wav', buffer: fixtureWav(1) });
    await track.getByLabel('Source').fill('QA recording');
    await track.getByLabel('License or rights evidence').fill('Synthetic fixture');
    await track.getByRole('checkbox').check();
  }
  const captions = page.getByLabel(/^Subtitles/);
  await captions.fill('0 --> 2000 Keep this caption');
  await confirm.click();
  const blocked = page.getByRole('list', { name: 'Blocked shots' });
  await expect(blocked).toContainText('Shot 1');
  await expect(blocked).toContainText('Selected video was rejected');
  await expect(confirm).toBeDisabled();
  await expect(captions).toHaveValue('0 --> 2000 Keep this caption');
  await page.getByRole('button', { name: 'Refresh clip selection' }).click();
  await expect(blocked).toHaveCount(0);
  await expect(confirm).toBeEnabled();
  for (const name of ['Voice-over', 'Background music']) {
    const file = page.getByRole('group', { name }).getByLabel('WAV file');
    expect(await file.evaluate((input: HTMLInputElement) => input.files?.[0]?.name)).toBe('retained.wav');
  }
  expect(confirmations).toBe(1);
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
  await production(page).getByRole('button', { name: 'Video', exact: true }).click();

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

  // Recovery remains visible across the new presentation sections without resubmitting.
  const sections = page.getByRole('group', { name: 'Inspector sections', exact: true });
  for (const name of ['Shot', 'Continuity', 'Actions']) {
    await sections.getByRole('button', { name, exact: true }).click();
    await expect(bannerShot1).toBeVisible();
    await expect(bannerShot1).toContainText(shot1Key);
  }
  expect(postCount).toBe(1);
  // Read stored record from sessionStorage
  const attemptSlot = `nolen-attempt-${filmId}`;
  const recordBefore = await page.evaluate(slot => sessionStorage.getItem(slot), attemptSlot);
  expect(recordBefore).not.toBeNull();
  const parsedBefore = JSON.parse(recordBefore!);
  expect(parsedBefore.key).toBe(shot1Key);

  // 3. Switch to Shot 2 in the Production matrix
  const shot2Btn = production(page).locator('.nle-timeline button').nth(1);
  await shot2Btn.click();

  // 4. Assert cross-shot pending banner is visible on Shot 2
  const crossBanner = production(page).getByTestId('cross-shot-pending-banner');
  await expect(crossBanner).toBeVisible();

  // 5. Assert generation buttons on Shot 2 are disabled
  await expect(production(page).getByRole('button', { name: 'Generate Keyframe', exact: true })).toBeDisabled();
  await production(page).getByRole('button', { name: 'Video', exact: true }).click();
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
  const shot1Btn = production(page).locator('.nle-timeline button').nth(0);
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
