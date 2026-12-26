import { kuwaitTodayKey } from '@/lib/utils'

export interface CalendarCell {
  /** yyyy-mm-dd in local time */
  date: string
  day: number
  inMonth: boolean
  isToday: boolean
}

export const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** Weekday headers starting Saturday (Kuwait work week: Sun–Thu). */
export const WEEKDAY_LABELS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']

export function toDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function buildCalendarCells(year: number, month: number): CalendarCell[] {
  // month is 1-based
  const firstOfMonth = new Date(year, month - 1, 1)
  const startOffset = (firstOfMonth.getDay() + 1) % 7 // align to Saturday-start weeks
  const gridStart = new Date(year, month - 1, 1 - startOffset)
  const todayKey = kuwaitTodayKey()

  const cells: CalendarCell[] = []
  for (let i = 0; i < 42; i++) {
    const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)
    const key = toDateKey(date)
    cells.push({
      date: key,
      day: date.getDate(),
      inMonth: date.getMonth() === month - 1,
      isToday: key === todayKey,
    })
  }
  return cells
}

export function monthWindow(year: number, month: number): { start: string; end: string } {
  const start = new Date(year, month - 2, 1) // first day of previous month
  const end = new Date(year, month, 0) // last day of next month
  end.setDate(end.getDate() + 1)
  const realEnd = new Date(end.getFullYear(), end.getMonth() + 1, 0)
  return { start: toDateKey(start), end: toDateKey(realEnd) }
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const date = new Date(year, month - 1 + delta, 1)
  return { year: date.getFullYear(), month: date.getMonth() + 1 }
}

export function monthLabel(year: number, month: number): string {
  return `${ENGLISH_MONTHS[month - 1]} ${year}`
}
