import { test, expect } from '@playwright/test';
import { setupPolicyCase } from './helpers/mockRecipePolicy';

test('La ricetta corrente può trovare il suo suggerimento senza leggere vecchie ricette', async ({ page }) => {
  await setupPolicyCase(page);
  await expect(page.getByTestId('packing-suggestion')).toContainText('250');
  await expect(page.getByTestId('packing-suggestion')).toContainText('0.4');
  await expect(page.getByTestId('packing-suggestion')).toContainText('8');
  await page.evaluate(() => (window as any).__FM_STORES__.press.getState().selectPress(null));
  await expect(page.getByTestId('packing-suggestion')).toHaveCount(0);
});
