import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { completeWizard } from './helpers/wizardFlow'

async function save(page: Page, name: string) {
  await page.getByRole('button', { name: 'Salva stampata', exact: true }).click();
  await page.getByRole('textbox', { name: 'Nome stampata' }).fill(name);
  await page.getByRole('button', { name: 'Salva nell’archivio' }).click();
  await expect(page.getByRole('status').filter({ hasText: `Stampata «${name}» salvata` })).toBeVisible();
}

async function downloadRecipe(page: Page, buttonName: string, fileName: string) {
  const wait = page.waitForEvent('download', { predicate: download => download.suggestedFilename() === fileName });
  await page.getByRole('button', { name: buttonName, exact: true }).click();
  const file = await wait;
  return JSON.parse(await readFile((await file.path())!, 'utf8'));
}

test('salva STEP, stampo, pressa, vite, ricetta e prova; riapre senza rifare il Wizard', async ({ page }) => {
  await completeWizard(page);
  await page.getByRole('link', { name: 'Vai a Difetti' }).click();
  await page.getByRole('button', { name: 'Bruciature', exact: true }).click();
  const log = page.getByRole('region', { name: 'Registro delle prove' });
  await log.getByLabel('Modifica provata').fill('Controllo della zona vicino all’attacco');
  await log.getByLabel('Esito in pressa').selectOption('FAILED');
  await log.getByRole('button', { name: 'Salva esito' }).click();
  await expect(log.getByText('Controllo della zona vicino all’attacco', { exact: false })).toBeVisible();

  await page.getByRole('link', { name: 'Parametri', exact: true }).click();
  await save(page, 'Frutto · turno mattina');
  const first = await downloadRecipe(page, 'Scarica ricetta salvata', 'ricetta-salvata.json');
  expect(first).toMatchObject({
    meta: { projectName: 'Frutto · turno mattina' },
    input: { cad: { fileName: 'Frutto (1).stp' }, mold: { cavityCount: 4, feedSystem: 'cold', runnerVolumeCm3: 2 } },
    press: { id: 'arburg-370-u', screwDiameter_mm: 22 },
    material: { id: 'pp' },
    output: { shotVolumeCm3: 19.307248 },
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Esporta ricetta' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Disegni', exact: true }).click();
  await page.getByRole('button', { name: 'Riapri Frutto · turno mattina' }).click();
  await expect(page.getByRole('region', { name: 'Stampata aperta' })).toBeVisible();
  await expect(page.getByText('19,307248 cm³', { exact: true })).toBeVisible();
  await expect(page.getByText(/Arburg 370 U · Vite Ø 22 mm · PP/)).toBeVisible();
  const current = await downloadRecipe(page, 'Esporta ricetta', 'recipe.json');
  expect(current.output).toEqual(first.output);
  expect(current.meta.recipeFingerprint).toBe(first.meta.recipeFingerprint);
  expect(await downloadRecipe(page, 'Scarica ricetta salvata', 'ricetta-salvata.json')).toEqual(first);

  await page.getByRole('link', { name: 'Difetti e prove (1)', exact: true }).click();
  await page.getByRole('button', { name: 'Bruciature', exact: true }).click();
  await expect(log.getByText('Controllo della zona vicino all’attacco', { exact: false })).toBeVisible();

  // A fresh run using the very same CAD must not inherit the previous history.
  await page.getByRole('link', { name: 'Disegni', exact: true }).click();
  await page.getByRole('button', { name: 'Apri come nuova stampata' }).click();
  await expect(page.getByText('4.326812032516769', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Difetti', exact: true }).click();
  await page.getByRole('button', { name: 'Bruciature', exact: true }).click();
  await expect(log.getByText('Controllo della zona vicino all’attacco', { exact: false })).toHaveCount(0);
  await log.getByRole('checkbox', { name: 'Mostra anche le prove delle altre stampate per questo difetto' }).check();
  await expect(log.getByText('Controllo della zona vicino all’attacco', { exact: false })).toBeVisible();
})

test('CAD mancante: non cambia la stampata corrente e lascia disponibile la ricetta archiviata', async ({ page }) => {
  await completeWizard(page);
  await save(page, 'Frutto da conservare');
  await page.evaluate(async () => {
    const { getState } = (await import('/src/stores/drawingStore.ts')).useDrawingStore;
    const { deleteDrawingFile } = await import('/src/services/db.ts');
    await deleteDrawingFile(getState().activeDrawingId!);
  });
  await page.getByRole('link', { name: 'Disegni', exact: true }).click();
  await page.getByRole('button', { name: 'Riapri Frutto da conservare' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /disegno originale manca/ })).toBeVisible();
  const archived = await downloadRecipe(page, 'Scarica ricetta salvata', 'ricetta-salvata.json');
  expect(archived.output.shotVolumeCm3).toBe(19.307248);
  await page.getByRole('link', { name: 'Parametri', exact: true }).click();
  await expect(page.getByText('19,307248 cm³', { exact: true })).toBeVisible();
})

test('migrazione archivio: mantiene il CAD salvato nella versione precedente', async ({ page }) => {
  await page.goto('/#/wizard');
  const cad = await readFile(path.resolve(process.cwd(), 'public', 'sample-drawings', 'Frutto (1).stp'));
  await page.evaluate(async data => {
    const file = new Blob([new Uint8Array(data)]);
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('appdb', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('drawings', { keyPath: 'id' });
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('drawings', 'readwrite');
        tx.objectStore('drawings').add({ id: 'legacy-cad', blob: file, type: 'application/octet-stream' });
        tx.onerror = () => reject(tx.error);
        tx.oncomplete = () => { open.result.close(); resolve(); };
      };
    });
    localStorage.setItem('app:drawings', JSON.stringify([{ id: 'legacy-cad', name: 'precedente.stp' }]));
  }, Array.from(cad));
  await page.getByRole('link', { name: 'Disegni', exact: true }).click();
  await expect(page.getByText(/Nessuna stampata salvata/)).toBeVisible();
  await page.getByRole('button', { name: 'Apri come nuova stampata' }).click();
  await expect(page.getByText('4.326812032516769', { exact: true })).toBeVisible();
})

