import { useState, type FormEvent } from 'react'
import type { KnowledgeOutcomeSchema } from '@/engine/knowledge/knowledgeOutcome.schema'
import type { CalculationResult } from '@/core/calcEngine'
import { buildOperatorRecipeView } from './operatorRecipe/buildOperatorRecipeView'
import type { RecipeSnapshot } from '@/engine/recipeExport/recipeTypes'
import { downloadBlob } from '@/utils/download'
import { exportDefectOutcomes, importDefectOutcomes, readDefectOutcomes, writeDefectOutcomes } from '@/services/defectOutcomeArchive'

const recipeFields = [
  { key: 'screwDiameterMm', label: 'Vite', unit: 'mm' },
  { key: 'shotVolumeCm3', label: 'Dose', unit: 'cm³' },
  { key: 'vpVolumeCm3', label: 'V/P', unit: 'cm³ iniettati' },
  { key: 'injectionFlowCm3s', label: 'Portata', unit: 'cm³/s' },
  { key: 'injectionPressureBar', label: 'Pressione stimata', unit: 'bar' },
  { key: 'requiredClampTon', label: 'Chiusura', unit: 't' },
  { key: 'holdingPressureBar', label: 'Mantenimento', unit: 'bar' },
  { key: 'holdingTimeSec', label: 'Tempo mantenimento', unit: 's' },
  { key: 'coolingTimeSec', label: 'Raffreddamento', unit: 's' },
] as const

const recipeNumber = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 6 })

function summarizeRecipe(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== 'object') return []
  return recipeFields.flatMap(({ key, label, unit }) => {
    const value = (snapshot as Record<string, unknown>)[key]
    return typeof value === 'number' && Number.isFinite(value) && value > 0
      ? [`${label} ${recipeNumber.format(value)} ${unit}`]
      : []
  })
}

const labels = {
  SUCCESS: 'Risolto',
  PARTIAL_SUCCESS: 'Migliorato',
  FAILED: 'Nessun miglioramento o peggiorato',
  NOT_TESTED: 'Non provato',
} satisfies Record<KnowledgeOutcomeSchema['status'], string>

interface Trial {
  parameter: string
  unit: string
  before: number
  after: number
  reason: string
}

export interface DefectTrialEvidence {
  fileName?: string | null
  point?: { x: number; y: number; z: number } | null
  observations: { question: string; answer: string }[]
}

interface Props {
  evidence?: DefectTrialEvidence
  trial?: Trial | null
  defectId: string
  pressId?: string | null
  materialId?: string | null
  result?: CalculationResult | null
  activeRecipe?: RecipeSnapshot | null
  stampataId?: string | null
}

interface OutcomeSubmission {
  change: string
  status: KnowledgeOutcomeSchema['status']
  notes: string
  restored: boolean
  appliedTrial: Trial | null
}

