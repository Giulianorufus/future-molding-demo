import { create } from 'zustand'
import { useDrawingStore, getRecipeDrawingKey } from './drawingStore'
import { useMaterialStore } from './materialStore'
import { usePressStore } from './pressStore'
import { useParametriStore } from './parametriStore'
import { hashDrawing } from '@/engine/integrity'
import { getDrawingBlob } from '@/services/db'
import { parseStampata, saveStampataRecord, type SavedStampata } from '@/services/stampataArchive'
import { startCadPipeline } from '@/cad/cadPipeline'

export const useStampataStore = create<{ opened: SavedStampata | null }>(() => ({ opened: null }))

export function canSaveStampata(
  drawing: ReturnType<typeof useDrawingStore.getState>,
  parameters: ReturnType<typeof useParametriStore.getState>,
): boolean {
  return Boolean(drawing.activeDrawingId && drawing.stampataId && drawing.geometryHash &&
    drawing.conversionStatus === 'ready' && !parameters.loading && !parameters.error &&
    parameters.lastInput?.drawingKey === getRecipeDrawingKey(drawing) &&
    parameters.recipeSnapshot?.input?.cad?.geometryHash === drawing.geometryHash)
}

export async function saveCurrentStampata(name: string) {
  const drawing = useDrawingStore.getState()
  const parameters = useParametriStore.getState()
  if (!canSaveStampata(drawing, parameters) || !parameters.recipeSnapshot || !drawing.activeDrawingId || !drawing.stampataId) {
    throw new Error('Aspetta il calcolo della ricetta e riprova.')
  }

  const entry = parseStampata({
    version: 1,
    id: crypto.randomUUID(),
    stampataId: drawing.stampataId,
    name,
    savedAtISO: new Date().toISOString(),
    drawingId: drawing.activeDrawingId,
    gates: drawing.gates,
    selectedGateId: drawing.selectedGateId,
    recipe: { ...parameters.recipeSnapshot, meta: { ...parameters.recipeSnapshot.meta, projectName: name.trim() } },
  })
  // Original drawings are immutable blobs. Do not write an entry pointing at a missing CAD.
  const source = await getDrawingBlob(entry.drawingId)
  if (!source || await hashDrawing(source.blob) !== entry.recipe.input.cad.geometryHash) {
    throw new Error('Il disegno originale non è più disponibile o è diverso. Ricaricalo prima di salvare.')
  }
  const saved = await saveStampataRecord(entry)
  if (useDrawingStore.getState().stampataId === saved.stampataId) useStampataStore.setState({ opened: saved })
  return saved
}

let openRevision = 0
export async function openSavedStampata(raw: SavedStampata) {
  const revision = ++openRevision
  const previousConversion = useDrawingStore.getState().conversionId
  const saved = parseStampata(raw)
  const { recipe } = saved
  const source = await getDrawingBlob(saved.drawingId)
  if (!source || await hashDrawing(source.blob) !== recipe.input.cad.geometryHash) {
    throw new Error('Il disegno originale manca o è diverso. La stampata corrente non è stata cambiata.')
  }
  const press = usePressStore.getState()
  const material = useMaterialStore.getState()
  if (!press.catalog[recipe.press.id]?.screwDiameters.includes(recipe.press.screwDiameter_mm)) {
    throw new Error('Pressa o vite salvata non disponibile nel catalogo corrente. La ricetta salvata resta scaricabile.')
  }
  if (!material.catalog[recipe.material.id]) {
    throw new Error('Il materiale salvato non è disponibile nel catalogo corrente. La ricetta salvata resta scaricabile.')
  }
  if (revision !== openRevision || useDrawingStore.getState().conversionId !== previousConversion) return false

  const file = new File([source.blob], recipe.input.cad.fileName, { type: source.type })
  const conversion = startCadPipeline(file, saved.drawingId, {
    stampataId: saved.stampataId,
    verifiedGeometryHash: recipe.input.cad.geometryHash,
  })
  const drawing = useDrawingStore.getState()
  const { mold } = recipe.input
  drawing.setResult({
    cavityCount: mold.cavityCount, cavityCountConfirmed: mold.cavityCountConfirmed,
    feedSystem: mold.feedSystem, runnerVolumeCm3: mold.runnerVolumeCm3,
    runnerProjectedAreaCm2: mold.runnerProjectedAreaCm2,
    moldFootprintXmm: mold.footprintXmm, moldFootprintYmm: mold.footprintYmm,
    moldHeightMm: mold.heightMm, requiredOpeningMm: mold.requiredOpeningMm,
  })
  for (const gate of saved.gates) drawing.addGate(gate)
  drawing.selectGate(saved.selectedGateId)
  press.selectPress(recipe.press.id)
  press.selectScrewDiameter(recipe.press.screwDiameter_mm)
  material.selectMaterial(recipe.material.id)
  useStampataStore.setState({ opened: saved })
  await conversion
  return revision === openRevision && drawing.conversionId === useDrawingStore.getState().conversionId
}
