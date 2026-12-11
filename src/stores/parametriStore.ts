import { create } from 'zustand'
import type { CaseRecord } from '../engine/caseBased'
import type { RecipeSnapshot } from '../engine/recipeExport/recipeTypes'
import { calcolaParametri, type CalculationInput, type CalculationResult } from '../core/calcEngine'
import { logInput, logOutput } from '../core/log'
import { getFingerprintPolicy, type FingerprintPolicyRec } from '../engine/policy/loadFingerprintPolicy'
import { buildExportRecipeSnapshot } from '../engine/recipeExport/buildExportRecipeSnapshot'
import { sha256Hex } from '../engine/integrity'
import { readRecipeProcessValues } from '../engine/recipeProcessValues'
import { buildCadAnalysisMetaFromMesh } from '../lib/cadMetaFromMesh'
import { getRecipeDrawingKey, useDrawingStore } from './drawingStore'
import { usePressStore } from './pressStore'
import { useMaterialStore } from './materialStore'
import { useDefectsStore } from './defectsStore'
import { applyDefectFix, type DefectSeverity } from '../defects/defectRules'
import { normalizeCorrections } from '../lib/normalizeOutput'
import { mapLegacyDefectId, mapLegacySeverity } from '../defects/defectAdapter'
import { estimateThicknessFromBbox, estimateFlowLengthFromBbox } from '../lib/cadMetaEstimate'
import { estimateProjectedAreaFromBboxFallback } from '../lib/projectedAreaFromMesh'

export type ParametriState = {
  lastInput: CalculationInput | null
  recipeSnapshot: RecipeSnapshot | null
  gateFreezePreviousResult?: CalculationResult | null
  gateFreezePreviousSnapshot?: RecipeSnapshot | null
  lastCalcResult?: CalculationResult | null
  result: CalculationResult | null
  isCalculating: boolean
  // compatibility: a `loading` boolean selector is used by presentational UI
  loading: boolean
  error: string | null
  lastDefectFix: null | {
    defectId: string
    severity: DefectSeverity
    delta?: Record<string, number>
    notes: string[]
  }
  baselineCaseId?: string | undefined
  baselineSnapshot?: RecipeSnapshot | undefined
  baselineProfiles?: {
    injectionProfile?: any[] | undefined
    packingProfile?: any[] | undefined
    switchover?: number | null
  } | undefined
  gateFreezeRecommendation?: FingerprintPolicyRec | null
  gateFreezeApplied?: boolean
  gateFreezeAppliedAtISO?: string | null
  gateFreezePreviousHold_s?: number | null
  applyGateFreezeIfEligible: (rec?: any | null) => boolean
  revertGateFreeze: () => boolean
  applyBaselineFromCase: (c: CaseRecord) => void
  ricalcola: (input: CalculationInput) => Promise<void>
  reset: () => void
}

let calculationRevision = 0

function currentSelectionKey() {
  const d = useDrawingStore.getState()
  const p = usePressStore.getState()
  const m = useMaterialStore.getState()
  const defects = useDefectsStore.getState()
  return JSON.stringify([getRecipeDrawingKey(d), d.isLoading, d.conversionStatus,
    p.catalog[p.selectedPressId ?? ''] ?? null, p.selectedScrewDiameter_mm,
    m.catalog[m.selectedMaterialId ?? ''] ?? null,
    defects.guidedOnly || !defects.selectedDefectId ? null : [defects.selectedDefectId, defects.selectedSeverity]])
}

const emptyRecipeState = {
  lastInput: null, result: null, lastCalcResult: null, recipeSnapshot: null,
  error: null, isCalculating: false, loading: false, gateFreezeRecommendation: null,
  gateFreezeApplied: false, gateFreezePreviousResult: null, gateFreezePreviousSnapshot: null, gateFreezeAppliedAtISO: null, gateFreezePreviousHold_s: null,
}

