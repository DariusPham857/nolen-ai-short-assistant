import type { Page } from '@playwright/test';

export const production = (page: Page) => page.getByRole('region', { name: 'Production' });
export const story = (page: Page) => page.getByRole('region', { name: 'Story & Bible' });

export async function openProduction(page: Page) {
  await page.getByTestId('pipeline-stepper').getByRole('button', { name: /Production/ }).click();
  await production(page).waitFor();
}
