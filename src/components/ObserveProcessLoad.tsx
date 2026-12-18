import { useEffect, useState, type FormEvent } from 'react'
import { compareObservedRuns, type ComparisonFinding, type ComparisonMetric, type ObservedComparison } from '@/engine/processComparison/compareObservedRuns'
import ClampEvidence from './ClampEvidence'
import type { RecipeSnapshot } from '@/engine/recipeExport/recipeTypes'
import { listObservedComparisons, saveObservedComparison } from '@/services/observedComparisonArchive'

const metricLabels = { clamp: 'Forza di chiusura', peak: 'Picco di pressione in iniezione', cycle: 'Tempo ciclo' }
const findings: Record<ComparisonFinding, string> = {
  'quality-not-maintained': 'Non tutti i pezzi controllati sono idonei: la riduzione non dimostra un miglioramento a parità di qualità.',
  'conditions-unconfirmed': 'Confronto non interpretabile: non sono state confermate le stesse condizioni di prova e misura.',
  'too-few-checks': 'Un solo pezzo non basta per confrontare la ripetibilità.',
  'missing-signal': 'Manca una delle due letture del dato obiettivo o il riferimento della misura.',
  'trade-off': 'Il dato obiettivo è più basso ma un altro indicatore è salito. Non è un vantaggio senza riserve.',
  'not-lower': 'Il dato obiettivo non è diminuito nei pezzi controllati.',
  'lower-setting-only': 'Forza impostata più bassa sui pezzi controllati; la forza reale non è stata misurata.',
  'shorter-cycle-only': 'Ciclo più breve sui pezzi controllati. Questo non dimostra minor carico sulla macchina o sullo stampo.',
  'lower-observed-signal': 'Indicatore misurato più basso, con pezzi idonei nelle due serie controllate. Da confermare prima di standardizzare.',
}
const peakLabels = { hydraulic: 'idraulica', plastic: 'specifica sul materiale', cavity: 'in cavità' }
const dateFormatter = new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' })
const numbers = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 3 })
const field = 'mt-1 block w-full min-w-0 rounded border border-slate-300 p-2'

function ObservedResult({ record }: { record: ObservedComparison }) {
  const result = compareObservedRuns(record)
  return <div className="space-y-2 text-sm">
    <p>{record.changedParameter} · lotto {record.materialLot}</p>
    <p>Controllo: {record.qualityCriterion}. Idonei / controllati: A {record.baseline.conforming}/{record.baseline.checked}; B {record.trial.conforming}/{record.trial.checked}.</p>
    <p className="rounded border border-slate-200 bg-slate-50 p-2 font-semibold">{findings[result.finding]}</p>
    <dl className="grid gap-2 sm:grid-cols-3">
      {result.metrics.map(metric => {
        const unit = metric.key === 'clamp' ? record.clampUnit : metric.key === 'peak' ? 'bar' : 's'
        const source = metric.key === 'clamp' ? (record.clampSource === 'setpoint' ? ' · impostata' : record.clampSource === 'measured' ? ' · misurata' : '')
          : metric.key === 'peak' && record.peakReference ? ' · ' + peakLabels[record.peakReference] : ''
        return <div key={metric.key} className="rounded border px-2 py-1">
          <dt className="font-medium">{metricLabels[metric.key]}{source}</dt>
          <dd>A {metric.baseline === null ? '—' : numbers.format(metric.baseline)} · B {metric.trial === null ? '—' : numbers.format(metric.trial)} {unit}</dd>
          <dd>{metric.delta === null ? 'Nessun delta confrontabile' : `Differenza: ${metric.delta > 0 ? '+' : ''}${numbers.format(metric.delta)} ${unit}`}</dd>
        </div>
      })}
    </dl>
    {result.rises.length > 0 && result.finding === 'trade-off' && <p>In aumento: {result.rises.map(k => metricLabels[k]).join(', ')}.</p>}
    {result.missingMetrics.length > 0 && <p>Non confrontati: {result.missingMetrics.map(k => metricLabels[k]).join(', ')}.</p>}
  </div>
}

