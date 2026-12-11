import { z } from 'zod'
import type { RecipeSnapshot } from '@/engine/recipeExport/recipeTypes'
import { addStampataRecord, readStampataRecords } from './db'
import { readDefectOutcomes } from './defectOutcomeArchive'

const id = z.string().min(1)
const geometryHash = z.string().regex(/^[a-f0-9]{64}$/)
const nonnegativeOrMissing = z.number().finite().nonnegative().nullable()
const coord = z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() })
const gate = z.object({ id, position: coord, normal: coord.optional(), cavityId: z.string().optional() })

const recipeSchema = z.looseObject({
  meta: z.looseObject({
    timestampISO: z.iso.datetime(), appVersion: z.string(), pressCatalogVersion: z.string(), materialsVersion: z.string(),
  }),
  input: z.looseObject({
    cad: z.looseObject({ fileName: id, geometryHash }),
    mold: z.object({
      cavityCount: z.number().int().positive(),
      cavityCountConfirmed: z.boolean(),
      footprintXmm: nonnegativeOrMissing, footprintYmm: nonnegativeOrMissing,
      heightMm: nonnegativeOrMissing, requiredOpeningMm: nonnegativeOrMissing,
      feedSystem: z.enum(['hot', 'cold', 'unknown']),
      runnerVolumeCm3: nonnegativeOrMissing,
      runnerProjectedAreaCm2: nonnegativeOrMissing,
    }),
  }),
  press: z.looseObject({ id, model: id, screwDiameter_mm: z.number().finite().positive() }),
  material: z.looseObject({ id, name: id }),
  output: z.looseObject({ shotVolumeCm3: z.number().finite().positive() }),
})

const savedStampataSchema = z.object({
  version: z.literal(1),
  id,
  stampataId: id,
  name: z.string().trim().min(1).max(100),
  savedAtISO: z.iso.datetime(),
  drawingId: id,
  gates: z.array(gate),
  selectedGateId: id.nullable(),
  recipe: recipeSchema,
}).superRefine((entry, context) => {
  const ids = new Set(entry.gates.map(g => g.id))
  if (ids.size !== entry.gates.length || (entry.selectedGateId !== null && !ids.has(entry.selectedGateId))) {
    context.addIssue({ code: 'custom', message: 'Attacchi della stampata non validi.' })
  }
})
export type SavedStampata = z.infer<typeof savedStampataSchema>
export function parseStampata(input: unknown): SavedStampata {
  return savedStampataSchema.parse(input)
}
export function archiveRecipe(entry: SavedStampata): RecipeSnapshot {
  // The checked shape contains the CAD/mold fields and the original recipe payload.
  return entry.recipe as RecipeSnapshot
}
export async function saveStampataRecord(entry: unknown) {
  const validated = parseStampata(entry)
  await addStampataRecord(validated)
  return validated
}
export async function listStampate() {
  const records = (await readStampataRecords()).map(item => savedStampataSchema.safeParse(item))
  const entries = records.flatMap(result => result.success ? [result.data] : [])
  entries.sort((a, b) => b.savedAtISO.localeCompare(a.savedAtISO) || a.name.localeCompare(b.name, 'it'))
  return { entries, invalidCount: records.length - entries.length }
}
export function readStampataTrials(stampataId: string) {
  return readDefectOutcomes().filter(record => record.metadata?.stampataId === stampataId)
}
