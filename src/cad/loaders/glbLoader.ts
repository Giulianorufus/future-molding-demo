import { Group } from 'three'
import { collectModelSurface } from '@/simulation/modelSurface'

/** Standard glTF uses metres. Bake scene transforms before returning CAD millimetres. */
export async function loadGlbGeometry(file: File) {
  const data = await file.arrayBuffer()
  if (data.byteLength < 20) throw new Error('File GLB incompleto.')
  const header = new DataView(data)
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
      header.getUint32(8, true) !== data.byteLength || header.getUint32(16, true) !== 0x4e4f534a) {
    throw new Error('Formato GLB 2.0 non valido.')
  }
  const jsonLength = header.getUint32(12, true)
  if (20 + jsonLength > data.byteLength) throw new Error('Intestazione GLB non valida.')
  const asset = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, jsonLength)))
  const hasExternalResource = [...(asset.buffers ?? []), ...(asset.images ?? [])].some(
    (part: { uri?: string }) => part.uri && !part.uri.startsWith('data:'),
  )
  if (hasExternalResource) throw new Error('Esporta un GLB autonomo, senza file collegati.')
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader')
  const { scene } = await new GLTFLoader().parseAsync(data, '')
  const root = new Group()
  root.add(scene)
  const geometry = collectModelSurface(root)
  if (!geometry) throw new Error('Il GLB non contiene un solido triangolato.')
  geometry.scale(1000, 1000, 1000)
  return geometry
}
