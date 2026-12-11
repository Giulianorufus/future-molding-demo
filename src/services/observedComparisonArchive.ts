import { observedComparisonSchema } from '@/engine/processComparison/compareObservedRuns'
import { addComparisonRecord, readComparisonRecords } from './db'

export async function saveObservedComparison(input: unknown) {
  const validated = observedComparisonSchema.parse(input)
  await addComparisonRecord(validated)
  return validated
}

export async function listObservedComparisons(revisionId: string) {
  const raw = await readComparisonRecords(revisionId)
  const parsed = raw.map(item => observedComparisonSchema.safeParse(item))
  const records = parsed.flatMap(entry => entry.success ? [entry.data] : [])
  records.sort((a, b) => b.recordedAtISO.localeCompare(a.recordedAtISO))
  return { records, invalidCount: raw.length - records.length }
}
