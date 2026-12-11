import { useEffect, useState } from 'react'
import { archiveRecipe, listStampate, type SavedStampata } from '@/services/stampataArchive'
import { exportRecipeJson } from '@/engine/recipeExport/exportRecipeJson'
import { downloadBlob } from '@/utils/download'

const date = new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' })
export function downloadSavedRecipe(saved: SavedStampata) {
  downloadBlob('ricetta-salvata.json', new Blob([exportRecipeJson(archiveRecipe(saved))], { type: 'application/json' }))
}

export default function SavedStampate({ onOpen, busy }: { onOpen: (entry: SavedStampata) => Promise<void>; busy: boolean }) {
  const [entries, setEntries] = useState<SavedStampata[] | null>(null)
  const [error, setError] = useState('')
  const [invalidCount, setInvalidCount] = useState(0)
  useEffect(() => {
    let cancelled = false
    listStampate().then(result => {
      if (!cancelled) { setEntries(result.entries); setInvalidCount(result.invalidCount) }
    }).catch(reason => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : 'Archivio non leggibile.')
    })
    return () => { cancelled = true }
  }, [])

  return <section id="stampate" aria-label="Stampate salvate" className="fm-card space-y-3 p-4">
    <h2 className="text-xl font-semibold">Stampate salvate</h2>
    <p className="text-sm">Riapri disegno, stampo, pressa, vite e materiale senza rifare il Wizard. L’archivio è locale a questo browser.</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {invalidCount > 0 && <p role="alert">Stampate non leggibili: {invalidCount}.</p>}
    {!entries && !error && <p role="status">Lettura archivio…</p>}
    {entries?.length === 0 && <p>Nessuna stampata salvata. Apri una ricetta e scegli «Salva stampata».</p>}
    {!!entries?.length && <ul className="grid gap-3">
      {entries.map(entry => <li key={entry.id} className="rounded border border-slate-200 p-3">
        <h3 className="break-all font-semibold">{entry.name}</h3>
        <p className="text-sm">{entry.recipe.input.cad.fileName} · {date.format(new Date(entry.savedAtISO))}</p>
        <p className="text-sm">{entry.recipe.press.model} · vite Ø {entry.recipe.press.screwDiameter_mm} mm · {entry.recipe.material.name} · cavità: {entry.recipe.input.mold.cavityCount}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="fm-action" disabled={busy} onClick={() => void onOpen(entry)}
            aria-label={`Riapri ${entry.name}`}>Riapri stampata</button>
          <button type="button" className="fm-action" onClick={() => downloadSavedRecipe(entry)}>Scarica ricetta salvata</button>
        </div>
      </li>)}
    </ul>}
  </section>
}