test('salvare una seconda configurazione non sovrascrive la prima e ripristina gli attacchi', async ({ page }) => {
  await completeWizard(page)
  const simulation = page.getByRole('region', { name: 'Simulazione riempimento 3D' })
  await simulation.getByRole('button', { name: 'Aggiungi punto iniezione' }).click()
  const canvas = simulation.locator('canvas')
  const box = (await canvas.boundingBox())!
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } })
  await expect(simulation.getByText('G1 selezionato')).toBeVisible()
  await save(page, 'Frutto v1')
  // Revisit the mold stage without changing the drawing.
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Indietro', exact: true }).first().click()
  await page.getByRole('button', { name: '2', exact: true }).click()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Avanti', exact: true }).click()
  await expect(page.getByText('10,653624 cm³', { exact: true })).toBeVisible()
  await save(page, 'Frutto v2')

  await page.reload()
  await page.getByRole('link', { name: 'Disegni', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Riapri Frutto v2' })).toBeVisible()
  await page.getByRole('button', { name: 'Riapri Frutto v1' }).click()
  await expect(page.getByText('19,307248 cm³', { exact: true })).toBeVisible()
  const savedGate = await page.evaluate(async () => (await import('/src/stores/drawingStore.ts')).useDrawingStore.getState().selectedGateId)
  expect(savedGate).toBe('G1')
  await page.getByRole('link', { name: 'Disegni', exact: true }).click()
  await page.getByRole('button', { name: 'Riapri Frutto v2' }).click()
  await expect(page.getByText('10,653624 cm³', { exact: true })).toBeVisible()
})
