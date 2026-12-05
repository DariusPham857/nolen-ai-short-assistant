import { expect, type Page } from '@playwright/test';

/** Confirms a ReasonDialog modal by accessible title, optionally filling a non-empty reason. */
export async function confirmReasonDialog(
  page: Page,
  opts: { title: string | RegExp; confirmLabel: string; reason?: string },
) {
  const dialog = page.getByRole('dialog', { name: opts.title });
  await expect(dialog).toBeVisible();
  if (opts.reason !== undefined) {
    await dialog.getByRole('textbox').fill(opts.reason);
  }
  await dialog.getByRole('button', { name: opts.confirmLabel, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Approves the active IN_REVIEW story revision through ReasonDialog (UI-02). */
export async function approveStoryViaDialog(page: Page) {
  await page.getByRole('button', { name: 'Approve story', exact: true }).click();
  await confirmReasonDialog(page, {
    title: /^Approve story revision/,
    confirmLabel: 'Confirm approval',
  });
}

/** Open the grouped planning tools before requesting the existing fixture proposal. */
export async function loadFixtureProposal(page: Page) {
  await openPlanningTools(page);
  await page.getByRole('button', { name: 'Load 45s fixture proposal', exact: true }).click();
}

/** Inspect the native disclosure state so setup can safely request planning tools more than once. */
export async function openPlanningTools(page: Page) {
  const trigger = page.getByRole('button', { name: 'Planning tools', exact: true });
  const open = await trigger.evaluate(element => element.closest('details')?.open);
  if (!open) await trigger.click();
}
