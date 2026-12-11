import { useParametriStore } from "../stores/parametriStore";
import OperatorRecipePanel from "../components/OperatorRecipePanel";
import SimilarCasesPanel from "../components/SimilarCasesPanel";
import OpenedStampata from "../components/OpenedStampata";
import { useDrawingStore } from "../stores/drawingStore";
import { readRecipeProcessValues } from "../engine/recipeProcessValues";

export default function ParametriPage() {
  const snapshot = useParametriStore(s => s.recipeSnapshot);
  const result = useParametriStore(s => s.result);
  const converting = useDrawingStore(s => s.conversionStatus === "converting");
  const loading = useParametriStore(s => s.loading);
  const error = useParametriStore(s => s.error);
  const baseline = useParametriStore(s => s.baselineSnapshot);
  const policy = useParametriStore(s => s.gateFreezeRecommendation);
  const applied = useParametriStore(s => s.gateFreezeApplied);
  const apply = useParametriStore(s => s.applyGateFreezeIfEligible);
  const revert = useParametriStore(s => s.revertGateFreeze);
  const gate = policy?.gateFreeze;
  const holding = result ? readRecipeProcessValues(result) : null;
  const canApply = gate && gate.recommended_hold_s >= 0.1 && gate.recommended_hold_s <= 10 &&
    (gate.confidence ?? 0) >= 0.7 && (gate.points ?? 0) >= 10 &&
    holding?.holdingPressureBar != null && holding.holdingTimeSec != null;

  return <div className="p-4 sm:p-8">
    <h1 className="mb-8 text-3xl font-bold">Sintesi calcolo</h1>
    <OpenedStampata />
    {loading && <p role="status">Calcolo in corso…</p>}
    {error && <p role="alert" className="text-red-700">Errore durante il calcolo: {error}</p>}
    {!snapshot && !loading && !error && !converting && <p>Nessun calcolo per la stampata corrente. Completa il Wizard.</p>}
    {snapshot && result && <div className="fm-card max-w-7xl p-4 sm:p-6">
      <OperatorRecipePanel result={result} />
      <section className="mt-4" data-testid="gate-freeze-panel">
        <h2 className="font-semibold">Gate Freeze</h2>
        {!policy && <p className="text-sm">Nessuna raccomandazione disponibile per questa ricetta.</p>}
        {gate && <>
          <p data-testid="gate-freeze-status">{applied ? 'Applicato' : 'Tempo suggerito'}: <strong>{gate.recommended_hold_s} s</strong> · confidenza {gate.confidence ?? '—'} · punti {gate.points ?? '—'}</p>
          {gate.reason && <p>{gate.reason}</p>}
          {applied
            ? <button className="fm-action" type="button" data-testid="gate-freeze-revert" onClick={revert}>Ripristina</button>
            : <button className="fm-action" type="button" data-testid="gate-freeze-apply" disabled={!canApply} onClick={() => apply(gate)}>Applica solo il tempo</button>}
          {!applied && !canApply && <p className="text-sm">Applicazione non disponibile: servono una raccomandazione idonea e pressione e tempo di mantenimento già definiti.</p>}
        </>}
        {policy?.packing && <p data-testid="packing-suggestion">
          Pressione di mantenimento suggerita: {policy.packing.recommended_holdingPressure_bar ?? '—'} bar · confidenza {policy.packing.confidence ?? '—'} · punti {policy.packing.points ?? '—'}
        </p>}
      </section>
      {baseline && <p className="mt-3 text-sm">Riferimento selezionato: {baseline.meta.projectName ?? baseline.press?.model ?? baseline.material?.name ?? 'caso di produzione'}. La ricetta corrente non è stata modificata.</p>}
      <SimilarCasesPanel snapshot={snapshot} />
    </div>}
  </div>;
}
