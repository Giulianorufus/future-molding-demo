import type { Page } from '@playwright/test';
import { exposeStores, injectStores } from './fixtureHelper';

export async function setupPolicyCase(page: Page) {
  await page.route('**/policy/recommended_by_recipeFingerprint.json', async route => {
    const actual = await page.evaluate(() => (window as any).__FM_STORES__.parametri.getState().recipeSnapshot);
    const fingerprint = actual.meta.recipeFingerprint;
    await route.fulfill({ json: { fingerprints: {
      [fingerprint]: {
        valid_for: { recipeFingerprint: fingerprint, materialId: actual.material.id, pressId: actual.press.id },
        gateFreeze: { recommended_hold_s: 2.1, confidence: 1, points: 20 },
        packing: { recommended_holdingPressure_bar: 250, confidence: 0.4, points: 8 },
      },
    } } });
  });
  await page.goto('/#/parametri');
  await exposeStores(page);
  await injectStores(page, {
    drawing: { volumeCm3: 4, geometryHash: 'test-cad-hash', cavityCount: 1, cavityCountConfirmed: true, feedSystem: 'hot' },
    pressId: 'arburg-370-u', materialId: 'pp',
  });
}
