import { describe, expect, it } from 'vitest'
import {
  MAX_ATTACHMENT_SIZE_BYTES,
  attachmentExtension,
  descriptionFromFilename,
  formatBytes,
  isInlineableExtension,
  validateAttachmentFile,
} from './attachments'

describe('attachmentExtension', () => {
  it('extracts lowercase extensions', () => {
    expect(attachmentExtension('Plan.PDF')).toBe('pdf')
    expect(attachmentExtension('archive.tar.gz')).toBe('gz')
    expect(attachmentExtension('no-extension')).toBe('')
    expect(attachmentExtension('.pdf')).toBe('')
  })
})

describe('descriptionFromFilename', () => {
  it('strips directories and the final extension', () => {
    expect(descriptionFromFilename('Official Letter.pdf')).toBe('Official Letter')
    expect(descriptionFromFilename('C:\\docs\\archive.tar.gz')).toBe('archive.tar')
    expect(descriptionFromFilename('no-extension')).toBe('no-extension')
  })
})

describe('validateAttachmentFile', () => {
  it('accepts allowed types within the size limit', () => {
    expect(validateAttachmentFile({ name: 'drawing.dwg', size: 1024 })).toBeNull()
    expect(validateAttachmentFile({ name: 'bundle.7z', size: MAX_ATTACHMENT_SIZE_BYTES })).toBeNull()
    expect(validateAttachmentFile({ name: 'photo.WEBP', size: 10 })).toBeNull()
  })

  it('rejects disallowed extensions and oversize files', () => {
    expect(validateAttachmentFile({ name: 'malware.exe', size: 10 })).toBe('extension')
    expect(validateAttachmentFile({ name: 'huge.pdf', size: MAX_ATTACHMENT_SIZE_BYTES + 1 })).toBe('size')
  })
})

describe('formatBytes', () => {
  it('formats human readable sizes', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB')
    expect(formatBytes(null)).toBe('—')
  })
})

describe('isInlineableExtension', () => {
  it('only allows previewable types inline', () => {
    expect(isInlineableExtension('pdf')).toBe(true)
    expect(isInlineableExtension('png')).toBe(true)
    expect(isInlineableExtension('zip')).toBe(false)
    expect(isInlineableExtension(null)).toBe(false)
  })
})
