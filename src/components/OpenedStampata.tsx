import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDrawingStore } from '@/stores/drawingStore'
import { useParametriStore } from '@/stores/parametriStore'
import { useStampataStore } from '@/stores/stampataStore'
import { readStampataTrials } from '@/services/stampataArchive'
import ObserveProcessLoad from './ObserveProcessLoad'
import { downloadSavedRecipe } from './SavedStampate'

export default function OpenedStampata() {
  const id = useDrawingStore(s => s.stampataId)
  const status = useDrawingStore(s => s.conversionStatus)
  const message = useDrawingStore(s => s.conversionMessage)
  const currentRecipe = useParametriStore(s => s.recipeSnapshot)
  const gates = useDrawingStore(s => s.gates)
  const opened = useStampataStore(s => s.opened)
  const [trialCount, setTrialCount] = useState<number | null>(null)
  const saved = opened?.stampataId === id ? opened : null
  useEffect(() => {
    if (!id) { setTrialCount(null); return }
    try { setTrialCount(readStampataTrials(id).length) } catch { setTrialCount(null) }
  }, [id, saved?.id])
  if (!saved) return null

  const moldChanged = Object.entries(saved.recipe.input.mold).some(([field, value]) => currentRecipe?.input?.mold?.[field] !== value)
  const setupChanged = currentRecipe && (moldChanged ||
    currentRecipe.press?.id !== saved.recipe.press.id ||
    currentRecipe.press?.screwDiameter_mm !== saved.recipe.press.screwDiameter_mm ||
    currentRecipe.material?.id !== saved.recipe.material.id ||
    JSON.stringify(gates) !== JSON.stringify(saved.gates))

  return <section className="fm-card mb-4 space-y-2 p-4" aria-label="Stampata aperta">
    <h2 className="text-xl font-semibold">Stampata: {saved.name}</h2>
    <p className="text-sm">Ricetta archiviata il {new Date(saved.savedAtISO).toLocaleString('it-IT')}. I calcoli correnti usano il motore installato; la copia salvata non cambia.</p>
    {setupChanged && <p className="text-sm text-amber-900">Configurazione modificata dopo il salvataggio. La versione archiviata è rimasta invariata.</p>}
    {status === 'converting'  && <p role="status">Sto riaprendo il disegno salvato…</p>}
    {status === 'error' && <p role="alert" className="text-red-700">{message ?? 'Impossibile riaprire il disegno.'}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="fm-action" onClick={() => downloadSavedRecipe(saved)}>Scarica ricetta salvata</button>
      <Link to="/difetti" className="fm-action">{trialCount === null ? 'Apri Difetti' : `Difetti e prove (${trialCount})`}</Link>
    </div>
    {setupChanged
      ? <p className="text-sm">Per registrare un confronto con la nuova configurazione, salvala come nuova versione.</p>
      : <ObserveProcessLoad key={saved.id} revisionId={saved.id} snapshot={saved.recipe} />}
  </section>
}
