import { useState } from 'react'
import { addDrawing, removeDrawing } from '@/services/storage'
import { saveDrawingFile, getDrawingBlob } from '@/services/db'
import { startCadPipeline } from '@/cad/cadPipeline'
import { useToast } from '@/components/ui/use-toast'

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'])
const CAD_EXCHANGE_EXTENSIONS = new Set(['step', 'stp', 'iges', 'igs'])
export const CAD_ACCEPT = '.step,.stp,.iges,.igs,.glb,.stl'
export function isImageFile(file: File): boolean {
  return IMAGE_EXTENSIONS.has(file.name.split('.').pop()?.toLowerCase() ?? '')
}
export function getUrlForDrawingStore(file: File, url: string) {
  if (isImageFile(file)) return { viewerUrl: null, previewUrl: url }
  if (CAD_EXCHANGE_EXTENSIONS.has(file.name.split('.').pop()?.toLowerCase() ?? '')) {
    return { viewerUrl: null, previewUrl: null }
  }
  return { viewerUrl: url, previewUrl: null }
}

export function useDrawingUpload() {
  const { toast } = useToast()
  const [isUploading, setIsUploading] = useState(false)
  async function handleUpload(file: File) {
    setIsUploading(true)
    let id: string | null = null
    try {
      id = addDrawing({ name: file.name, size: file.size, type: file.type }).id
      try { await saveDrawingFile(id, file) } catch (err) { removeDrawing(id); throw err }
      await startCadPipeline(file, id)
      return id
    } catch (err) {
      toast({ title: 'Impossibile salvare il disegno', description: String(err), variant: 'destructive' })
      return null
    } finally { setIsUploading(false) }
  }
  async function openDrawing(id: string, name: string) {
    setIsUploading(true)
    try {
      const record = await getDrawingBlob(id)
      if (!record) throw new Error('File del disegno non disponibile in questo browser.')
      await startCadPipeline(new File([record.blob], name, { type: record.type }), id)
      return true
    } catch (err) {
      toast({ title: 'Impossibile aprire il disegno', description: String(err), variant: 'destructive' })
      return false
    } finally { setIsUploading(false) }
  }
  return { handleUpload, openDrawing, isUploading }
}
