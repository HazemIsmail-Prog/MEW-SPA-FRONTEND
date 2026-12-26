import { api } from '@/lib/api'

export const ALLOWED_ATTACHMENT_EXTENSIONS = [
  'pdf',
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff',
  'hap',
  'dwg', 'dwf',
  'zip', 'rar', '7z',
] as const

export const MAX_ATTACHMENT_SIZE_BYTES = 10737418240 // 10 GiB

export function attachmentExtension(filename: string): string {
  const index = filename.lastIndexOf('.')
  return index > 0 ? filename.slice(index + 1).toLowerCase() : ''
}

export function descriptionFromFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename
  const index = base.lastIndexOf('.')
  return index > 0 ? base.slice(0, index) : base
}

export function validateAttachmentFile(file: { name: string; size: number }): 'extension' | 'size' | null {
  if (!(ALLOWED_ATTACHMENT_EXTENSIONS as readonly string[]).includes(attachmentExtension(file.name))) {
    return 'extension'
  }
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    return 'size'
  }
  return null
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = units[0]!
  for (const next of units) {
    unit = next
    if (value < 1024) break
    value /= 1024
  }
  return `${value.toFixed(1)} ${unit}`
}

export function isInlineableExtension(extension: string | null | undefined): boolean {
  return ['pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(extension ?? '')
}

export async function cancelAttachmentUpload(correspondenceId: number, attachmentId: number): Promise<void> {
  await api.delete(`/api/v1/correspondences/${correspondenceId}/attachments/uploads/${attachmentId}`)
}
