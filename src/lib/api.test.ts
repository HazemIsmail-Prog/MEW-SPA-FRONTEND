import axios, { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'
import { errorMessage, fieldErrors, firstFieldError } from './api'

function makeAxiosError(data: unknown, status: number): AxiosError {
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data,
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
  })
}

describe('fieldErrors', () => {
  it('extracts Laravel 422 validation errors', () => {
    const error = makeAxiosError(
      { message: 'The given data was invalid.', errors: { title: ['The title field is required.'] } },
      422,
    )

    expect(fieldErrors(error)).toEqual({ title: ['The title field is required.'] })
    expect(firstFieldError(fieldErrors(error), 'title')).toBe('The title field is required.')
    expect(firstFieldError(fieldErrors(error), 'missing')).toBeUndefined()
  })

  it('returns an empty object for non-axios errors', () => {
    expect(fieldErrors(new Error('boom'))).toEqual({})
  })
})

describe('errorMessage', () => {
  it('prefers the API message', () => {
    const error = makeAxiosError({ message: 'Custom server message' }, 500)
    expect(errorMessage(error)).toBe('Custom server message')
  })

  it('falls back for unknown errors', () => {
    expect(errorMessage(new Error('boom'), 'Fallback')).toBe('Fallback')
    expect(axios.isAxiosError(new Error('boom'))).toBe(false)
  })
})
