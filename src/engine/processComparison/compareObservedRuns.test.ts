import { compareObservedRuns, observedComparisonSchema, type ObservedComparison } from './compareObservedRuns'

const valid: ObservedComparison = {
  version: 1, id: 'scenario', stampataRevisionId: 'v1', recordedAtISO: new Date().toISOString(),
  materialLot: 'PC lotto prova', qualityCriterion: 'Dimensioni e aspetto', changedParameter: 'Forza di chiusura',
  comparableSetup: true, goal: 'clamp', clampUnit: 'kN', clampSource: 'measured', peakReference: 'plastic',
  baseline: { checked: 5, conforming: 5, clamp: 300, peak: 700, cycle: 24 },
  trial: { checked: 5, conforming: 5, clamp: 280, peak: 700, cycle: 24 },
}

test('reports only an observed lower signal on two conforming series', () => {
  const compared = compareObservedRuns(valid)
  expect(compared.finding).toBe('lower-observed-signal')
  expect(compared.metrics.find(m => m.key === 'clamp')?.delta).toBe(-20)
})
test('setting, measurement and cycle time are never interchangeable', () => {
  expect(compareObservedRuns({ ...valid, clampSource: 'setpoint' }).finding).toBe('lower-setting-only')
  expect(compareObservedRuns({ ...valid, goal: 'cycle', trial: { ...valid.trial, cycle: 23 } }).finding).toBe('shorter-cycle-only')
})
test('a trade-off is not presented as an overall improvement', () => {
  const result = compareObservedRuns({ ...valid, trial: { ...valid.trial, peak: 715 } })
  expect(result.finding).toBe('trade-off')
  expect(result.rises).toEqual(['peak'])
})
test('conformity matters before load; invalid counts are rejected', () => {
  expect(compareObservedRuns({ ...valid, trial: { ...valid.trial, conforming: 4 } }).finding).toBe('quality-not-maintained')
  expect(observedComparisonSchema.safeParse({ ...valid, trial: { ...valid.trial, conforming: 6 } }).success).toBe(false)
})
test('refuses to infer advantage from one part, unequal conditions, or an unknown pressure reference', () => {
  expect(compareObservedRuns({ ...valid, baseline: { ...valid.baseline, checked: 1, conforming: 1 } }).finding).toBe('too-few-checks')
  expect(compareObservedRuns({ ...valid, comparableSetup: false }).finding).toBe('conditions-unconfirmed')
  const pressure = compareObservedRuns({ ...valid, goal: 'peak', peakReference: null })
  expect(pressure.finding).toBe('missing-signal')
  expect(pressure.metrics.find(m => m.key === 'peak')?.delta).toBeNull()
})
