import type { RecipeSnapshot } from '@/engine/recipeExport/recipeTypes'
import type { ObservedComparison } from '@/engine/processComparison/compareObservedRuns'

const KN_PER_TON = 9.80665
const numbers = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 })
const dates = new Intl.DateTimeFormat('it-IT', { dateStyle: 'short' })
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
const kn = (v: number) => numbers.format(v) + ' kN'

export function latestConformingClamp(records: ObservedComparison[]) {
  return records.find(record => record.comparableSetup && record.clampSource !== null
    && positive(record.trial.clamp)
    && record.baseline.checked >= 2 && record.baseline.checked === record.baseline.conforming
    && record.trial.checked >= 2 && record.trial.checked === record.trial.conforming)
}

export default function ClampEvidence({
  estimateTon, snapshot, records = [], archived = false, loading = false, unreadable = false,
}: {
  estimateTon: number | null
  snapshot?: RecipeSnapshot | null
  records?: ObservedComparison[]
  archived?: boolean
  loading?: boolean
  unreadable?: boolean
}) {
  const limits = snapshot?.press?.limits
  const estimate = positive(estimateTon) ? estimateTon * KN_PER_TON : null
  const minimum = positive(limits?.minClampSetpointKn) ? limits.minClampSetpointKn : null
  const usableArea = positive(snapshot?.input?.cad?.projectedAreaCm2)
  const observation = latestConformingClamp(records)
  const source = observation?.clampSource === 'setpoint' ? 'impostata, non misurata' : 'misurata'
  const value = observation?.trial.clamp
  return <section aria-label={archived ? 'Chiusura della versione salvata' : 'Forza di chiusura'} className="fm-card p-4">
    <h3 className="font-semibold">{archived ? 'Chiusura della versione salvata' : 'Forza di chiusura'}</h3>
    <dl className="mt-2 grid gap-3 text-sm sm:grid-cols-3">
      <div>
        <dt className="font-semibold">Stima del programma</dt>
        <dd>{estimate !== null && usableArea ? kn(estimate) : 'Da determinare'}</dd>
        <dd>{usableArea ? 'Non è un valore da impostare. Verificare area proiettata e pressione in cavità.' : 'Manca l’area proiettata: la stima non è utilizzabile.'}</dd>
      </div>
      <div>
        <dt className="font-semibold">Minimo impostabile sulla pressa</dt>
        <dd>{minimum === null ? 'Non documentato' : kn(minimum)}</dd>
        <dd>{limits?.minClampSetpointSource ?? 'Limite del comando macchina, non minimo necessario allo stampo.'}</dd>
      </div>
      <div>
        <dt className="font-semibold">Ultima prova con pezzi conformi</dt>
        <dd>{observation && positive(value)
          ? `${numbers.format(value)} ${observation.clampUnit} · ${source}`
          : unreadable ? 'Archivio non leggibile'
          : loading ? 'Lettura prove…' : 'Nessuna prova associata'}</dd>
        <dd>{observation
          ? `Serie B: ${observation.trial.conforming}/${observation.trial.checked} idonei il ${dates.format(new Date(observation.recordedAtISO))}. Non dimostra il minimo necessario.`
          : archived ? 'Registra un confronto A/B di questa versione.' : 'Salva e riapri la stampata per registrare le prove di reparto.'}</dd>
      </div>
    </dl>
    {usableArea && estimate !== null && minimum !== null && estimate < minimum &&
      <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
        Stima sotto il minimo impostabile. Non trasferire il valore alla pressa; il limite macchina non sostituisce la verifica in reparto.
      </p>}
  </section>
}
