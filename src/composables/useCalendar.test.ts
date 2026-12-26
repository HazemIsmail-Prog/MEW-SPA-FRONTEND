import { describe, expect, it } from 'vitest'
import { addMonths, buildCalendarCells, monthLabel, monthWindow, WEEKDAY_LABELS } from './useCalendar'

describe('buildCalendarCells', () => {
  it('produces a 42-cell Saturday-aligned grid for December 2026', () => {
    const cells = buildCalendarCells(2026, 12)

    expect(cells).toHaveLength(42)
    // 2026-12-01 is a Tuesday; with Saturday-start weeks it lands at index 3.
    expect(cells[3]?.date).toBe('2026-12-01')
    expect(cells[3]?.inMonth).toBe(true)
    expect(cells[0]?.inMonth).toBe(false)
    expect(cells[41]?.inMonth).toBe(false)
  })

  it('marks today in the current month grid', () => {
    const now = new Date()
    const cells = buildCalendarCells(now.getFullYear(), now.getMonth() + 1)
    expect(cells.some((cell) => cell.isToday)).toBe(true)
  })
})

describe('monthWindow', () => {
  it('covers previous month start through next month end', () => {
    expect(monthWindow(2026, 12)).toEqual({ start: '2026-11-01', end: '2027-01-31' })
    expect(monthWindow(2026, 1)).toEqual({ start: '2025-12-01', end: '2026-02-28' })
  })
})

describe('English calendar labels', () => {
  it('renders month names in English', () => {
    expect(monthLabel(2026, 12)).toBe('December 2026')
    expect(monthLabel(2026, 1)).toBe('January 2026')
  })

  it('uses short English weekday labels starting Saturday', () => {
    expect(WEEKDAY_LABELS).toEqual(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'])
  })
})

describe('addMonths', () => {
  it('wraps across years', () => {
    expect(addMonths(2026, 12, 1)).toEqual({ year: 2027, month: 1 })
    expect(addMonths(2026, 1, -1)).toEqual({ year: 2025, month: 12 })
  })
})
