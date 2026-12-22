/**
 * Compatibility facade for the historical core API.
 *
 * All process calculations are delegated to ../engine/calcEngine so Wizard,
 * Academy, simulation and diagnostics can share one calculation engine.
 * Keep this file free of independent molding formulas.
 */
import { calcolaParametri as calculateUnified } from '../engine/calcEngine'
import { flowToScrewSpeedMmPerS, linearScrewSpeedToFlowCm3s } from '../engine/units/injectionFlow'
import type { MoldInput } from '../engine/calcTypes'
import type { CadAnalysisMeta } from '../types/cadAnalysisMeta'

export type CalculationInput = {
  volumeCm3: number
  drawingKey?: string
  shotVolumeCm3?: number
  projectedAreaCm2?: number
  cavityCount?: number
  injectionSpeedOverride?: string | number
  mold?: MoldInput
  geometryHash?: string | null
  press?: {
    id: string
    tonnellaggio: number
    screwDiameters: number[]
    screwDiameterMm?: number
    maxPressureBar: number
    maxSpeedMmPerS: number
    maxInjectionFlowCm3s?: number
    maxShotVolumeCm3?: number
  } | null
  material?: {
    id: string
    densityGPerCm3?: number
    recommendedTemperatureC?: number
  } | null
}

export type CalculationResult = {
  tonnellaggioRequired: number
  shotVolumeCm3: number
  vpSwitchVolumeCm3: number | null
  vpSwitchPercentOfShot: number | null
  pressureBar: number
  screwDiameterMm: number
  // Archived recipes can predate the linear speed fields. snapshot values are optional.
  screwVelocityMmPerS?: number
  velocityMmPerS?: number
  injectionFlowCm3s: number
  switchoverMs: number | null
  times: { injectionMs: number; coolingMs: number | null }
  cooling: { suggestedC: number }
  unified?: unknown
}

export type CalcContext = {
  defectId?: string | null
  severity?: 'low' | 'medium' | 'high' | string | null
  cadAnalysisMeta?: CadAnalysisMeta | null
}

function toFinite(value: unknown, fallback = 0): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function calcolaParametri(input: CalculationInput, _context?: CalcContext): CalculationResult {
  const press = input.press
  const material = input.material
  const screw = press?.screwDiameterMm ?? press?.screwDiameters?.[0] ?? 20

  const unifiedInput: any = {
    materialId: material?.id,
    material: {
      id: material?.id,
      density_g_cm3: material?.densityGPerCm3,
    },
    machine: {
      id: press?.id,
      nome: press?.id,
      tonnellaggio_kN: toFinite(press?.tonnellaggio) * 9.80665,
      screwDiameter_mm: screw,
      maxInjectionPressure_bar: press?.maxPressureBar,
      maxInjectionSpeed_cm3_s: press?.maxInjectionFlowCm3s
        ?? linearScrewSpeedToFlowCm3s(press?.maxSpeedMmPerS, screw)
        ?? undefined,
      maxShotVolume_cm3: press?.maxShotVolumeCm3,
    },
    injectionSpeedOverride: input.injectionSpeedOverride,
    mold: input.mold ?? { cavityCount: input.cavityCount },
    geometry: {
      volumePezzo_cm3: input.volumeCm3,
      volumeTotale_cm3: input.shotVolumeCm3 ?? input.volumeCm3,
      areaProiettata_cm2: input.projectedAreaCm2,
    },
  }

  const out: any = calculateUnified(unifiedInput)
  const fillSec = Math.max(0, toFinite(out.fillTime, 0))
  const coolingSec = Math.max(0, toFinite(out.coolingTime, 0))
  const flowCm3s = Math.max(0, toFinite(out.velIniezione, 0))
  const switchoverMs = typeof out.vpTimeMs === 'number' && Number.isFinite(out.vpTimeMs) ? out.vpTimeMs : null

  return {
    tonnellaggioRequired: Number(toFinite(out.tonnellaggio, 0).toFixed(1)),
    shotVolumeCm3: toFinite(out.shotVolumeCm3, input.shotVolumeCm3 ?? input.volumeCm3),
    vpSwitchVolumeCm3: typeof out.vpSwitchVolumeCm3 === 'number' ? out.vpSwitchVolumeCm3 : null,
    vpSwitchPercentOfShot: typeof out.vpSwitchPercentOfShot === 'number' ? out.vpSwitchPercentOfShot : null,
    pressureBar: Math.round(toFinite(out.pressioneIniezione, 0)),
    screwDiameterMm: screw,
    injectionFlowCm3s: flowCm3s,
    screwVelocityMmPerS: flowToScrewSpeedMmPerS(flowCm3s, screw),
    velocityMmPerS: flowToScrewSpeedMmPerS(flowCm3s, screw),
    switchoverMs,
    times: {
      injectionMs: Math.max(1, Math.round(fillSec * 1000)),
      coolingMs: coolingSec > 0 ? Math.round(coolingSec * 1000) : null,
    },
    cooling: {
      suggestedC: Math.round(toFinite(out?.temperature?.stampo, material?.recommendedTemperatureC ?? 60)),
    },
    unified: out,
  }
}

export default { calcolaParametri }
