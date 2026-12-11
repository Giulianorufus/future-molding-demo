import { test, expect } from '@playwright/test'
import { setupPolicyCase } from './helpers/mockRecipePolicy'

test('Gate Freeze: non inventa il mantenimento per applicare un suggerimento', async ({page}) => {
  await setupPolicyCase(page);
  await expect(page.getByTestId('gate-freeze-status')).toContainText('Tempo suggerito');
  await expect(page.getByTestId('gate-freeze-status')).toContainText('2.1');
  await expect(page.getByTestId('gate-freeze-apply')).toBeDisabled();
  await expect(page.getByTestId('gate-freeze-revert')).toHaveCount(0);
});
