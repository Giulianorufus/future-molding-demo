import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

async function openMesh(page: Page, name: string) {
  const buffer = await readFile(path.resolve(process.cwd(), 'tests/fixtures/Frutto (1).glb'))
  await page.goto('/#/disegni')
  await page.getByTestId('drawings-upload').setInputFiles({ name, mimeType: 'model/gltf-binary', buffer })
  await expect(page).toHaveURL(/wizard/, { timeout: 30000 })
  await page.getByRole('link', { name: 'Difetti', exact: true }).click()
  await page.getByRole('button', { name: 'Diagnosi contestuale sulla mesh' }).click()
  await page.getByText('Bruciature / Effetto diesel').click()
  const context = page.getByLabel('Contesto diagnostico')
  await expect(context).not.toContainText('non identificato')
  return context.getByText(/^Disegno:/).innerText()
}

for (const viewport of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test.describe(viewport.name, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: viewport.name === 'mobile',
      hasTouch: viewport.name === 'mobile',
    })
    test('pin raycast, gesti e diagnosi', async ({ page }, testInfo) => {
      const first = await openMesh(page, 'demo-a.glb')
      await expect(page.getByText(/Posizione: il pin viene creato solo toccando\/cliccando una mesh/)).toBeVisible()
      await page.getByRole('button', { name: 'Segna difetto' }).click()
      const canvas = page.locator('canvas').last()
      await expect(page.getByText(/Tocca la superficie del pezzo/)).toBeVisible()
      await expect(page.getByText('Ready')).toBeVisible({ timeout: 15000 })

      await canvas.scrollIntoViewIfNeeded()
      await page.screenshot({ path: testInfo.outputPath('mesh.png') })
      const box = await canvas.boundingBox()
      expect(box).not.toBeNull()
      const tap = async (x: number, y: number) => {
        if (viewport.name === 'mobile') await page.touchscreen.tap(x, y)
        else await page.mouse.click(x, y)
      }
      if (viewport.name === 'mobile') {
        await canvas.dispatchEvent('pointerdown', { pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: box!.x + box!.width / 2, clientY: box!.y + box!.height / 2, button: 0, buttons: 1 })
        await canvas.dispatchEvent('pointerdown', { pointerId: 12, pointerType: 'touch', isPrimary: false, clientX: box!.x + box!.width / 2 + 8, clientY: box!.y + box!.height / 2, button: 0, buttons: 1 })
        await canvas.dispatchEvent('pointerup', { pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: box!.x + box!.width / 2, clientY: box!.y + box!.height / 2, button: 0, buttons: 0 })
        await canvas.dispatchEvent('pointerup', { pointerId: 12, pointerType: 'touch', isPrimary: false, clientX: box!.x + box!.width / 2 + 8, clientY: box!.y + box!.height / 2, button: 0, buttons: 0 })
        await expect(page.getByRole('button', { name: /Pin \d+ · gravità \d · mesh/ })).toHaveCount(0)
      }
      await tap(box!.x + box!.width / 2, box!.y + box!.height / 2)
      await expect(page.getByRole('button', { name: /Pin 1 · gravità 2 · mesh/ })).toBeVisible()
      await expect(page.getByText(/ipotesi stimata/i).first()).toBeVisible()
      await expect(page.getByText(/Limite per materiale:/).first()).toBeVisible()

      const pinCount = page.getByRole('button', { name: /Pin \d+ · gravità \d · mesh/ })
      await expect(pinCount).toHaveCount(1)
      const positionBeforeRotate = await pinCount.innerText()
      if (viewport.name === 'mobile') {
        await canvas.dispatchEvent('pointerdown', { pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: box!.x + box!.width / 2, clientY: box!.y + box!.height / 2, button: 0, buttons: 1 })
        await canvas.dispatchEvent('pointermove', { pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: box!.x + box!.width / 2 + 45, clientY: box!.y + box!.height / 2 + 18, button: 0, buttons: 1 })
        await canvas.dispatchEvent('pointerup', { pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: box!.x + box!.width / 2 + 45, clientY: box!.y + box!.height / 2 + 18, button: 0, buttons: 0 })
      } else {
        await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
        await page.mouse.down()
        await page.mouse.move(box!.x + box!.width / 2 + 45, box!.y + box!.height / 2 + 18, { steps: 5 })
        await page.mouse.up()
      }
      await expect(pinCount).toHaveCount(1)
      await expect(pinCount).toHaveText(positionBeforeRotate)

      await page.getByRole('button', { name: 'Segna difetto' }).click()
      await tap(box!.x + 2, box!.y + 2)
      await expect(pinCount).toHaveCount(1)
      await page.getByRole('button', { name: 'Annulla posizionamento' }).click()

      const endFillQuestion = page.getByLabel(/^La macchia è nera e localizzata/)
      await endFillQuestion.selectOption('yes')
      await expect(page.getByText(/Riscontro dichiarato dall’operatore/)).toBeVisible()
      await expect(page.getByRole('status').filter({ hasText: 'Chiarimento richiesto' })).toHaveCount(0)
      await page.getByLabel(/^Le tracce sono striature da marrone/).selectOption('yes')
      await expect(page.getByRole('status').filter({ hasText: 'indica se riguardano zone o segni diversi' })).toBeVisible()
      await expect(page.getByText(/Riscontro dichiarato dall’operatore/).first()).toBeVisible()
      await page.getByLabel(/^Le tracce sono striature da marrone/).selectOption('unknown')
      await expect(page.getByRole('status').filter({ hasText: 'Chiarimento richiesto' })).toHaveCount(0)

      const second = await openMesh(page, 'demo-b.glb')
      expect(second).not.toBe(first)
      await page.getByRole('button', { name: 'Segna difetto' }).click()
      const nextCanvas = page.locator('canvas').last()
      await expect(page.getByText('Ready')).toBeVisible({ timeout: 15000 })
      await nextCanvas.scrollIntoViewIfNeeded()
      const nextBox = await nextCanvas.boundingBox()
      expect(nextBox).not.toBeNull()
      await tap(nextBox!.x + nextBox!.width / 2, nextBox!.y + nextBox!.height / 2)
      await expect(page.getByRole('button', { name: /Pin 1 · gravità 2 · mesh/ })).toBeVisible()
      await expect(page.getByLabel(/^La macchia è nera e localizzata/)).toHaveValue('unknown')

      await page.getByLabel('Gravità dopo l’intervento').selectOption('0')
      await page.getByLabel('Intervento effettivamente provato').fill('Verificato il pezzo: difetto assente dopo la prova.')
      await page.getByRole('button', { name: 'Registra valutazione' }).click()
      await expect(page.getByText(/Gravità 2 → 0: Verificato il pezzo/)).toBeVisible()
      await expect(page.getByText(/non è apprendimento automatico/)).toBeVisible()

      await page.getByLabel('Cerca difetti').fill('piegature')
      await page.getByText('Piegature / Fold marks').first().click()
      await expect(page.getByText(/senza riscontro/).first()).toBeVisible()
      await expect(page.getByLabel('Contesto diagnostico')).toContainText('Fronte ripiegato o linea sovrapposta')
      await page.getByRole('button', { name: 'Segna difetto' }).click()
      const incompleteCanvas = page.locator('canvas').last()
      await expect(page.getByText('Ready')).toBeVisible({ timeout: 15000 })
      await incompleteCanvas.scrollIntoViewIfNeeded()
      const incompleteBox = await incompleteCanvas.boundingBox()
      expect(incompleteBox).not.toBeNull()
      await tap(incompleteBox!.x + incompleteBox!.width / 2, incompleteBox!.y + incompleteBox!.height / 2)
      await expect(page.getByRole('button', { name: /Pin 1 · gravità 2 · mesh/ })).toBeVisible()
      await expect(page.getByText(/Piegature \/ Fold marks: scheda non verificata/)).toBeVisible()
      await expect(page.getByText(/Scheda incompleta: le risposte vengono registrate/)).toBeVisible()
      await expect(page.getByText(/Non so.*Se il controllo conferma/i)).toHaveCount(0)
      await expect(page.getByText(/Aumenta la velocità|Riduci la velocità/)).toHaveCount(0)

      await page.getByLabel('Cerca difetti').fill('jetting')
      await page.getByText('Jetting', { exact: false }).first().click()
      await expect(page.getByText(/Posizione o forma del gate non adatte/)).toBeVisible()
      await expect(page.getByText(/materiale: Nessun limite per materiale indicato dalla fonte/).first()).toBeVisible()
      await expect(page.getByText(/Scheda incompleta: le risposte vengono registrate/)).toHaveCount(0)

      await page.getByLabel('Cerca difetti').fill('delaminazione')
      await page.getByText('Delaminazione', { exact: false }).first().click()
      await expect(page.getByText(/Shear eccessivo nel melt relativamente freddo/)).toBeVisible()
      await expect(page.getByText(/seleziona il materiale per verificarne l.applicabilità/).first()).toBeVisible()
      await expect(page.getByText(/Altre fonti: Mold-Masters/).first()).toBeVisible()
      await expect(page.getByText(/Scheda incompleta: le risposte vengono registrate/)).toHaveCount(0)
    })
  })
}
