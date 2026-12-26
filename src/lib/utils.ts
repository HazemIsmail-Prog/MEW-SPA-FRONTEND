import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const APP_TIME_ZONE = 'Asia/Kuwait'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-GB', { timeZone: APP_TIME_ZONE })
}

function dateTimeParts(date: Date, options: Intl.DateTimeFormatOptions): Map<string, string> {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: APP_TIME_ZONE, ...options }).formatToParts(date)
  return new Map(parts.map((part) => [part.type, part.value]))
}

export function kuwaitTodayKey(): string {
  const parts = dateTimeParts(new Date(), { year: 'numeric', month: '2-digit', day: '2-digit' })
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`
}

export function kuwaitTodayParts(): { year: number; month: number } {
  const [year, month] = kuwaitTodayKey().split('-').map(Number)
  return { year: year as number, month: month as number }
}

export function toKuwaitDateTimeLocal(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = dateTimeParts(date, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const hour = parts.get('hour') === '24' ? '00' : parts.get('hour')
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}T${hour}:${parts.get('minute')}`
}

export function debounce<A extends (...args: never[]) => void>(fn: A, ms = 400) {
  let timer: ReturnType<typeof setTimeout> | undefined
  return (...args: Parameters<A>) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }
}
