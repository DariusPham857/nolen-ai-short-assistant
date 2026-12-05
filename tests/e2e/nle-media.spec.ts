import { loadFixtureProposal } from './helpers/dialogs';
import { test, expect, type Cookie } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { Storyboard } from '@nolen/contracts';
import { approveStoryViaDialog } from './helpers/dialogs';

let filmId: string;
let cookies: Cookie[];
let saved: Storyboard;
const video = readFileSync('servers/fixtures/replay-pack-v1/videos/default-runway-video-9-16.mp4');
const image = readFileSync('servers/fixtures/replay-pack-v1/images/default-gemini-image-9-16.png');

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const login = await page.request.post('/api/operator/session', { headers: { Origin: 'http://127.0.0.1:3000' },
    data: { token: 'test-only-operator-token-32-bytes-minimum' } });
  expect(login.ok()).toBe(true);
  cookies = await context.cookies();
  const response = await page.request.post('/api/films', {
    headers: { Origin: 'http://127.0.0.1:3000', 'Idempotency-Key': randomUUID() },
    data: { title: 'NLE media REPLAY fixture', brief: 'The Last Light', budgetLimitUsdMicros: '10000000', durationTargetSeconds: 45, aspectRatio: '9:16' },
  });
  expect(response.status()).toBe(201);
  filmId = (await response.json()).id as string;
  await page.goto(`/films/${filmId}/storyboard`);
  await expect(page.getByText('NLE media REPLAY fixture', { exact: true })).toBeVisible();
  await loadFixtureProposal(page);
  await page.getByRole('button', { name: 'Save new revision', exact: true }).click();
  await page.getByRole('button', { name: 'Mark planned', exact: true }).click();
  await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await approveStoryViaDialog(page);
  saved = await (await page.request.get(`/api/films/${filmId}/storyboard`)).json() as Storyboard;
  await context.close();
});

test.beforeEach(async ({ page }) => { await page.context().addCookies(cookies); });

test('UI2-AT-03/04: sequence plays current pending video from Keyframe lens, trims and stops on media failure', async ({ page }) => {
  const board = structuredClone(saved);
  const shots = board.active!.content.scenes[0].shots;
  const first = shots[0].id!;
  const second = shots[1].id!;
  shots[0].spec.durationSeconds = 1;
  board.revision!.content = structuredClone(board.active!.content);
  await page.route(`**/api/films/${filmId}/storyboard`, route => route.fulfill({ json: board }));
  for (const [shotId, url] of [[first, '/__nle-fixture.mp4'], [second, '/__nle-broken.mp4']]) {
    await page.route(`**/api/films/${filmId}/shots/${shotId}/assets`, route => route.fulfill({ json: [
      { id: randomUUID(), attemptId: randomUUID(), kind: 'IMAGE', shotRevisionId: board.active!.shotRevisions[shotId].id,
        mediaUrl: '/__nle-fixture.png', latestReviewDecision: 'APPROVED', isSelected: true },
      { id: randomUUID(), attemptId: randomUUID(), kind: 'VIDEO', shotRevisionId: board.active!.shotRevisions[shotId].id,
        mediaUrl: url, latestReviewDecision: null, isSelected: false },
    ] }));
  }
  await page.route('**/__nle-fixture.png', route => route.fulfill({ contentType: 'image/png', body: image }));
  await page.route('**/__nle-fixture.mp4', route => route.fulfill({ contentType: 'video/mp4', body: video }));
  await page.route('**/__nle-broken.mp4', route => route.fulfill({ status: 404 }));
  let mutationCount = 0;
  page.on('request', request => { if (request.method() !== 'GET' && !request.url().endsWith('/generation-previews')) mutationCount++; });
  await page.goto(`/films/${filmId}/storyboard#production`);
  await expect(page.getByTestId('nle-frame').locator('img')).toBeVisible();
  await page.getByRole('button', { name: 'Play sequence', exact: true }).click();
  await expect(page.getByTestId('nle-frame').locator('video')).toBeVisible();
  await expect(page.getByTestId('nle-preview')).toContainText('Pending review');
  await expect(page.getByTestId('nle-frame')).toContainText('Media could not be loaded. Retry or select another shot.');
  await expect(page.getByTestId('production-inspector')).toContainText('Shot 2 of 8');
  await expect(page.getByRole('button', { name: 'Play sequence', exact: true })).toBeDisabled();
  expect(mutationCount).toBe(0);
});

