import type { Snippet } from '@/types/api'

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel'])

export function isEditableElement(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false
  if (target.closest('[data-snippet-picker]')) return false
  if (target.hasAttribute('disabled') || target.getAttribute('aria-readonly') === 'true') return false

  if (target instanceof HTMLTextAreaElement) {
    return !target.readOnly && !target.disabled
  }

  if (target instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has(target.type.toLowerCase()) && !target.readOnly && !target.disabled
  }

  return isContentEditableElement(target)
}

function isContentEditableElement(element: HTMLElement): boolean {
  const attribute = element.getAttribute('contenteditable')?.toLowerCase()
  if (attribute === 'false' || element.contentEditable === 'false') return false
  // isContentEditable covers inherited editability (e.g. a <p> inside a
  // contenteditable root); the attribute/property checks cover environments
  // where the property is not implemented.
  return (
    element.isContentEditable === true ||
    attribute === '' ||
    attribute === 'true' ||
    element.contentEditable === 'true' ||
    element.contentEditable === ''
  )
}

export interface ShiftKeyEventLike {
  key: string
  repeat?: boolean
  ctrlKey?: boolean
  altKey?: boolean
  metaKey?: boolean
  target: EventTarget | null
}

interface DetectorState {
  lastShiftAt: number
  lastTarget: EventTarget | null
}

/**
 * Detects two Shift presses within `windowMs` on the same target.
 * Any non-Shift key between the presses resets the sequence, so normal
 * capitalization (Shift+letter) does not trigger it. Key-repeat events
 * from holding Shift down are ignored.
 */
export function createDoubleShiftDetector(
  onTrigger: (target: EventTarget) => void,
  options: { windowMs?: number; now?: () => number } = {},
): (event: ShiftKeyEventLike) => void {
  const windowMs = options.windowMs ?? 400
  const now = options.now ?? (() => Date.now())
  const state: DetectorState = { lastShiftAt: 0, lastTarget: null }

  return (event: ShiftKeyEventLike): void => {
    if (event.repeat) return

    if (event.key !== 'Shift') {
      state.lastTarget = null
      state.lastShiftAt = 0
      return
    }

    if (event.ctrlKey || event.altKey || event.metaKey) {
      state.lastTarget = null
      state.lastShiftAt = 0
      return
    }

    const at = now()
    const target = event.target

    if (state.lastTarget !== null && state.lastTarget === target && at - state.lastShiftAt <= windowMs) {
      state.lastTarget = null
      state.lastShiftAt = 0
      if (target) onTrigger(target)
      return
    }

    state.lastShiftAt = at
    state.lastTarget = target
  }
}

export function filterSnippets(snippets: Snippet[], query: string): Snippet[] {
  const q = query.trim().toLowerCase()
  if (!q) return snippets
  return snippets.filter((snippet) => snippet.content.toLowerCase().includes(q))
}

/**
 * Appends text at the END of the editable element (inputs/textareas:
 * value append + input event so frameworks sync; contenteditable:
 * collapse selection to the end and insert there).
 */
export function appendTextToElement(element: HTMLElement, text: string): boolean {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const end = element.value.length
    try {
      element.setRangeText(text, end, end, 'end')
    } catch {
      element.value += text
    }
    element.dispatchEvent(new Event('input', { bubbles: true }))
    try {
      element.setSelectionRange(element.value.length, element.value.length)
    } catch {
      // Some input types reject selection APIs; appending already succeeded.
    }
    return true
  }

  if (isContentEditableElement(element)) {
    // Events often target a child (e.g. a <p> inside a contenteditable
    // editor); append at the end of the editable root, not inside that child.
    const root = (element.closest('[contenteditable="true"], [contenteditable=""]') as HTMLElement | null) ?? element
    root.focus()

    try {
      const selection = window.getSelection()
      if (selection) {
        const range = document.createRange()
        range.selectNodeContents(root)
        range.collapse(false)
        selection.removeAllRanges()
        selection.addRange(range)

        let inserted = false
        try {
          inserted = document.execCommand('insertText', false, text)
        } catch {
          inserted = false
        }

        if (!inserted) {
          range.insertNode(document.createTextNode(text))
          range.collapse(false)
          selection.removeAllRanges()
          selection.addRange(range)
        }

        element.dispatchEvent(new InputEvent('input', { bubbles: true }))
        return true
      }
    } catch {
      // Fall through to the manual append below.
    }

    root.appendChild(document.createTextNode(text))
    root.dispatchEvent(new InputEvent('input', { bubbles: true }))
    return true
  }

  return false
}