export const useParametriStore = create<ParametriState>((set) => ({
  lastInput: null,
  recipeSnapshot: null,
  lastCalcResult: null,
  result: null,
  isCalculating: false,
  loading: false,
  error: null,
  lastDefectFix: null,
  baselineCaseId: undefined,
  baselineSnapshot: undefined,
  baselineProfiles: undefined,
  async ricalcola(input) {
    const revision = ++calculationRevision
    const selection = currentSelectionKey()
    const stillCurrent = () => revision === calculationRevision && selection === currentSelectionKey()
    const drawing = useDrawingStore.getState()
    const press = usePressStore.getState().catalog[input.press?.id ?? ''] ?? null
    const material = useMaterialStore.getState().catalog[input.material?.id ?? ''] ?? null
    set({ ...emptyRecipeState, isCalculating: true, loading: true })
    try {
      logInput(input)
      const bbox = drawing.boundingBox
      const cadAnalysisMeta = drawing.mesh?.positions
        ? buildCadAnalysisMetaFromMesh({ ...drawing.mesh, positions: drawing.mesh.positions, bbox_mm: bbox })
        : bbox ? {
          bbox_mm: bbox,
          projectedArea_cm2: drawing.surfaceCm2 ?? estimateProjectedAreaFromBboxFallback(bbox).projectedArea_cm2,
          thickness_mm: estimateThicknessFromBbox(bbox),
          flowLength_mm: estimateFlowLengthFromBbox(bbox),
        } : null
      const correction = useParametriStore.getState().lastDefectFix
      const result = calcolaParametri(input, {
        defectId: correction?.defectId ?? null, severity: correction?.severity ?? null, cadAnalysisMeta,
      })
      if (drawing.areaBasis === 'bounding-box' && result.unified && typeof result.unified === 'object') {
        const output = result.unified as { warnings?: string[] }
        output.warnings = [...(output.warnings ?? []), 'Area proiettata stimata dal rettangolo d’ingombro XY: verifica la sagoma nell’asse di apertura prima di usare la forza di chiusura.']
      }

      // Never use a previous result or a mutable object URL as a recipe identifier.
      const { drawingKey: _drawingKey, ...stableInput } = input
      let fingerprint: string | undefined
      if (input.geometryHash && press && material && drawing.cavityCountConfirmed &&
        drawing.feedSystem !== 'unknown' &&
        (drawing.feedSystem !== 'cold' || (drawing.runnerVolumeCm3 !== null && drawing.runnerProjectedAreaCm2 !== null))) {
        fingerprint = (await sha256Hex(JSON.stringify({ scheme: 'fm-recipe-v1', input: stableInput }))) || undefined
      }
      if (!stillCurrent()) return
      const recipeSnapshot = press && material && input.drawingKey === getRecipeDrawingKey(drawing)
        ? buildExportRecipeSnapshot({
          input: stableInput, output: result, drawing, press, material,
          screwDiameterMm: input.press?.screwDiameterMm ?? null, fingerprint,
        }) : null
      logOutput(result)
      set({ result, lastCalcResult: result, lastInput: input, recipeSnapshot, loading: false, isCalculating: false })

      if (fingerprint) {
        const rec = await getFingerprintPolicy(fingerprint)
        if (stillCurrent() && rec &&
          (!rec.valid_for?.recipeFingerprint || rec.valid_for.recipeFingerprint === fingerprint) &&
          (!rec.valid_for?.pressId || rec.valid_for.pressId === input.press?.id) &&
          (!rec.valid_for?.materialId || rec.valid_for.materialId === input.material?.id)) {
          set({ gateFreezeRecommendation: rec })
        }
      }
    } catch (err) {
      if (stillCurrent()) set({ ...emptyRecipeState, error: err instanceof Error ? err.message : String(err) })
    }
  },
  reset() {
    calculationRevision++
    set({ ...emptyRecipeState, lastDefectFix: null, baselineCaseId: undefined, baselineSnapshot: undefined, baselineProfiles: undefined })
  },
  applyGateFreezeIfEligible(rec) {
    const s = useParametriStore.getState()
    const res = s.result
    const snapshot = s.recipeSnapshot
    const hold = Number(rec?.recommended_hold_s)
    if (!res || !snapshot || !rec || rec !== s.gateFreezeRecommendation?.gateFreeze || s.gateFreezeApplied ||
        !(hold >= 0.1 && hold <= 10 && Number(rec.confidence) >= 0.7 && Number(rec.points) >= 10)) return false
    const currentHold = readRecipeProcessValues(res)
    if (currentHold.holdingTimeSec === null || currentHold.holdingPressureBar === null) return false
    const next = { ...res, unified: { ...(res.unified as object), packTempo: hold } }
    set({
      result: next, lastCalcResult: next,
      recipeSnapshot: { ...snapshot, meta: { ...snapshot.meta, recipeFingerprint: undefined, sourceRecipeFingerprint: snapshot.meta.recipeFingerprint }, output: next, assumptions: [...(snapshot.assumptions ?? []), 'Solo il tempo di mantenimento è stato aggiornato con Gate Freeze.'] },
      gateFreezeApplied: true, gateFreezePreviousResult: res, gateFreezePreviousSnapshot: snapshot, gateFreezeAppliedAtISO: new Date().toISOString(),
    })
    return true
  },
  revertGateFreeze() {
    const s = useParametriStore.getState()
    const previous = s.gateFreezePreviousResult
    if (!s.gateFreezeApplied || !s.gateFreezePreviousSnapshot || !previous) return false
    set({
      result: previous, lastCalcResult: previous,
      recipeSnapshot: s.gateFreezePreviousSnapshot,
      gateFreezeApplied: false, gateFreezePreviousResult: null, gateFreezePreviousSnapshot: null, gateFreezeAppliedAtISO: null,
    })
    return true
  },
  applyBaselineFromCase(c) {
    const out = c.recipeSnapshot.output ?? {}
    const switchover = out.switchover ?? out.switchover_volumePercent ?? null
    const profiles = {
      injectionProfile: out.injectionProfile ?? undefined,
      packingProfile: out.packingProfile ?? undefined,
      switchover,
    }
    set({
      baselineCaseId: c.id, baselineSnapshot: c.recipeSnapshot,
      baselineProfiles: profiles.injectionProfile || profiles.packingProfile || switchover !== null ? profiles : undefined,
    })
  },
}))

