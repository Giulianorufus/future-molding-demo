import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useDrawingStore } from '@/stores/drawingStore'
import { useParametriStore } from '@/stores/parametriStore'
import { canSaveStampata, saveCurrentStampata, useStampataStore } from '@/stores/stampataStore'

export default function SaveStampata() {
  const drawing = useDrawingStore()
  const parameters = useParametriStore()
  const opened = useStampataStore(s => s.opened)
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedName, setSavedName] = useState('')
  const [error, setError] = useState('')
  const ready = canSaveStampata(drawing, parameters)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ready || saving || !name.trim()) return
    setSaving(true)
    setError('')
    try {
      const saved = await saveCurrentStampata(name)
      setSavedName(saved.name)
      setFormOpen(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Impossibile salvare la stampata.')
    } finally { setSaving(false) }
  }
  return <div className="space-y-2 text-sm">
    {!formOpen && <button type="button" className="fm-action" disabled={!ready} onClick={() => {
      setName(opened?.stampataId === drawing.stampataId && opened ? opened.name : drawing.sourceFileName?.replace(/\.[^.]+$/, '') ?? '')
      setSavedName('')
      setError('')
      setFormOpen(true)
    }}>Salva stampata</button>}
    {formOpen && <form onSubmit={submit} className="space-y-2 rounded-lg border p-3">
      <label className="block font-medium">Nome stampata
        <input required autoFocus type="text" maxLength={100} value={name} onChange={event => setName(event.target.value)}
          className="mt-1 block w-full min-w-0 rounded border p-2" />
      </label>
      <p>Salva una versione locale senza sovrascrivere quelle precedenti.</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="fm-action" disabled={!ready || saving || !name.trim()}>{saving ? 'Salvataggio…' : 'Salva nell’archivio'}</button>
        <button type="button" className="fm-action" disabled={saving} onClick={() => { setFormOpen(false); setError('') }}>Annulla</button>
      </div>
    </form>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {savedName && <p role="status">Stampata «{savedName}» salvata. <Link className="underline" to="/disegni">Apri archivio</Link></p>}
  </div>
}
