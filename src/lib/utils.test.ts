import { describe, expect, it } from 'vitest'
import { formatDate, kuwaitTodayKey, toKuwaitDateTimeLocal } from './utils'

describe('formatDate', () => {
  it('formats dates in English en-GB style (dd/mm/yyyy)', () => {
    expect(formatDate('2026-12-20')).toBe('20/12/2026')
    expect(formatDate('2026-10-26')).toBe('26/10/2026')
  })

  it('returns an em dash for empty values', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDate(undefined)).toBe('—')
    expect(formatDate('')).toBe('—')
  })

  it('returns the raw value when it cannot be parsed', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date')
  })

  it('converts instants to the Kuwait calendar date', () => {
    // 22:30 UTC is already the next day in Kuwait (UTC+3).
    expect(formatDate('2026-12-20T22:30:00Z')).toBe('21/12/2026')
    expect(formatDate('2026-12-20T10:00:00Z')).toBe('20/12/2026')
  })
})

describe('kuwaitTodayKey', () => {
  it('returns today in yyyy-mm-dd form', () => {
    expect(kuwaitTodayKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('toKuwaitDateTimeLocal', () => {
  it('converts an ISO instant to a Kuwait datetime-local value', () => {
    expect(toKuwaitDateTimeLocal('2026-12-21T09:59:16.000Z')).toBe('2026-12-21T12:59')
    expect(toKuwaitDateTimeLocal('2026-12-21T12:59:16+03:00')).toBe('2026-12-21T12:59')
    expect(toKuwaitDateTimeLocal(null)).toBe('')
    expect(toKuwaitDateTimeLocal('not-a-date')).toBe('')
  })
})