test('UI2-AT-02/05/08: twenty-shot timeline and multiple bound references remain accessible', async ({ page }) => {
  const board = structuredClone(saved);
  const originals = board.active!.content.scenes[0].shots;
  const shots = Array.from({ length: 20 }, (_, index) => {
    const shot = structuredClone(originals[index % originals.length]);
    const originalRevision = board.active!.shotRevisions[shot.id!];
    shot.id = randomUUID(); shot.clientRef = `ui2-fixture-${index}`;
    board.active!.shotRevisions[shot.id] = { ...originalRevision, id: randomUUID() };
    return shot;
  });
  shots[0].spec.durationSeconds = 1;
  shots[1].spec.durationSeconds = 3;
  board.active!.content.scenes[0].shots = shots;
  const referenceIds = [randomUUID(), randomUUID()];
  Object.assign(board.active!.content.storyBible.locations.find(location => location.id === shots[0].spec.locationId)!, { referenceAssetIds: referenceIds });
  board.revision = structuredClone(board.active);
  await page.route(`**/api/films/${filmId}/storyboard`, route => route.fulfill({ json: board }));
  await page.route(`**/api/films/${filmId}/reference-assets`, route => route.fulfill({ json: referenceIds.map((id, index) => ({
    id, filmId, mediaUrl: `/__reference-${index}.png`, label: `REPLAY reference ${index + 1}`,
  })) }));
  await page.route('**/__reference-*.png', route => route.fulfill({ contentType: 'image/png', body: image }));
  await page.goto(`/films/${filmId}/storyboard#production`);
  const timeline = page.locator('.nle-timeline');
  await expect(timeline.getByRole('button')).toHaveCount(20);
  const widths = await timeline.getByRole('button').evaluateAll(buttons => buttons.slice(0, 2).map(button => button.getBoundingClientRect().width));
  expect(widths[1] / widths[0]).toBeCloseTo(3, 1);
  for (const width of [1440, 1280, 1024, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await timeline.getByRole('button').first().focus();
  await page.keyboard.press('End');
  await expect(timeline.getByRole('button').last()).toBeFocused();
  await expect(page.getByTestId('production-inspector')).toContainText('Shot 20 of 20');
  await timeline.getByRole('button').first().click();
  await page.getByRole('button', { name: 'Compare reference', exact: true }).click();
  const refs = page.getByLabel('Bible reference', { exact: true });
  await expect(refs).toHaveValue(referenceIds[0]);
  await refs.selectOption(referenceIds[1]);
  await expect(page.getByAltText('REPLAY reference 2', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('nle-reference-desktop.png'), fullPage: true });
});

test('UI2-AT-06: disabled localStorage retains in-memory VI/EN choice and translated API failures preserve diagnostics', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(Storage.prototype, 'setItem', { value() { throw new Error('disabled'); } }); });
  await page.route(`**/api/films/${filmId}/costs/ledger`, route => route.fulfill({ status: 409, json: {
    error: { code: 'VERSION_CONFLICT', message: 'Original safe server detail', requestId: 'ui2-test' },
  } }));
  await page.goto(`/films/${filmId}/storyboard#production`);
  await page.getByRole('button', { name: 'VI', exact: true }).click();
  await page.getByRole('link', { name: '6. Chi phí', exact: true }).click();
  const alert = page.getByRole('region', { name: 'Chi phí phim', exact: true }).getByRole('alert');
  await expect(alert).toContainText('Phiên bản hiện tại đã thay đổi. Tải lại trước khi tiếp tục.');
  await alert.getByRole('button', { name: 'Chi tiết chẩn đoán', exact: true }).click();
  await expect(alert).toContainText('VERSION_CONFLICT · Original safe server detail');
});


