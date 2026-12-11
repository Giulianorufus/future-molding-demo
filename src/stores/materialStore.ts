import { create } from 'zustand'
import { materialCatalog } from '@/data/materialCatalog'
import { materialLibrary } from '@/data/materialLibrary'

export type MaterialSpec = {
  id: string
  name: string
  densityGPerCm3?: number
  meltIndex: number | null
  recommendedTemperatureC: number | null
}

export type MaterialState = {
  selectedMaterialId: string | null
  catalog: Record<string, MaterialSpec>
  setCatalog: (catalog: Record<string, MaterialSpec>) => void
  selectMaterial: (id: string | null) => void
}

export const useMaterialStore = create<MaterialState>((set) => ({
  selectedMaterialId: null,
  catalog: Object.fromEntries(materialCatalog.map(({ id, name }) => [id, {
    id, name, densityGPerCm3: materialLibrary.byId(id)?.density_g_cm3,
    meltIndex: null, recommendedTemperatureC: null,
  } satisfies MaterialSpec])),
  setCatalog(catalog) {
    set({ catalog })
  },
  selectMaterial(id) {
    set({ selectedMaterialId: id })
  },
}))

export default useMaterialStore