// Orchestrazione sicura: sottoscrivi le store rilevanti e richiama `ricalcola` in modo
// debounced e idempotente quando gli input cambiano. Non eseguiamo la sottoscrizione
// durante SSR (controllo window) e la eseguiamo una sola volta.
if (typeof window !== 'undefined') {
  let orchestrationInitialized = (useParametriStore as any)._orchestrationInitialized
  if (!orchestrationInitialized) {
    ;(useParametriStore as any)._orchestrationInitialized = true

    let timer: ReturnType<typeof setTimeout> | null = null
    const debounceMs = 250
    let lastSelection = currentSelectionKey()

    function buildInputFromStores(): CalculationInput {
      const d = useDrawingStore.getState()
      const p = usePressStore.getState()
      const m = useMaterialStore.getState()

      const pressEntry = p?.selectedPressId ? (p.catalog?.[p.selectedPressId] ?? null) : null
      const materialEntry = m?.selectedMaterialId ? (m.catalog?.[m.selectedMaterialId] ?? null) : null

      const cavityCount = Math.max(1, Math.floor(Number((d as any)?.cavityCount) || 1))
      const feedSystem = (d as any)?.feedSystem ?? 'unknown'
      const runnerVolume = feedSystem === 'cold' ? Math.max(0, Number((d as any)?.runnerVolumeCm3) || 0) : 0
      const singlePartVolume = d?.volumeCm3 ?? 0
      const singlePartArea = Number((d as any)?.surfaceCm2) || 0

      const baseInput: CalculationInput = {
        volumeCm3: singlePartVolume,
        drawingKey: getRecipeDrawingKey(d),
        shotVolumeCm3: singlePartVolume * cavityCount + runnerVolume,
        // Unified engine owns cavity/runner scaling; pass single-part CAD area here.
        projectedAreaCm2: singlePartArea > 0 ? singlePartArea : undefined,
        cavityCount,
        geometryHash: d.geometryHash ?? null,
        mold: {
          cavityCount, feedSystem, cavityCountConfirmed: d.cavityCountConfirmed,
          runnerVolumeCm3: d.runnerVolumeCm3, runnerProjectedAreaCm2: d.runnerProjectedAreaCm2,
        },
        press: pressEntry
          ? {
              id: p.selectedPressId,
              tonnellaggio: pressEntry.tonnellaggio,
              screwDiameters: pressEntry.screwDiameters || [],
              screwDiameterMm: p.selectedScrewDiameter_mm ?? undefined,
              maxPressureBar: pressEntry.maxPressureBar,
              maxSpeedMmPerS: pressEntry.maxSpeedMmPerS,
              maxInjectionFlowCm3s: pressEntry.maxInjectionFlowCm3s,
              maxShotVolumeCm3: pressEntry.shotVolumeCm3 || undefined,
            }
          : null,
        material: materialEntry
          ? {
              id: m.selectedMaterialId,
              densityGPerCm3: materialEntry.densityGPerCm3,
              recommendedTemperatureC: materialEntry.recommendedTemperatureC,
            }
          : null,
      }

      // Read defect selection and apply corrections (pure function)
      const defectsState: any = useDefectsStore.getState?.() ?? {}
      const defectId = defectsState.guidedOnly ? null : mapLegacyDefectId(defectsState.selectedDefectId)
      const severity = mapLegacySeverity(defectsState.selectedSeverity)

      function applyDefectDeltaToInput(baseInput: any, delta: any) {
        if (!delta) return baseInput

        const next: any = { ...baseInput }

        next.injection = { ...(baseInput.injection ?? {}) }
        next.packing = { ...(baseInput.packing ?? {}) }
        next.temps = { ...(baseInput.temps ?? {}) }

        const pct = (v: number, p: number) => v * (1 + p / 100)

        if (typeof delta.injectionSpeed_pct === 'number' && typeof next.injection.speed === 'number') {
          next.injection.speed = pct(next.injection.speed, delta.injectionSpeed_pct)
        }
        if (typeof delta.injectionPressure_pct === 'number' && typeof next.injection.pressure === 'number') {
          next.injection.pressure = pct(next.injection.pressure, delta.injectionPressure_pct)
        }
        if (typeof delta.switchOver_pct === 'number' && typeof next.injection.switchover === 'number') {
          next.injection.switchover = pct(next.injection.switchover, delta.switchOver_pct)
        }

        if (typeof delta.packPressure_pct === 'number' && typeof next.packing.pressure === 'number') {
          next.packing.pressure = pct(next.packing.pressure, delta.packPressure_pct)
        }
        if (typeof delta.packTime_pct === 'number' && typeof next.packing.time === 'number') {
          next.packing.time = pct(next.packing.time, delta.packTime_pct)
        }

        if (typeof delta.meltTemp_C === 'number' && typeof next.temps.melt === 'number') {
          next.temps.melt = next.temps.melt + delta.meltTemp_C
        }
        if (typeof delta.moldTemp_C === 'number' && typeof next.temps.mold === 'number') {
          next.temps.mold = next.temps.mold + delta.moldTemp_C
        }

        if (typeof delta.backPressure_pct === 'number' && typeof next.plasticizing?.backPressure === 'number') {
          next.plasticizing = { ...(baseInput.plasticizing ?? {}) }
          next.plasticizing.backPressure = pct(next.plasticizing.backPressure, delta.backPressure_pct)
        }

        return next
      }

      let finalInput = baseInput as any
      // A guide without a numerical correction must not inherit the previous
      // defect's correction label or pass it into Knowledge Engine metadata.
      if (!defectId && useParametriStore.getState().lastDefectFix) {
        useParametriStore.setState({ lastDefectFix: null })
        try { window.localStorage.removeItem('fm:lastDefectFix') } catch (_) {}
      }
      if (defectId) {
        const fix = applyDefectFix(defectId, severity)
        const patched = applyDefectDeltaToInput(baseInput, fix.delta)
        // derive structured appliedCorrections by comparing baseInput -> patched
        const corrections: any[] = []
        try {
          const read = (obj: any, path: string[]) => path.reduce((a, p) => (a && a[p] !== undefined ? a[p] : undefined), obj)
          const candidates: string[][] = [
            ['injection','speed'], ['injection','pressure'], ['injection','switchover'],
            ['packing','pressure'], ['packing','time'], ['temps','melt'], ['temps','mold'], ['plasticizing','backPressure']
          ]
          for (const p of candidates) {
            const oldV = read(baseInput as any, p)
            const newV = read(patched as any, p)
            if (oldV !== undefined && newV !== undefined && oldV !== newV) {
              const field = p.join('.')
              const before = typeof oldV === 'number' ? oldV : undefined
              const after = typeof newV === 'number' ? newV : undefined
              const delta = typeof before === 'number' && typeof after === 'number' ? (after - before) : (typeof newV === 'number' && typeof oldV !== 'number' ? newV : undefined)
              corrections.push({
                id: `defect:${defectId}:${field}`,
                type: 'defect',
                target: field,
                action: typeof delta === 'number' ? (delta < 0 ? 'decrease' : (delta > 0 ? 'increase' : 'set')) : 'set',
                before,
                after,
                delta: typeof delta === 'number' ? delta : undefined,
                reason: `defect=${defectId}`,
                source: 'defectRules',
              })
            }
          }
        } catch (_) {
          // ignore
        }
        finalInput = patched
        try {
          const normalized = normalizeCorrections(corrections)
          // set lastDefectFix only if it changed (idempotent)
          try {
            const prev: any = (useParametriStore as any).getState?.().lastDefectFix ?? null
            const prevStr = prev ? JSON.stringify(prev) : null
            const next = { defectId, severity, delta: fix.delta ?? undefined, notes: fix.notes, appliedCorrections: normalized }
            const nextStr = JSON.stringify(next)
            if (prevStr !== nextStr) {
              ;(useParametriStore as any).setState({ lastDefectFix: next })
              // persist best-effort
              if (typeof window !== 'undefined' && window.localStorage) {
                try { window.localStorage.setItem('fm:lastDefectFix', JSON.stringify(next)) } catch (_) {}
              }
            }
          } catch (_) {
            ;(useParametriStore as any).setState({ lastDefectFix: { defectId, severity, delta: fix.delta ?? undefined, notes: fix.notes, appliedCorrections: normalized } })
          }
        } catch (_) {}
      }

      return finalInput as CalculationInput
    }

    function inputsEqual(a: CalculationInput | null, b: CalculationInput | null): boolean {
      try {
        return JSON.stringify(a) === JSON.stringify(b)
      } catch (_) {
        return false
      }
    }

    function scheduleRecalc() {
      const signature = currentSelectionKey()
      if (signature === lastSelection) return
      lastSelection = signature
      calculationRevision++
      useParametriStore.setState({ ...emptyRecipeState, baselineCaseId: undefined, baselineSnapshot: undefined, baselineProfiles: undefined })
      if (timer) clearTimeout(timer)
      timer = setTimeout(async () => {
        timer = null
        const drawing = useDrawingStore.getState()
        const press = usePressStore.getState()
        const material = useMaterialStore.getState()
        if (drawing.isLoading || drawing.conversionStatus === 'converting' || drawing.conversionStatus === 'error') return
        if (!(typeof drawing.volumeCm3 === 'number' && drawing.volumeCm3 > 0)) return
        const selectedPress = press.catalog[press.selectedPressId ?? '']
        if (!selectedPress || !press.selectedScrewDiameter_mm || !selectedPress.screwDiameters.includes(press.selectedScrewDiameter_mm)
            || !material.catalog[material.selectedMaterialId ?? '']) return
        const input = buildInputFromStores()
        const current = useParametriStore.getState().lastInput
        if (inputsEqual(current, input)) return
        try {
          await useParametriStore.getState().ricalcola(input)
        } catch (e) {
          // swallow; ricalcola already sets error
        }
      }, debounceMs)
      try { (timer as any)?.unref?.(); } catch (_) {}
    }

    // Subscribe to stores; debounce guards against too-frequent calls
    useDrawingStore.subscribe(() => scheduleRecalc())
    usePressStore.subscribe(() => scheduleRecalc())
    useMaterialStore.subscribe(() => scheduleRecalc())
    // Recalculate when defect selection changes (guarded by existing prereqs inside scheduleRecalc)
    useDefectsStore.subscribe(defect => {
      if (defect.guidedOnly || !defect.selectedDefectId) {
        if (useParametriStore.getState().lastDefectFix) useParametriStore.setState({ lastDefectFix: null })
        try { window.localStorage.removeItem('fm:lastDefectFix') } catch (_) {}
      }
      scheduleRecalc()
    })
  }
}

export default useParametriStore
