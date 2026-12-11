import { test, expect, type Page } from '@playwright/test';
import path from 'path';

async function completeWizard(page: Page) {
  const stepPath = path.resolve(process.cwd(), 'public', 'sample-drawings', 'Frutto (1).stp');

  await page.goto('/#/wizard');

  const fileInput = page.locator('input[type="file"]');
  await expect(fileInput, 'Il Wizard deve esporre il campo per caricare il disegno').toHaveCount(1);
  await fileInput.setInputFiles(stepPath);

  await expect(page.getByText('4.326812032516769', { exact: true })).toBeVisible();
  await expect(page.getByText('7.040000152587891', { exact: true })).toBeVisible();
  await expect(page.getByText(/17\.600000381469727 x 40 x 27\.90000057220459 mm/)).toBeVisible();

  await page.getByRole('button', { name: 'Avanti', exact: true }).click();
  await page.getByRole('button', { name: '4', exact: true }).click();
  await page.getByRole('combobox').selectOption('cold');
  await page.getByRole('spinbutton', { name: 'Volume materozza/canali per stampata (cm³)' }).fill('2');
  await page.getByRole('spinbutton', { name: 'Area proiettata canali (cm²)' }).fill('1');
  await page.getByRole('button', { name: 'Avanti', exact: true }).click();

  const pressSelectors = page.getByRole('combobox');
  await pressSelectors.nth(0).selectOption({ label: 'ARBURG' });
  await pressSelectors.nth(1).selectOption({ label: 'Arburg 370 U' });
  await pressSelectors.nth(2).selectOption({ label: '22 mm' });
  await page.getByRole('button', { name: 'Avanti', exact: true }).click();

  await page.getByRole('button', { name: /PP \(Polipropilene\)/ }).click();
  await page.getByRole('button', { name: 'Avanti', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Parametri calcolati' })).toBeVisible();
  await expect(page.getByText('Volume stimato della stampata')).toBeVisible();
  await expect(page.getByText('19,307248 cm³', { exact: true })).toBeVisible();
  await expect(page.getByText('18,874567 cm³ iniettati', { exact: true })).toBeVisible();
}

test('STEP reale, ricetta iniziale e prova correttiva da Difetti', async ({ page }) => {
  await completeWizard(page);
  await page.getByRole('link', { name: 'Difetti', exact: true }).click();
  await page.getByRole('button', { name: 'Bruciature', exact: true }).click();
  await expect(page.getByText('Ready', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Segna il punto sul pezzo', exact: true }).click();
  const modelCanvas = page.locator('canvas');
  await expect(modelCanvas).toHaveCount(1);
  const bounds = await modelCanvas.boundingBox();
  if (!bounds) throw new Error('Modello 3D privo di area cliccabile');
  const removePoint = page.getByRole('button', { name: 'Rimuovi punto', exact: true });
  // Sample around the view target, which can fall in a hole in the STEP part.
  for (const [x, y] of [[0.5, 0.5], [0.45, 0.5], [0.55, 0.5], [0.5, 0.4], [0.5, 0.6]]) {
    await modelCanvas.click({ position: { x: bounds.width * x, y: bounds.height * y } });
    if (await removePoint.isVisible()) break;
  }
  await expect(removePoint).toBeVisible();
  const burnLog = page.getByRole('region', { name: 'Registro delle prove' });
  await burnLog.getByLabel('Modifica provata').fill('Controllo locale');
  await burnLog.getByLabel('Esito in pressa').selectOption('FAILED');
  await burnLog.getByRole('button', { name: 'Salva esito' }).click();
  await burnLog.getByText('Osservazioni al momento della prova', { exact: true }).click();
  await expect(burnLog.getByText(/Punto sul modello/)).toBeVisible();

  await page.getByRole('button', { name: 'Bava / sormonto', exact: true }).click();
  await expect(removePoint).toHaveCount(0);
  const diagnosis = page.getByRole('region', { name: 'Diagnosi guidata' });
  await diagnosis.getByRole('combobox', { name: 'Dove compare la bava?' }).selectOption('distributed');
  await diagnosis.getByRole('combobox', { name: 'Quando compare la bava?' }).selectOption('hold');
  await diagnosis.getByRole('combobox', { name: 'Sono stati riscontrati danni o sporco sulle battute?' }).selectOption('no');
  await diagnosis.getByLabel('Pressione attuale (bar)').fill('600');
  await diagnosis.getByLabel('Minimo validato (bar)').fill('580');
  await diagnosis.getByLabel('Massimo validato (bar)').fill('650');
  await expect(diagnosis.getByText('600 → 580 bar', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ricetta iniziale' })).toBeVisible();
  await page.getByRole('button', { name: 'Affossamenti', exact: true }).click();
  await expect(diagnosis.getByText('600 → 580 bar', { exact: false })).toHaveCount(0);
  await diagnosis.getByRole('combobox', { name: /in corrispondenza di nervature/ }).selectOption('yes');
  await diagnosis.getByRole('combobox', { name: /il peso del pezzo aumenta ancora/ }).selectOption('yes');
  await diagnosis.getByRole('combobox', { name: /raffreddata male/ }).selectOption('no');
  await diagnosis.getByLabel('Tempo attuale (s)').fill('3');
  await diagnosis.getByLabel('Minimo validato (s)').fill('2.5');
  await diagnosis.getByLabel('Massimo validato (s)').fill('3.15');
  await expect(diagnosis.getByText('3 → 3.15 s', { exact: false })).toBeVisible();
  const log = page.getByRole('region', { name: 'Registro delle prove' });
  await log.getByRole('checkbox', { name: /Ho provato la modifica proposta/ }).check();
  await log.getByLabel('Esito in pressa').selectOption('FAILED');
  await log.getByLabel('Note sulla prova').fill('Nota riferita alla prima proposta');
  await diagnosis.getByLabel('Massimo validato (s)').fill('3.2');
  await expect(diagnosis.getByText('3 → 3.2 s', { exact: false })).toBeVisible();
  await log.getByRole('checkbox', { name: /Ho provato la modifica proposta/ }).check();
  await expect(log.getByLabel('Esito in pressa')).toHaveValue('');
  await expect(log.getByLabel('Note sulla prova')).toHaveValue('');
  await expect(log.getByRole('button', { name: 'Salva esito' })).toBeDisabled();

  await diagnosis.getByLabel('Massimo validato (s)').fill('3.15');
  await log.getByRole('checkbox', { name: /Ho provato la modifica proposta/ }).check();
  await log.getByLabel('Esito in pressa').selectOption('PARTIAL_SUCCESS');
  await log.getByRole('button', { name: 'Salva esito' }).click();
  await expect(log.getByText(/Migliorato.*Tempo di mantenimento 3 → 3,15 s/)).toBeVisible();
  const savedTrial = await page.evaluate(() => JSON.parse(localStorage.getItem('fm:defect-outcomes') ?? '[]')[0]?.metadata?.appliedTrial);
  expect(savedTrial).toMatchObject({ before: 3, after: 3.15, unit: 's' });
  await log.getByText('Osservazioni al momento della prova', { exact: true }).click();
  await expect(log.getByText('Disegno · Frutto (1).stp')).toBeVisible();
  await expect(log.getByText(/in corrispondenza di nervature.*Sì/)).toBeVisible();


  await diagnosis.getByRole('combobox', { name: /il peso del pezzo aumenta ancora/ }).selectOption('no');
  await expect(diagnosis.getByText(/il peso risulta già stabile/)).toBeVisible();
  await diagnosis.getByRole('combobox', { name: /il peso del pezzo aumenta ancora/ }).selectOption('yes');
  await expect(diagnosis.getByLabel('Tempo attuale (s)')).toHaveValue('');
  await expect(diagnosis.getByText('3 → 3.15 s', { exact: false })).toHaveCount(0);
});

test.describe('Wizard su viewport iPhone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('la ricetta resta leggibile e i comandi sono raggiungibili', async ({ page }) => {
    await completeWizard(page);

    const recipe = page.getByRole('region', { name: 'Ricetta iniziale operatore' });
    const exportButton = recipe.getByRole('button', { name: 'Esporta ricetta' });
    await exportButton.scrollIntoViewIfNeeded();
    await expect(exportButton).toBeInViewport();
    await expect(recipe.getByRole('heading', { name: 'Configurazione stampo' })).toBeVisible();

    const workspace = page.getByRole('main');
    await expect.poll(() => workspace.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  });
});

test('export coerente con dose, stampo e pressa; nessuna ricetta orfana dopo ricarica', async ({ page }) => {
  await completeWizard(page);
  await page.getByRole('link', { name: 'Parametri', exact: true }).click();
  const gotJson = page.waitForEvent('download', { predicate: download => download.suggestedFilename() === 'recipe.json' });
  await page.getByRole('button', { name: 'Esporta ricetta' }).click();
  const json = await gotJson;
  const { readFile } = await import('node:fs/promises');
  const data = JSON.parse(await readFile((await json.path())!, 'utf8'));
  expect(data.meta.recipeFingerprint).toMatch(/^[a-f0-9]{64}$/);
  expect(data.input.mold).toMatchObject({ cavityCount: 4, feedSystem: 'cold', runnerVolumeCm3: 2 });
  expect(data.press).toMatchObject({ id: 'arburg-370-u', screwDiameter_mm: 22 });
  expect(data.output.shotVolumeCm3).toBe(19.307248);
  expect(data.output.times.injectionMs).toBe(data.output.switchoverMs);
  // A legacy result alone is intentionally ignored on refresh.
  await page.evaluate(output => localStorage.setItem('fm:lastCalcResult', JSON.stringify(output)), data.output);
  await page.reload();
  await expect(page.getByText('Nessun calcolo per la stampata corrente.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Esporta ricetta' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Disegni', exact: true }).click();
  await expect(page.getByText('Frutto (1).stp', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Apri come nuova stampata' }).click();
  await expect(page.getByText('4.326812032516769', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Avanti', exact: true }).click();
  await expect(page.getByRole('combobox')).toHaveValue('unknown');
  await expect(page.getByText(/1 cavità è il valore iniziale/)).toBeVisible();
});

test('nuovo disegno azzera configurazione; cambio marca richiede una nuova pressa', async ({page}) => {
  await completeWizard(page);
  await page.getByRole('button',{name:'Indietro',exact:true}).first().click();
  await page.getByRole('button',{name:'Indietro',exact:true}).first().click();
  const selectors=page.getByRole('combobox');
  await expect(selectors.nth(0)).toHaveValue('arburg');
  await selectors.nth(0).selectOption({label:'ENGEL'});
  await expect(selectors.nth(1)).toHaveValue('');
  await expect(page.getByRole('button',{name:'Avanti',exact:true})).toBeDisabled();
  await page.getByRole('link',{name:'Parametri',exact:true}).click();
  await expect(page.getByRole('button',{name:'Esporta ricetta'})).toHaveCount(0);
  await page.getByRole('link',{name:'Configura stampata',exact:true}).click();
  const source = path.resolve('public','sample-drawings','Frutto (1).stp');
  const {readFile} = await import('node:fs/promises');
  await page.locator('input[type=file]').setInputFiles({name:'nuova-revisione.stp',mimeType:'application/octet-stream',buffer:await readFile(source)});
  await expect(page.getByText('4.326812032516769', {exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Avanti',exact:true}).click();
  await expect(page.getByRole('combobox')).toHaveValue('unknown');
  await expect(page.getByText(/1 cavità è il valore iniziale/)).toBeVisible();
});

function glbCube() {
  // Cube encoded in metres; node scaling changes the model to 20 x 20 x 20 mm.
  const positions = new Float32Array([0,0,0,.01,0,0,.01,.01,0,0,.01,0,0,0,.01,.01,0,.01,.01,.01,.01,0,.01,.01]);
  const indices = new Uint16Array([0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,3,7,6,3,6,2,0,4,7,0,7,3,1,2,6,1,6,5]);
  const bin = Buffer.concat([Buffer.from(positions.buffer),Buffer.from(indices.buffer)]);
  const json = JSON.stringify({
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,scale:[2,2,2]}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}], buffers:[{byteLength:bin.length}],
    bufferViews:[{buffer:0,byteLength:positions.byteLength,target:34962},{buffer:0,byteOffset:positions.byteLength,byteLength:indices.byteLength,target:34963}],
    accessors:[{bufferView:0,componentType:5126,count:8,type:'VEC3',min:[0,0,0],max:[.01,.01,.01]},{bufferView:1,componentType:5123,count:36,type:'SCALAR',min:[0],max:[7]}],
  });
  const doc = Buffer.from(json.padEnd(Math.ceil(json.length/4)*4));
  const header = Buffer.alloc(20); header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);
  header.writeUInt32LE(doc.length+bin.length+28,8);header.writeUInt32LE(doc.length,12);header.writeUInt32LE(0x4e4f534a,16);
  const chunk=Buffer.alloc(8);chunk.writeUInt32LE(bin.length,0);chunk.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([header,doc,chunk,bin]);
}
test('GLB di 20 mm: applica scala dei nodi e restituisce 8 cm³', async ({page}) => {
  await page.goto('/#/wizard');
  const input = page.locator('input[type=file]');
  await expect(input).toHaveAttribute('accept', /iges/);
  await input.setInputFiles({name:'cubo-20mm.glb',mimeType:'model/gltf-binary',buffer:glbCube()});
  await expect(page.getByText('Ready',{exact:true})).toBeVisible();
  const value = await page.getByText('Volume (cm³)',{exact:true}).locator('xpath=..').locator('div').last().textContent();
  expect(Number(value)).toBeCloseTo(8,5);
  await expect(page.getByRole('button',{name:'Avanti',exact:true})).toBeEnabled();
  await input.setInputFiles({name:'incompleto.glb',mimeType:'model/gltf-binary',buffer:Buffer.from('incompleto')});
  await expect(page.getByText('File GLB incompleto.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Avanti',exact:true})).toBeDisabled();
});