export default function ObserveProcessLoad({ revisionId, snapshot }: { revisionId: string; snapshot: RecipeSnapshot }) {
  const [records, setRecords] = useState<ObservedComparison[]>([])
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    let cancelled = false
    listObservedComparisons(revisionId).then(result => {
      if (cancelled) return
      setRecords(result.records)
      setReady(true)
      if (result.invalidCount) setError('Alcune verifiche salvate non sono leggibili.')
    }).catch(() => { if (!cancelled) { setUnreadable(true); setError('Impossibile leggere l’archivio delle verifiche.') } })
    return () => { cancelled = true }
  }, [revisionId])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !ready) return
    const form = new FormData(event.currentTarget)
    const value = (name: string) => String(form.get(name) ?? '').trim()
    const amount = (name: string) => value(name) === '' ? null : Number(value(name))
    const series = (which: 'baseline' | 'trial') => ({
      checked: amount(which + '-checked'), conforming: amount(which + '-conforming'),
      clamp: amount(which + '-clamp'), peak: amount(which + '-peak'), cycle: amount(which + '-cycle'),
    })
    setSaving(true)
    setError('')
    setStatus('')
    try {
      const record = await saveObservedComparison({
        version: 1, id: crypto.randomUUID(), stampataRevisionId: revisionId,
        recordedAtISO: new Date().toISOString(),
        materialLot: value('lot'), qualityCriterion: value('criterion'), changedParameter: value('change'),
        goal: value('goal'), comparableSetup: form.has('comparable'), clampUnit: value('force-unit'),
        clampSource: value('force-source') || null, peakReference: value('peak-reference') || null,
        baseline: series('baseline'), trial: series('trial'),
      })
      setRecords(previous => [record, ...previous])
      setOpen(false)
      setStatus('Confronto salvato nella versione archiviata.')
    } catch (reason) {
      setError(reason instanceof Error && reason.name === 'ZodError'
        ? 'Controlla i conteggi e i riferimenti: gli idonei non possono superare i controllati.'
        : 'Impossibile salvare il confronto. I dati precedenti sono rimasti intatti.')
    } finally { setSaving(false) }
  }
  return <section aria-label="Carico pressa e stampo" className="mt-4 space-y-3 rounded-lg border border-slate-300 p-3">
    <h3 className="font-semibold">Carico pressa e stampo</h3>
    <ClampEvidence estimateTon={snapshot.output?.tonnellaggioRequired ?? null} snapshot={snapshot} records={records} archived loading={!ready} unreadable={unreadable} />
    <p className="text-sm">Confronta due serie reali della stessa stampata, A di riferimento e B di prova. Usa le letture della pressa, non i valori stimati dall’app. Il confronto non calcola usura e non cambia la ricetta.</p>
    {!open && <button className="fm-action" type="button" disabled={!ready} onClick={() => { setOpen(true); setStatus('') }}>Registra confronto A/B</button>}
    {open && <form onSubmit={submit} className="space-y-3 text-sm">
      <div className="grid gap-3 md:grid-cols-2">
        <label>Grado e lotto del materiale<input name="lot" required maxLength={120} className={field} /></label>
        <label>Criterio di idoneità dei pezzi<input name="criterion" required maxLength={300} placeholder="Es. quote critiche e aspetto, secondo il controllo di reparto" className={field} /></label>
        <label>Unica modifica provata<input name="change" required maxLength={300} className={field} /></label>
        <label>Cosa vuoi ridurre?<select name="goal" className={field}>
          {(Object.keys(metricLabels) as ComparisonMetric[]).map(key => <option value={key} key={key}>{metricLabels[key]}</option>)}
        </select></label>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="comparable" className="mt-1" />
        Stessa pressa, vite, stampo e lotto. Serie stabilizzate, stesso controllo qualità e stesso metodo di misura.
      </label>
      <div className="grid gap-3 md:grid-cols-3">
        <label>Forza di chiusura: dato A e B<select name="force-source" className={field}>
          <option value="">Non noto</option><option value="setpoint">Valore impostato</option><option value="measured">Valore misurato</option>
        </select></label>
        <label>Unità della forza<select name="force-unit" className={field}><option value="kN">kN</option><option value="t">t</option></select></label>
        <label>Riferimento del picco di pressione<select name="peak-reference" className={field}>
          <option value="">Non noto</option>
          <option value="hydraulic">Pressione idraulica</option>
          <option value="plastic">Pressione specifica sul materiale</option>
          <option value="cavity">Pressione in cavità (stesso punto)</option>
        </select></label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {(['baseline', 'trial'] as const).map((which, index) => <fieldset key={which} className="space-y-2 rounded border p-3">
          <legend className="font-semibold">{index === 0 ? 'Serie A · ricetta attuale' : 'Serie B · prova'}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <label>Pezzi controllati<input type="number" step={1} min={1} name={which + '-checked'} required className={field} /></label>
            <label>Pezzi idonei<input type="number" step={1} min={0} name={which + '-conforming'} required className={field} /></label>
            <label>Forza di chiusura<input type="number" step="any" min={0} name={which + '-clamp'} className={field} /></label>
            <label>Picco iniezione (bar)<input type="number" step="any" min={0} name={which + '-peak'} className={field} /></label>
            <label>Tempo ciclo (s)<input type="number" step="any" min={0} name={which + '-cycle'} className={field} /></label>
          </div>
        </fieldset>)}
      </div>
      <button className="fm-action mr-2" disabled={saving} type="submit">{saving ? 'Salvataggio…' : 'Salva confronto'}</button>
      <button className="fm-action" disabled={saving} type="button" onClick={() => setOpen(false)}>Annulla</button>
    </form>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {status && <p role="status">{status}</p>}
    {records.map((record, index) => <details key={record.id} open={index === 0} className="rounded border border-slate-200 p-3">
      <summary className="cursor-pointer font-medium">Confronto del {dateFormatter.format(new Date(record.recordedAtISO))}</summary>
      <ObservedResult record={record} />
    </details>)}
  </section>
}
