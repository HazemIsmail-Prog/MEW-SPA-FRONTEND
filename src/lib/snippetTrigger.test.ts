import { describe, expect, it, vi } from 'vitest'
import {
  appendTextToElement,
  createDoubleShiftDetector,
  filterSnippets,
  isEditableElement,
} from './snippetTrigger'

function shiftEvent(target: EventTarget | null, extra: Record<string, unknown> = {}) {
  return { key: 'Shift', target, ...extra }
}

describe('createDoubleShiftDetector', () => {
  it('triggers on two Shift presses within the window on the same target', () => {
    let now = 1000
    const triggered: EventTarget[] = []
    const detector = createDoubleShiftDetector((target) => triggered.push(target), {
      now: () => now,
      windowMs: 400,
    })
    const target = document.createElement('textarea')

    detector(shiftEvent(target))
    now += 200
    detector(shiftEvent(target))

    expect(triggered).toEqual([target])
  })

  it('does not trigger when presses are too far apart', () => {
    let now = 1000
    const onTrigger = vi.fn()
    const detector = createDoubleShiftDetector(onTrigger, { now: () => now, windowMs: 400 })
    const target = document.createElement('textarea')

    detector(shiftEvent(target))
    now += 600
    detector(shiftEvent(target))

    expect(onTrigger).not.toHaveBeenCalled()
  })

  it('resets when another key is pressed between Shifts (normal capitalization)', () => {
    let now = 1000
    const onTrigger = vi.fn()
    const detector = createDoubleShiftDetector(onTrigger, { now: () => now })
    const target = document.createElement('textarea')

    detector(shiftEvent(target))
    now += 50
    detector({ key: 'a', target })
    now += 50
    detector(shiftEvent(target))

    expect(onTrigger).not.toHaveBeenCalled()
  })

  it('ignores key-repeat and different targets', () => {
    let now = 1000
    const onTrigger = vi.fn()
    const detector = createDoubleShiftDetector(onTrigger, { now: () => now })
    const first = document.createElement('textarea')
    const second = document.createElement('textarea')

    detector(shiftEvent(first))
    now += 100
    detector(shiftEvent(first, { repeat: true }))
    now += 100
    detector(shiftEvent(second))

    expect(onTrigger).not.toHaveBeenCalled()
  })
})

describe('isEditableElement', () => {
  it('accepts text inputs, textareas and contenteditable', () => {
    const input = document.createElement('input')
    input.type = 'text'
    const textarea = document.createElement('textarea')
    const editable = document.createElement('div')
    editable.contentEditable = 'true'

    expect(isEditableElement(input)).toBe(true)
    expect(isEditableElement(textarea)).toBe(true)
    expect(isEditableElement(editable)).toBe(true)
  })

  it('rejects password, readonly, disabled and non-editable elements', () => {
    const password = document.createElement('input')
    password.type = 'password'
    const readonly = document.createElement('textarea')
    readonly.readOnly = true
    const disabled = document.createElement('input')
    disabled.disabled = true
    const plain = document.createElement('div')

    expect(isEditableElement(password)).toBe(false)
    expect(isEditableElement(readonly)).toBe(false)
    expect(isEditableElement(disabled)).toBe(false)
    expect(isEditableElement(plain)).toBe(false)
    expect(isEditableElement(null)).toBe(false)
  })
})

describe('appendTextToElement', () => {
  it('appends to a textarea value and fires an input event', () => {
    const textarea = document.createElement('textarea')
    textarea.value = 'Hello'
    const onInput = vi.fn()
    textarea.addEventListener('input', onInput)

    expect(appendTextToElement(textarea, ' World')).toBe(true)
    expect(textarea.value).toBe('Hello World')
    expect(onInput).toHaveBeenCalledTimes(1)
    expect(textarea.selectionStart).toBe(textarea.value.length)
  })

  it('appends to a text input value', () => {
    const input = document.createElement('input')
    input.type = 'text'
    input.value = 'ABC'

    expect(appendTextToElement(input, 'DEF')).toBe(true)
    expect(input.value).toBe('ABCDEF')
  })

  it('appends at the end of a contenteditable element', () => {
    const editable = document.createElement('div')
    editable.contentEditable = 'true'
    editable.textContent = 'AB'
    document.body.appendChild(editable)

    expect(appendTextToElement(editable, 'CD')).toBe(true)
    expect(editable.textContent).toContain('ABCD')

    editable.remove()
  })
})

describe('filterSnippets', () => {
  it('matches title and content case-insensitively', () => {
    const snippets = [
      { id: 1, user_id: 1, content: 'Hello there', is_global: false },
      { id: 2, user_id: 1, content: 'Best regards', is_global: true },
    ]

    expect(filterSnippets(snippets, 'hell')).toHaveLength(1)
    expect(filterSnippets(snippets, 'REGARDS')).toHaveLength(1)
    expect(filterSnippets(snippets, '')).toHaveLength(2)
    expect(filterSnippets(snippets, 'nope')).toHaveLength(0)
  })
})