test('UI2-AT-07: export blockers link directly to the affected shot in Production', async ({ page }) => {
  await page.goto(`/films/${filmId}/export`);
  const link = page.getByRole('link', { name: 'Shot 4', exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByTestId('production-inspector')).toContainText('Shot 4 of 8');
  await expect(page.getByRole('button', { name: 'Video', exact: true })).toHaveAttribute('aria-pressed', 'true');
});


test('UI2-AT-03: a short clip holds its final frame until the planned cut', async ({ page }) => {
  const board = structuredClone(saved);
  const shot = board.active!.content.scenes[0].shots[0];
  shot.spec.durationSeconds = 20;
  board.revision!.content = structuredClone(board.active!.content);
  await page.route(`**/api/films/${filmId}/storyboard`, route => route.fulfill({ json: board }));
  await page.route(`**/api/films/${filmId}/shots/${shot.id}/assets`, route => route.fulfill({ json: [
    { id: randomUUID(), attemptId: randomUUID(), kind: 'VIDEO', shotRevisionId: board.active!.shotRevisions[shot.id!].id,
      mediaUrl: '/__nle-short.mp4', latestReviewDecision: null, isSelected: false },
  ] }));
  await page.route('**/__nle-short.mp4', route => route.fulfill({ contentType: 'video/mp4', body: video }));
  await page.goto(`/films/${filmId}/storyboard#production`);
  await expect(page.locator('.nle-drawer')).toContainText('PENDING_REVIEW');
  await page.getByLabel('Sequence position', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Play sequence', exact: true }).click();
  const player = page.getByTestId('nle-frame').locator('video');
  const states: unknown[] = [];
  try {
    await expect.poll(async () => {
      const state = await player.evaluate((element: HTMLVideoElement) => ({ paused: element.paused, currentTime: element.currentTime,
        duration: element.duration, readyState: element.readyState, clock: document.querySelector('[data-testid="nle-preview"] output')?.textContent }));
      states.push(state);
      return state.paused && state.currentTime >= state.duration - 0.1;
    }).toBe(true);
  } finally { await test.info().attach('short-clip-states.json', { body: JSON.stringify(states), contentType: 'application/json' }); }
  await expect(page.getByTestId('production-inspector')).toContainText('Shot 1 of 8');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.getByTestId('nle-preview')).toContainText('Clip duration differs from ShotSpec');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
});


test('UI2-AT-07: planning controls wait for Film inputs before becoming actionable', async ({ page }) => {
  let releaseFilm: () => void = () => {};
  const gate = new Promise<void>(resolve => { releaseFilm = resolve; });
  await page.route(`**/api/films/${filmId}`, async route => {
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  });
  await page.goto(`/films/${filmId}/storyboard`);
  const proposal = page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true });
  try {
    await expect(page.getByRole('heading', { name: 'Story Planning', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Planning tools', exact: true }).click();
    await expect(proposal).toBeDisabled();
  } finally { releaseFilm(); }
  await expect(proposal).toBeEnabled();
});


test('UI2-AT-05: keyframe review keeps the bound reference beside the candidate before approval', async ({ page }) => {
  const board = structuredClone(saved);
  const shot = board.active!.content.scenes[0].shots[0];
  const refs = [randomUUID(), randomUUID()];
  Object.assign(board.active!.content.storyBible.locations.find(location => location.id === shot.spec.locationId)!, { referenceAssetIds: refs });
  board.revision!.content = structuredClone(board.active!.content);
  await page.route(`**/api/films/${filmId}/storyboard`, route => route.fulfill({ json: board }));
  await page.route(`**/api/films/${filmId}/reference-assets`, route => route.fulfill({ json: refs.map((id, index) => ({ id, filmId,
    label: `Review reference ${index + 1}`, mediaUrl: `/__review-ref-${index}.png` })) }));
  await page.route(`**/api/films/${filmId}/shots/${shot.id}/assets`, route => route.fulfill({ json: [{
    id: randomUUID(), filmId, attemptId: randomUUID(), shotRevisionId: board.active!.shotRevisions[shot.id!].id,
    kind: 'IMAGE', mediaUrl: '/__review-candidate.png', latestReviewDecision: null, latestReviewReason: null,
    isSelected: false, reviewCount: 0, metadata: { provenance: 'REPLAY_FIXTURE' }, byteSize: String(image.length),
    mimeType: 'image/png', sha256Hash: '0'.repeat(64), createdAt: new Date().toISOString(),
  }] }));
  await page.route('**/__review-*.png', route => route.fulfill({ contentType: 'image/png', body: image }));
  await page.goto(`/films/${filmId}/storyboard#production`);
  await page.getByRole('button', { name: 'Review KF', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Keyframe Review & Approval', exact: true });
  await expect(dialog.getByLabel('Bible reference', { exact: true })).toBeVisible();
  await dialog.getByLabel('Bible reference', { exact: true }).selectOption(refs[1]);
  await expect(dialog.getByAltText('Review reference 2', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Approve Keyframe', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await page.unroute(`**/api/films/${filmId}/shots/${shot.id}/assets`);
  await page.route(`**/api/films/${filmId}/shots/${shot.id}/assets`, route => route.fulfill({ json: [{
    id: randomUUID(), filmId, attemptId: randomUUID(), shotRevisionId: board.active!.shotRevisions[shot.id!].id,
    kind: 'VIDEO', mediaUrl: '/__review-video.mp4', latestReviewDecision: null, latestReviewReason: null,
    isSelected: false, reviewCount: 0, metadata: { provenance: 'REPLAY_FIXTURE' }, byteSize: String(video.length),
    mimeType: 'video/mp4', sha256Hash: '0'.repeat(64), createdAt: new Date().toISOString(),
  }] }));
  await page.route('**/__review-video.mp4', route => route.fulfill({ contentType: 'video/mp4', body: video }));
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByRole('button', { name: 'Play sequence', exact: true }).click();
  await page.getByRole('button', { name: 'Review Video', exact: true }).click();
  const videoDialog = page.getByRole('dialog', { name: 'Shot Video Review & Asset Selection', exact: true });
  await expect(videoDialog.getByLabel('Bible reference', { exact: true })).toBeVisible();
  await expect(page.getByTestId('nle-preview').getByRole('button', { name: 'Play sequence', exact: true })).toBeVisible();
  await expect(videoDialog.getByRole('button', { name: 'Approve Video', exact: true })).toBeEnabled();
});


test('UI2-AT-06/07: Budget labels switch language without changing exact USD values or saving', async ({ page }) => {
  await page.goto(`/films/${filmId}/budget`);
  const limit = page.getByLabel('New limit (USD)', { exact: true });
  await expect(limit).toBeVisible();
  const original = await limit.inputValue();
  let writes = 0;
  page.on('request', request => { if (request.method() !== 'GET') writes++; });
  await page.getByRole('button', { name: 'VI', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tình trạng ngân sách', exact: true })).toBeVisible();
  await expect(page.getByLabel('Hạn mức mới (USD)', { exact: true })).toHaveValue(original);
  await expect(page.getByLabel('Lý do điều chỉnh', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(limit).toHaveValue(original);
  expect(writes).toBe(0);
});
