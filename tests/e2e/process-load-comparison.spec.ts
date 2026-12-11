import { test, expect, type Page } from '@playwright/test'
import { completeWizard } from './helpers/wizardFlow'

async function saveStampata(page: Page, name: string) {
  await page.getByRole('button', { name: 'Salva stampata', exact: true }).click()
  await page.getByRole('textbox', { name: 'Nome stampata' }).fill(name)
  await page.getByRole('button', { name: 'Salva nell’archivio' }).click()
  await expect(page.getByRole('status').filter({ hasText: `Stampata «${name}» salvata` })).toBeVisible()
}

test('confronta due serie reali inserite dall’operatore, conserva qualità e limiti del confronto', async ({page}) => {
  await completeWizard(page)
  await page.getByRole('link', { name: 'Parametri', exact: true }).click()
  await saveStampata(page, 'Frutto · controllo carico')
  const pane = page.getByRole('region', {name:'Carico pressa e stampo'})
  async function saveComparison(conforming: string, change: string) {
    await pane.getByRole('button', { name: 'Registra confronto A/B' }).click()
    await pane.getByLabel('Grado e lotto del materiale').fill('PP, lotto di prova')
    await pane.getByLabel('Criterio di idoneità dei pezzi').fill('Quota critica e finitura a disegno')
    await pane.getByLabel('Unica modifica provata').fill(change)
    await pane.getByRole('checkbox', { name: /Stessa pressa/ }).check()
    await pane.getByLabel('Forza di chiusura: dato A e B').selectOption('setpoint')
    await pane.getByLabel('Riferimento del picco di pressione').selectOption('plastic')
    const a = pane.getByRole('group', {name:'Serie A · ricetta attuale'})
    const b = pane.getByRole('group', {name:'Serie B · prova'})
    for (const run of [a, b]) await run.getByLabel('Pezzi controllati').fill('5')
    await a.getByLabel('Pezzi idonei').fill('5')
    await b.getByLabel('Pezzi idonei').fill(conforming)
    await a.getByLabel('Forza di chiusura').fill('300')
    await b.getByLabel('Forza di chiusura').fill('280')
    await a.getByLabel('Picco iniezione (bar)').fill('700')
    await b.getByLabel('Picco iniezione (bar)').fill('700')
    await pane.getByRole('button', {name:'Salva confronto'}).click()
    await expect(pane.getByRole('status').filter({hasText:'Confronto salvato'})).toBeVisible()
  }
  await saveComparison('5', 'Controllo A/B idoneo')
  await expect(pane.getByText('Forza impostata più bassa sui pezzi controllati', {exact:false})).toBeVisible()
  await saveComparison('4', 'Controllo A/B con scarto')
  await expect(pane.getByText('Non tutti i pezzi controllati sono idonei', {exact:false})).toBeVisible()
  await expect(page.getByText('19,307248 cm³', {exact:true})).toBeVisible()

  await page.reload()
  await page.getByRole('link', {name:'Disegni',exact:true}).click()
  await page.getByRole('button', {name:'Riapri Frutto · controllo carico'}).click()
  await expect(pane.getByText('Non tutti i pezzi controllati sono idonei', {exact:false})).toBeVisible()
  await expect(pane.locator('details')).toHaveCount(2)
  await expect(page.getByText('19,307248 cm³', {exact:true})).toBeVisible()
  await saveStampata(page, 'Frutto · nuova versione')
  await expect(pane.getByRole('button', {name:'Registra confronto A/B'})).toBeEnabled()
  await expect(pane.locator('details')).toHaveCount(0)
})
