const rawAppName: string = (import.meta.env.VITE_APP_NAME || 'إدارة المراسلات والمشاريع | MEW').trim()
const parts = rawAppName
  .split('|')
  .map((part) => part.trim())
  .filter(Boolean)

export const APP_NAME = rawAppName
export const APP_TITLE = parts.length > 1 ? parts.slice(0, -1).join(' | ') : rawAppName
export const APP_SHORT_NAME = parts.length > 1 ? parts[parts.length - 1] : rawAppName