function OutcomeForm({ trial, saveOutcome }: { trial?: Trial | null; saveOutcome: (draft: OutcomeSubmission) => boolean }) {
  const [trialApplied, setTrialApplied] = useState(false)
  const [action, setAction] = useState('')
  const [status, setStatus] = useState<KnowledgeOutcomeSchema['status'] | ''>('')
  const [notes, setNotes] = useState('')
  const [restored, setRestored] = useState(false)
  const [saveResult, setSaveResult] = useState<'success' | 'error' | null>(null)

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const appliedTrial = trialApplied ? trial ?? null : null
    const change = action.trim() || (appliedTrial
      ? `${appliedTrial.parameter} ${recipeNumber.format(appliedTrial.before)} → ${recipeNumber.format(appliedTrial.after)} ${appliedTrial.unit}`
      : '')
    if (!change || !status) return
    if (!saveOutcome({ change, status, notes, restored, appliedTrial })) {
      setSaveResult('error')
      return
    }
    setAction('')
    setTrialApplied(false)
    setNotes('')
    setRestored(false)
    setStatus('')
    setSaveResult('success')
  }

  return (
    <>
      <form onSubmit={save} className="mt-3 grid gap-3 text-sm">
        {trial && <label className="flex items-center gap-2">
          <input type="checkbox" checked={trialApplied} onChange={event => setTrialApplied(event.target.checked)} />
          Ho provato la modifica proposta ({trial.parameter.toLowerCase()} {recipeNumber.format(trial.before)} → {recipeNumber.format(trial.after)} {trial.unit})
        </label>}
        <label className="grid gap-1">{trialApplied ? 'Dettagli sulla modifica provata' : 'Modifica provata'}
          <input required={!trialApplied} maxLength={240} className="rounded border border-slate-300 p-2" value={action} onChange={event => setAction(event.target.value)} />
        </label>
        <label className="grid gap-1">Esito in pressa
          <select required className="rounded border border-slate-300 p-2" value={status} onChange={event => setStatus(event.target.value as KnowledgeOutcomeSchema['status'])}>
            <option value="">Seleziona un esito</option>
            <option value="SUCCESS">{labels.SUCCESS}</option>
            <option value="PARTIAL_SUCCESS">{labels.PARTIAL_SUCCESS}</option>
            <option value="FAILED">{labels.FAILED}</option>
          </select>
        </label>
        <label className="grid gap-1">Note sulla prova
          <textarea maxLength={1000} className="rounded border border-slate-300 p-2" value={notes} onChange={event => setNotes(event.target.value)} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={restored} onChange={event => setRestored(event.target.checked)} />
          Ho ripristinato la ricetta precedente in pressa
        </label>
        <button type="submit" disabled={(!action.trim() && !trialApplied) || !status} className="justify-self-start rounded bg-blue-700 px-3 py-2 font-semibold text-white disabled:opacity-50">
          Salva esito
        </button>
      </form>
      {saveResult === 'success' && <p className="mt-3 text-sm" role="status">Esito salvato su questo dispositivo.</p>}
      {saveResult === 'error' && <p className="mt-3 text-sm" role="alert">Impossibile salvare l’esito. Il registro locale potrebbe essere pieno o non disponibile.</p>}
    </>
  )
}

