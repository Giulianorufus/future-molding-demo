import { z } from 'zod'

export const comparisonMetric = z.enum(['clamp', 'peak', 'cycle'])
export type ComparisonMetric = z.infer<typeof comparisonMetric>
const positive = z.number().finite().positive()
const seriesSchema = z.object({
  checked: z.number().int().positive(),
  conforming: z.number().int().nonnegative(),
  clamp: positive.nullable(),
  peak: positive.nullable(),
  cycle: positive.nullable(),
}).refine(series => series.conforming <= series.checked, 'I pezzi idonei non possono superare quelli controllati.')

export const observedComparisonSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  stampataRevisionId: z.string().min(1),
  recordedAtISO: z.iso.datetime(),
  materialLot: z.string().trim().min(1).max(120),
  qualityCriterion: z.string().trim().min(1).max(300),
  changedParameter: z.string().trim().min(1).max(300),
  comparableSetup: z.boolean(),
  goal: comparisonMetric,
  clampUnit: z.enum(['kN', 't']),
  clampSource: z.enum(['setpoint', 'measured']).nullable(),
  peakReference: z.enum(['hydraulic', 'plastic', 'cavity']).nullable(),
  baseline: seriesSchema,
  trial: seriesSchema,
})
export type ObservedComparison = z.infer<typeof observedComparisonSchema>

const METRICS = ['clamp', 'peak', 'cycle'] as const
export type ComparisonFinding =
  | 'conditions-unconfirmed' | 'quality-not-maintained' | 'too-few-checks'
  | 'missing-signal' | 'trade-off' | 'not-lower'
  | 'lower-setting-only' | 'shorter-cycle-only' | 'lower-observed-signal'

/** Compare observations, not setpoints inferred from a simulation. No wear, energy or safety estimate. */
export function compareObservedRuns(data: ObservedComparison) {
  function difference(metric: ComparisonMetric) {
    if (!data.comparableSetup || (metric === 'clamp' && !data.clampSource) || (metric === 'peak' && !data.peakReference)) return null
    const a = data.baseline[metric], b = data.trial[metric]
    return a === null || b === null ? null : b - a
  }
  const metrics = METRICS.map(key => ({ key, baseline: data.baseline[key], trial: data.trial[key], delta: difference(key) }))
  const missingMetrics = metrics.filter(m => m.delta === null).map(m => m.key)
  const target = difference(data.goal)
  const rises = metrics.filter(m => m.key !== data.goal && m.delta !== null && m.delta > 0).map(m => m.key)
  let finding: ComparisonFinding
  if (data.baseline.checked !== data.baseline.conforming || data.trial.checked !== data.trial.conforming) finding = 'quality-not-maintained'
  else if (!data.comparableSetup) finding = 'conditions-unconfirmed'
  else if (data.baseline.checked < 2 || data.trial.checked < 2) finding = 'too-few-checks'
  else if (target === null) finding = 'missing-signal'
  else if (target >= 0) finding = 'not-lower'
  else if (rises.length) finding = 'trade-off'
  else if (data.goal === 'clamp' && data.clampSource === 'setpoint') finding = 'lower-setting-only'
  else if (data.goal === 'cycle') finding = 'shorter-cycle-only'
  else finding = 'lower-observed-signal'

  return { finding, metrics, missingMetrics, rises }
}
