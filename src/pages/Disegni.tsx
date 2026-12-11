import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CAD_ACCEPT, useDrawingUpload } from '@/hooks/useDrawingUpload'
import { loadDrawings } from '@/services/storage'
import { useDrawingStore } from '@/stores/drawingStore'
import { openSavedStampata } from '@/stores/stampataStore'
import type { SavedStampata } from '@/services/stampataArchive'
import SavedStampate from '@/components/SavedStampate'

export default function DisegniPage() {
  const nav = useNavigate()
  const [drawings, setDrawings] = useState(loadDrawings)
  const { handleUpload, openDrawing, isUploading } = useDrawingUpload()
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState('')
  async function reopen(entry: SavedStampata) {
    setOpenError('')
    setOpening(true)
    try {
      if (await openSavedStampata(entry)) nav('/parametri')
    } catch (reason) {
      setOpenError(reason instanceof Error ? reason.message : 'Impossibile aprire la stampata.')
    } finally { setOpening(false) }
  }
  const active = useDrawingStore(s => s.activeDrawingId)
  return <section className="space-y-4 p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Disegni</h1>
      <button type="button" className="fm-action" onClick={() => nav('/wizard')}>Apri Wizard</button>
    </div>
    <SavedStampate onOpen={reopen} busy={opening || isUploading} />
    {opening && <p role="status">Verifica del disegno salvato…</p>}
    {openError && <p role="alert" className="text-red-700">{openError}</p>}
    <h2 className="text-xl font-semibold">File CAD</h2>
    <label className="block text-sm font-medium">
      Carica file CAD
      <input type="file" data-testid="drawings-upload" accept={CAD_ACCEPT} disabled={opening || isUploading} className="mt-2 block"
        onChange={async event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!file) return
          if (await handleUpload(file)) { setDrawings(loadDrawings()); nav('/wizard') }
        }} />
    </label>
    <div data-testid="drawings-list" className="grid gap-2">
      {drawings.length === 0 && <p>Nessun disegno salvato in questo browser.</p>}
      {drawings.map(d => <div key={d.id} data-testid={`drawing-item-${d.id}`} className="fm-card flex flex-wrap items-center justify-between gap-2 p-3">
        <span className="break-all">{d.name}{active === d.id ? ' · in uso' : ''}</span>
        <button type="button" className="fm-action" disabled={opening || isUploading}
          onClick={async () => { if (await openDrawing(d.id, d.name)) nav('/wizard') }}>Apri come nuova stampata</button>
      </div>)}
    </div>
  </section>
}
