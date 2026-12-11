import { z } from 'zod'
import { knowledgeOutcomeSchema } from '@/engine/knowledge/knowledgeOutcome.schema'

const storageKey = 'fm:defect-outcomes'
const outcomesSchema = knowledgeOutcomeSchema.array()
const archiveSchema = z.object({
  format: z.literal('future-molding-defect-outcomes'),
  version: z.literal(1),
  outcomes: outcomesSchema,
})

export function readDefectOutcomes() {
  return outcomesSchema.parse(JSON.parse(localStorage.getItem(storageKey) ?? '[]'))
}
export function writeDefectOutcomes(records: ReturnType<typeof readDefectOutcomes>) {
  localStorage.setItem(storageKey, JSON.stringify(records))
}
export function exportDefectOutcomes() {
  return JSON.stringify({ format: 'future-molding-defect-outcomes', version: 1, outcomes: readDefectOutcomes() }, null, 2)
}
export function importDefectOutcomes(text: string) {
  const incoming = archiveSchema.parse(JSON.parse(text))
  const existing = readDefectOutcomes()
  const records = new Map(existing.map(record => [record.id, record]))
  for (const record of incoming.outcomes) if (!records.has(record.id)) records.set(record.id, record)
  const next = [...records.values()].sort((a, b) => String(b.metadata?.createdAtISO ?? '').localeCompare(String(a.metadata?.createdAtISO ?? '')))
  writeDefectOutcomes(next)
  return { next, count: next.length - existing.length }
}
