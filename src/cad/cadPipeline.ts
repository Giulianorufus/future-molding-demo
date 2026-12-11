import { useDrawingStore } from '@/stores/drawingStore'
import { exportGeometryToGlbUrl, loadStepWithOcctAndAnalyze } from '@/cad/loaders/stepLoader'
import { loadGlbGeometry } from '@/cad/loaders/glbLoader'
import { computeMeshVolume } from '@/cad/analyzers/meshVolume'
import { Vector3 } from 'three'
import { usePressStore } from '@/stores/pressStore'
import { useMaterialStore } from '@/stores/materialStore'
import { useDefectsStore } from '@/stores/defectsStore'

export async function startCadPipeline(file: File, drawingId?: string) {
  const current = useDrawingStore.getState()
  const urls = new Set([current.viewerUrl, current.glbUrl, current.previewUrl])
  current.reset()
  usePressStore.getState().selectPress(null)
  useMaterialStore.getState().selectMaterial(null)
  useDefectsStore.getState().reset()
  for (const url of urls) if (url?.startsWith('blob:')) URL.revokeObjectURL(url)

  const ext = file.name.split('.').pop()?.toLowerCase()
  const conversionId = crypto.randomUUID?.() ?? `cad-${Date.now()}-${Math.random()}`
  const active = () => useDrawingStore.getState().conversionId === conversionId
  const set = current.setResult
  set({
    sourceFileName: file.name, activeDrawingId: drawingId ?? null, conversionId,
    conversionStatus: 'converting', conversionMessage: 'Analisi del disegno in corso…',
  })

  // Fingerprint originals, never the temporary preview. Do not block rendering without Web Crypto.
  const hashPromise = globalThis.crypto?.subtle && typeof file.arrayBuffer === 'function'
    ? file.arrayBuffer().then(async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)),
      byte => byte.toString(16).padStart(2, '0')).join('')).catch(() => null)
    : Promise.resolve(null)
  const fail = (err: unknown) => {
    if (active()) set({
      conversionStatus: 'error', conversionMessage: err instanceof Error ? err.message : String(err),
      volumeCm3: null, viewerUrl: null, isLoading: false,
    })
  }
  if (ext && ['step', 'stp', 'igs', 'iges'].includes(ext)) {
    void Promise.all([loadStepWithOcctAndAnalyze(file, conversionId), hashPromise]).then(([result, geometryHash]) => {
      if (!active()) return
      if (result.volumeCm3 !== undefined && result.volumeCm3 === null) fail('STEP/IGES non leggibile. Nessuna ricetta calcolata.')
      else set({ geometryHash })
    }).catch(fail)
    return
  }

  try {
    let geometry
    if (ext === 'glb') geometry = await loadGlbGeometry(file)
    else if (ext === 'stl') {
      const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader')
      geometry = new STLLoader().parse(await file.arrayBuffer())
    } else throw new Error('Formato non supportato. Usa STEP, IGES, GLB autonomo o STL in millimetri.')

    try {
      geometry.computeBoundingBox()
      const box = geometry.boundingBox?.getSize(new Vector3())
      const volumeCm3 = computeMeshVolume(geometry)
      const bboxVolume = box ? box.x * box.y * box.z / 1000 : 0
      if (!box || !Number.isFinite(volumeCm3) || volumeCm3 <= 0 ||
          !Number.isFinite(bboxVolume) || bboxVolume <= 0 || volumeCm3 > bboxVolume * 1.001) {
        throw new Error('Geometria non valida: controlla scala e solidi chiusi.')
      }
      const geometryHash = await hashPromise
      if (!active()) return
      const viewerUrl = await exportGeometryToGlbUrl(geometry)
      if (!active()) { URL.revokeObjectURL(viewerUrl); return }
      set({
        viewerUrl, glbUrl: viewerUrl, geometryHash,
        volumeCm3, surfaceCm2: box.x * box.y / 100, areaBasis: 'bounding-box',
        boundingBox: { x: box.x, y: box.y, z: box.z },
        conversionStatus: 'ready', conversionMessage: undefined, isLoading: false,
      })
    } finally { geometry.dispose() }
  } catch (err) {
    fail(err)
  }
}
export default startCadPipeline