export default function DefectOutcomeLog({ defectId, pressId, materialId, result, trial, evidence, activeRecipe, stampataId }: Props) {
  const [records, setRecords] = useState(() => {
    try {
      return readDefectOutcomes()
    } catch {
      return null
    }
  })
  const [backupStatus, setBackupStatus] = useState('')
  const [showAll, setShowAll] = useState(false)
  const recipe = result ? buildOperatorRecipeView(result) : null
  const recipeSnapshot = recipe ? Object.fromEntries(recipeFields.map(({ key }) => [key, recipe[key]])) : null
  // An unsubmitted result belongs to this exact trial and observation context, not the next one.
  const draftKey = JSON.stringify([defectId, pressId, materialId, recipeSnapshot, trial ?? null, evidence ?? null, activeRecipe?.meta.timestampISO ?? null, stampataId ?? null])

  function saveOutcome({ change, status, notes, restored, appliedTrial }: OutcomeSubmission) {
    try {
      const record: KnowledgeOutcomeSchema = {
        id: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
        status,
        notes: notes.trim() || null,
        metadata: {
          action: change,
          ...(stampataId ? { stampataId } : {}),
          ...(appliedTrial ? { appliedTrial } : {}),
          restored,
          defectId,
          pressId,
          materialId,
          recipeSnapshot,
          ...(activeRecipe ? {
            recipeReference: {
              fingerprint: activeRecipe.meta.recipeFingerprint,
              calculatedAt: activeRecipe.meta.timestampISO,
              drawing: activeRecipe.input?.cad,
              mold: activeRecipe.input?.mold,
              press: activeRecipe.press,
              material: activeRecipe.material,
            },
          } : {}),
          ...(evidence && (evidence.fileName || evidence.point || evidence.observations.length) ? { evidence } : {}),
          createdAtISO: new Date().toISOString(),
        },
      }
      const next = [record, ...readDefectOutcomes()]
      writeDefectOutcomes(next)
      setRecords(next)
      return true
    } catch {
      return false
    }
  }

  const matchingRecords = records?.filter(record => record.metadata?.defectId === defectId &&
    (!stampataId || showAll || record.metadata?.stampataId === stampataId))

  return (
    <section aria-labelledby="defect-outcome-heading" className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 id="defect-outcome-heading" className="text-lg font-semibold">Registro delle prove</h2>
      <p className="mt-1 text-sm text-slate-600">Annota cosa hai provato in pressa. Il registro è salvato in questo browser. Se il calcolo è disponibile, salva anche i parametri mostrati dall’app in questo momento.</p>
      <p className="mt-1 text-sm text-slate-600">Salva l’esito prima di cambiare prova o risposte: il modulo non salvato si svuota, lo storico resta.</p>
      <OutcomeForm key={draftKey} trial={trial} saveOutcome={saveOutcome} />
      <details className="mt-4 text-sm">
        <summary>Backup del registro</summary>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className="fm-action" onClick={() => {
            try {
              downloadBlob('future-molding-registro-prove.json', new Blob([exportDefectOutcomes()], { type: 'application/json' }))
              setBackupStatus('Backup pronto.')
            } catch { setBackupStatus('Impossibile esportare il registro.') }
          }}>Esporta tutte le prove</button>
          <label>Ripristina da backup
            <input type="file" accept=".json,application/json" className="block" onChange={async event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (!file) return
              try {
                const restored = importDefectOutcomes(await file.text())
                setRecords(restored.next)
                setBackupStatus(`Prove aggiunte: ${restored.count}. Le prove esistenti non sono state sovrascritte.`)
              } catch { setBackupStatus('Backup non leggibile. Nessuna prova modificata.') }
            }} />
          </label>
        </div>
        {backupStatus && <p role="status">{backupStatus}</p>}
      </details>
      {stampataId && <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={showAll} onChange={event => setShowAll(event.target.checked)} />
        Mostra anche le prove delle altre stampate per questo difetto
      </label>}
      {stampataId && records !== null && !matchingRecords?.length && <p className="mt-2 text-sm">Nessuna prova nel filtro corrente.</p>}
      {records === null && <p className="mt-3 text-sm" role="alert">Registro locale non leggibile.</p>}
      {!!matchingRecords?.length && (
        <ul aria-label="Esiti registrati per questo difetto" className="mt-4 max-h-72 space-y-3 overflow-y-auto text-sm">
          {matchingRecords.map(record => {
            const recipe = summarizeRecipe(record.metadata?.recipeSnapshot)
            const savedEvidence = record.metadata?.evidence as DefectTrialEvidence | undefined
            const observations = Array.isArray(savedEvidence?.observations)
              ? savedEvidence.observations.filter(item => typeof item?.question === 'string' && typeof item?.answer === 'string')
              : []
            const fileName = typeof savedEvidence?.fileName === 'string' ? savedEvidence.fileName : null
            const point = savedEvidence?.point
            const coordinates = point && [point.x, point.y, point.z].every(Number.isFinite)
              ? [point.x, point.y, point.z].map(value => recipeNumber.format(value)).join(' / ')
              : null
            return (
              <li key={record.id} className="border-t border-slate-200 pt-2">
                <strong>{labels[record.status]}</strong> · {String(record.metadata?.action ?? '')}
                {record.notes && <p>{record.notes}</p>}
                {record.metadata?.restored === true && <p>Ricetta precedente ripristinata in pressa.</p>}
                <p className="text-xs text-slate-600">
                  {[typeof record.metadata?.createdAtISO === 'string' ? new Date(record.metadata.createdAtISO).toLocaleString('it-IT') : null, record.metadata?.pressId, record.metadata?.materialId].filter(Boolean).join(' · ')}
                </p>
                {(fileName || observations.length > 0 || coordinates) && <details className="mt-1 text-xs text-slate-600">
                  <summary>Osservazioni al momento della prova</summary>
                  {fileName && <p>Disegno · {fileName}</p>}
                  {coordinates && <p>Punto sul modello (X / Y / Z) · {coordinates}</p>}
                  <ul>{observations.map(({ question, answer }, index) =>
                    <li key={index}>{question} · {answer}</li>
                  )}</ul>
                </details>}
                {recipe.length > 0 && <p className="mt-1 text-xs text-slate-600"><strong>Ricetta mostrata al salvataggio</strong> · {recipe.join(' · ')}</p>}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
