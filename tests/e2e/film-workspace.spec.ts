import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test.use({ viewport: { width: 390, height: 844 } });

test('returns to the requested workspace after unlock', async ({ page }) => {
  await page.goto('/unlock?next=/films');
  await page.getByLabel('Operator token').fill('test-only-operator-token-32-bytes-minimum');
  await page.getByRole('button', { name: 'Unlock workspace' }).click();
  await expect(page).toHaveURL(/\/films$/);
  await expect(page.getByRole('heading', { name: 'All Films' })).toBeVisible();
});

test('does not show stale Film rows when changing lists fails', async ({ page }) => {
  await page.goto('/unlock');
  await page.getByLabel('Operator token').fill('test-only-operator-token-32-bytes-minimum');
  await page.getByRole('button', { name: 'Unlock workspace' }).click();
  await page.getByRole('button', { name: 'Detailed setup' }).click();
  await page.getByLabel('Film title').fill(`List failure ${randomUUID()}`);
  await page.getByLabel('Production brief').fill('A workspace test Film.');
  await page.getByLabel('Budget limit (USD)').fill('1');
  await page.getByRole('button', { name: 'Create draft Film' }).click();
  await expect(page).toHaveURL(/\/films\/[^/]+\/brief$/);
  await page.goto('/films');
  await expect(page.getByRole('listitem').first()).toBeVisible();
  await page.route('**/api/films?*', route => route.abort());
  await page.getByRole('button', { name: 'Archived' }).click();
  await expect(page.getByRole('alert').filter({hasText:'Unable to load Films'})).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(0);
});

test('create, search, edit, archive and restore a Film', async ({ page }) => {
  const title = `Workspace ${randomUUID()}`;
  await page.goto('/unlock');
  await page.getByLabel('Operator token').fill('test-only-operator-token-32-bytes-minimum');
  await page.getByRole('button', { name: 'Unlock workspace' }).click();
  await expect(page).toHaveURL(/\/films\/new$/);
  await page.getByRole('button', { name: 'Detailed setup' }).click();
  await page.getByLabel('Film title').fill(title);
  await page.getByLabel('Production brief').fill('A Film for the workspace test.');
  await page.getByLabel('Budget limit (USD)').fill('1');
  await page.getByRole('button', { name: 'Create draft Film' }).click();
  await expect(page).toHaveURL(/\/films\/[^/]+\/brief$/);
  const editPath = new URL(page.url()).pathname.replace(/\/brief$/, '/edit');
  await page.getByRole('button', { name: 'Lock workspace' }).click();
  await page.goto(`/unlock?next=${encodeURIComponent(editPath)}`);
  await page.getByLabel('Operator token').fill('test-only-operator-token-32-bytes-minimum');
  await page.getByRole('button', { name: 'Unlock workspace' }).click();
  await expect(page).toHaveURL(new RegExp(`${editPath}$`));
  await expect(page.getByRole('heading', { name: 'Edit Film' })).toBeVisible();
  await page.getByRole('link', { name: /All Films/ }).click();
  await page.getByLabel('Search films').fill(title);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const row = page.getByRole('listitem').filter({ hasText: title });
  await expect(row).toBeVisible();
  await row.getByRole('link', { name: 'Edit' }).click();
  await page.getByLabel('Film title').fill(`${title} edited`);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: `${title} edited` })).toBeVisible();
  await page.getByRole('link', { name: 'All Films' }).click();
  await page.getByLabel('Search films').fill(title);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.route('**/api/films/*/archive', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Please retry', requestId: randomUUID() } }) }), { times: 1 });
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('listitem').filter({ hasText: title }).getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByRole('alert').filter({hasText:'Please retry'})).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: title })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('listitem').filter({ hasText: title }).getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText('No films found.')).toBeVisible();
  await page.getByRole('button', { name: 'Archived' }).click();
  await page.getByRole('listitem').filter({ hasText: title }).getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('No films found.')).toBeVisible();
  await page.getByRole('button', { name: 'Active' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: `${title} edited` })).toBeVisible();
});
