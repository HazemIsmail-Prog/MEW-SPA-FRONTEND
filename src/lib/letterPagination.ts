import coverUrl from '@/assets/images/cover.jpeg'

export type LetterViewMode = 'original' | 'internal' | 'both'

type TplNode = HTMLElement & { _tplId?: string }

interface BodyItem {
  wrappers: HTMLElement[]
  node: ChildNode
}

interface PageState {
  sheet: HTMLElement
  content: HTMLElement
  body: HTMLElement | null
  index: number
  hasItems: boolean
  count: number
}

const PAGE_HEIGHT_PX = (297 * 96) / 25.4
const SUBSEQUENT_TOP_PX = 112
const FOOTER_SPACE_RESERVE_PX = 112
const SAFETY_PX = 16
const COVER_URL = coverUrl

let tplUid = 0

function tplId(node: HTMLElement): string {
  const tplNode = node as TplNode
  if (!tplNode._tplId) tplNode._tplId = 'tpl' + ++tplUid
  return tplNode._tplId
}

function isBlockElement(el: Element): boolean {
  return ['P', 'DIV', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE', 'FIGURE'].includes(el.tagName)
}

// Flatten block containers (e.g. the span wrapping the body HTML, tables,
// lists) into leaf blocks with their wrapper chain, so pagination can break
// between paragraphs/rows instead of treating the whole body as one block.
function collectItems(node: ChildNode, wrappers: HTMLElement[], out: BodyItem[]): void {
  if (node.nodeType === 3) {
    if (node.textContent?.trim()) out.push({ wrappers, node })
    return
  }
  if (node.nodeType !== 1) return

  const el = node as HTMLElement
  const blockChildren = Array.from(el.children).filter(isBlockElement)
  const onlyBlocks = Array.from(el.childNodes).every((child) =>
    child.nodeType === 3
      ? !child.textContent?.trim()
      : child.nodeType === 1 && isBlockElement(child as HTMLElement),
  )

  if (blockChildren.length && onlyBlocks) {
    const nextWrappers = el.tagName === 'SPAN' ? wrappers : [...wrappers, el]
    Array.from(el.childNodes).forEach((child) => collectItems(child, nextWrappers, out))
  } else {
    out.push({ wrappers, node })
  }
}

function buildLetterPagesOnce(
  pristine: HTMLElement,
  scale: number,
  container: HTMLElement,
  footerHeight: number,
  cover: boolean,
  lastPageIndex: number | null,
): { count: number; sheets: HTMLElement[] } {
  // Shrinking only tightens line heights (see the .shrunk rule); font sizes
  // themselves stay untouched.
  const root = pristine.cloneNode(true) as HTMLElement
  const content = root.querySelector('.content-wrapper') as HTMLElement | null
  const footer = root.querySelector('.sheet-footer') as HTMLElement | null
  const bodyEl = root.querySelector('.letter-body') as HTMLElement | null
  const sheets: HTMLElement[] = []

  if (!content || !bodyEl) return { count: 0, sheets }

  const headerNodes: HTMLElement[] = []
  const tailNodes: HTMLElement[] = []
  let seenBody = false

  Array.from(content.children).forEach((el) => {
    if (el === bodyEl) {
      seenBody = true
    } else if (!seenBody) {
      headerNodes.push(el as HTMLElement)
    } else {
      tailNodes.push(el as HTMLElement)
    }
  })

  // Never merge cells: pad ragged rows with empty cells up to the table's
  // maximum column count so every row stays aligned.
  root.querySelectorAll('table').forEach((table) => {
    const rows = Array.from(table.querySelectorAll('tr'))
    const maxColumns = Math.max(0, ...rows.map((row) => row.children.length))
    rows.forEach((row) => {
      while (row.children.length < maxColumns) {
        const cellTag = row.children.length && row.children[0]!.tagName === 'TH' ? 'th' : 'td'
        const cell = document.createElement(cellTag)
        cell.appendChild(document.createElement('p'))
        row.appendChild(cell)
      }
    })
  })

  const bodyItems: BodyItem[] = []
  Array.from(bodyEl.childNodes).forEach((node) => collectItems(node, [], bodyItems))

  const bottomReserve = footerHeight + 24
  let current!: PageState

  function createPage(index: number): PageState {
    const sheet = root.cloneNode(true) as HTMLElement
    sheet.style.backgroundImage = cover && index === 0 ? `url("${COVER_URL}")` : 'none'

    if (cover && index === 0) {
      sheet.style.backgroundSize = '210mm 297mm'
      sheet.style.backgroundRepeat = 'no-repeat'
    }

    const pageContent = sheet.querySelector('.content-wrapper') as HTMLElement
    pageContent.replaceChildren()

    if (scale < 1) {
      pageContent.classList.add('shrunk')
      pageContent.style.setProperty('--lh', String(scale))
    }

    sheet.querySelector('.sheet-footer')?.remove()

    const spacer = sheet.querySelector('.page-top-spacer') as HTMLElement | null
    if (index > 0 && spacer) {
      spacer.classList.remove('mt-48')
      spacer.style.height = SUBSEQUENT_TOP_PX + 'px'
    }

    container.appendChild(sheet)
    sheets.push(sheet)

    current = { sheet, content: pageContent, body: null, index, hasItems: false, count: 0 }
    return current
  }

  function available(page: PageState): number {
    const spacer = page.sheet.querySelector('.page-top-spacer') as HTMLElement | null
    const top = spacer
      ? spacer.offsetHeight + parseFloat(getComputedStyle(spacer).marginTop || '0')
      : 0
    // The footer only renders on the last page, so once the last page
    // is known, earlier pages should not reserve space for it —
    // reserving it everywhere leaves a large blank band at the bottom
    // of every non-last page. Unknown last page (first pass) keeps the
    // conservative reserve on every page.
    const footerReserve = lastPageIndex !== null && page.index < lastPageIndex ? 0 : bottomReserve
    return PAGE_HEIGHT_PX - top - footerReserve - FOOTER_SPACE_RESERVE_PX - SAFETY_PX
  }

  function ensureBody(page: PageState): HTMLElement {
    if (!page.body) {
      page.body = document.createElement('div')
      page.body.className = bodyEl!.className
      page.content.appendChild(page.body)
    }
    return page.body
  }

  function pruneEmptyWrappers(page: PageState): void {
    if (!page.body) return

    const chain: HTMLElement[] = []
    let node: HTMLElement | null = page.body
    while (node && node !== page.content) {
      chain.push(node)
      node = node.parentElement
    }

    for (let i = chain.length - 1; i >= 0; i--) {
      const el = chain[i]!
      if (!el.hasChildNodes()) {
        el.remove()
      } else {
        break
      }
    }

    if (page.body && !page.body.isConnected) {
      page.body = null
    } else if (page.body && !page.body.hasChildNodes()) {
      page.body.remove()
      page.body = null
    }
  }

  function wrapperChain(page: PageState, templates: HTMLElement[]): HTMLElement {
    let parentEl = ensureBody(page)

    templates.forEach((tpl) => {
      const id = tplId(tpl)
      const last = parentEl.lastElementChild as TplNode | null

      if (last && last._tplId === id) {
        parentEl = last
      } else {
        const clone = tpl.cloneNode(false) as TplNode
        clone._tplId = id
        parentEl.appendChild(clone)
        parentEl = clone
      }
    })

    return parentEl
  }

  function placePlain(node: Node): void {
    current.content.appendChild(node)

    if (current.hasItems && current.content.scrollHeight > available(current)) {
      current.content.removeChild(node)
      createPage(current.index + 1)
      current.content.appendChild(node)
    }

    current.hasItems = true
    current.count++
  }

  // Split an oversized leaf block (e.g. one giant paragraph) into word-sized
  // chunks, each in a clone of the leaf element.
  function splitTextLeaf(item: BodyItem): void {
    const leaf = item.node as HTMLElement
    const tokens = (leaf.textContent ?? '').split(/(\s+)/).filter((token) => token.length > 0)
    let clone: HTMLElement | null = null

    function newClone(): void {
      clone = leaf.cloneNode(false) as HTMLElement
      clone.textContent = ''
      wrapperChain(current, item.wrappers).appendChild(clone)
    }

    newClone()

    tokens.forEach((token) => {
      const target = clone!
      const before = target.textContent!.length
      target.textContent += token

      if (before > 0 && current.content.scrollHeight > available(current)) {
        target.textContent = target.textContent!.slice(0, before)
        current.hasItems = true
        current.count++
        createPage(current.index + 1)
        newClone()
        clone!.textContent += token
      }
    })

    current.hasItems = true
    current.count++
  }

  function placeBodyItem(item: BodyItem): void {
    let target = wrapperChain(current, item.wrappers)
    target.appendChild(item.node)

    // A block taller than any full page should start chunking right here
    // instead of first moving to a fresh page.
    const tooTallForAnyPage = item.node.nodeType === 1
      && (item.node as HTMLElement).offsetHeight > PAGE_HEIGHT_PX - SUBSEQUENT_TOP_PX - bottomReserve - FOOTER_SPACE_RESERVE_PX - SAFETY_PX

    if (tooTallForAnyPage) {
      target.removeChild(item.node)
      pruneEmptyWrappers(current)
      splitTextLeaf(item)
      return
    }

    if (current.hasItems && current.content.scrollHeight > available(current)) {
      const pageAvailable = available(current)
      const itemHeight = item.node.nodeType === 1 ? (item.node as HTMLElement).offsetHeight : 0

      // A large block (e.g. the single long opening paragraph most
      // letters use) that does not fit in the space remaining after
      // the header must be split across the boundary, not moved
      // wholesale to the next page — moving it leaves a header-only
      // first page. Small blocks still move intact to the next page
      // so short paragraphs are not broken up unnecessarily.
      if (item.node.nodeType === 1 && itemHeight > pageAvailable * 0.4) {
        target.removeChild(item.node)
        pruneEmptyWrappers(current)
        splitTextLeaf(item)
        return
      }

      const fromPage = current
      target.removeChild(item.node)
      pruneEmptyWrappers(fromPage)
      createPage(fromPage.index + 1)
      target = wrapperChain(current, item.wrappers)
      target.appendChild(item.node)
    }

    if (current.content.scrollHeight > available(current) && item.node.nodeType === 1) {
      target.removeChild(item.node)
      pruneEmptyWrappers(current)
      splitTextLeaf(item)
      return
    }

    current.hasItems = true
    current.count++
  }

  createPage(0)
  headerNodes.forEach((node) => placePlain(node))
  bodyItems.forEach((item) => placeBodyItem(item))
  tailNodes.forEach((node) => placePlain(node))

  // Everything after the sender (footer) goes only on the last page, pinned
  // to its very bottom via its mt-auto margin. The copy block is hidden on
  // cover (original) sheets.
  if (footer) {
    const copyBlock = footer.querySelector('.copy-block') as HTMLElement | null
    if (copyBlock) copyBlock.style.display = cover ? 'none' : ''
    current.sheet.appendChild(footer)
  }

  // Pagination rebuilds each list as fresh <ol> clones per sheet, which
  // would restart the bullet-item CSS counter on every page. Offset each
  // continued segment by the number of items already rendered for that
  // source list so numbering keeps increasing.
  const listTotals: Record<string, number> = {}
  sheets.forEach((sheet) => {
    sheet.querySelectorAll('.letter-body ol').forEach((ol) => {
      const tplOl = ol as TplNode
      if (tplOl._tplId === undefined) return
      const done = listTotals[tplOl._tplId] ?? 0
      if (done > 0) {
        ;(ol as HTMLElement).style.counterReset = 'bullet-item ' + done
      }
      const directItems = Array.from(ol.children).filter((el) => el.tagName === 'LI').length
      listTotals[tplOl._tplId] = done + directItems
    })
  })

  return { count: sheets.length, sheets }
}

export function buildLetterPages(
  pristine: HTMLElement,
  scale: number,
  container: HTMLElement,
  footerHeight: number,
  cover: boolean,
): { count: number; sheets: HTMLElement[] } {
  // First pass reserves footer space on every page (conservative) to
  // learn the page count. Later passes give every page before the
  // known last one the full height budget. Rebuilds stop once the
  // known last page matches the actual last page; if the hint keeps
  // oscillating around a boundary, fall back to the conservative
  // single pass so the footer can never overflow the last sheet.
  let knownLastPage: number | null = null
  let result = buildLetterPagesOnce(pristine, scale, container, footerHeight, cover, null)

  for (let guard = 0; guard < 4 && result.count > 1; guard++) {
    const hint = result.count - 1
    if (hint === knownLastPage) break
    result.sheets.forEach((sheet) => sheet.remove())
    knownLastPage = hint
    result = buildLetterPagesOnce(pristine, scale, container, footerHeight, cover, knownLastPage)
  }

  if (knownLastPage !== null && result.count - 1 !== knownLastPage) {
    result.sheets.forEach((sheet) => sheet.remove())
    result = buildLetterPagesOnce(pristine, scale, container, footerHeight, cover, null)
  }

  appendPageCounters(result.sheets)

  return result
}

// "صفحة X من Y" labels pinned to the bottom-left corner of every
// sheet. Appended only after pagination has settled (final pass),
// so counts never affect measurements.
function appendPageCounters(sheets: HTMLElement[]): void {
  sheets.forEach((sheet, index) => {
    const counter = document.createElement('div')
    counter.className = 'sheet-page-number'
    counter.textContent = `صفحة ${index + 1} من ${sheets.length}`
    sheet.appendChild(counter)
  })
}

export function paginateLetter(
  container: HTMLElement,
  pristine: HTMLElement,
  footerHeight: number,
  options: { mode: LetterViewMode; targetPages: number | null },
): { count: number; sheets: HTMLElement[]; scale: number } {
  const { mode, targetPages } = options

  function buildForMode(scale: number): { count: number; sheets: HTMLElement[] } {
    if (mode === 'original') {
      return buildLetterPages(pristine, scale, container, footerHeight, true)
    }
    if (mode === 'both') {
      const first = buildLetterPages(pristine, scale, container, footerHeight, true)
      const second = buildLetterPages(pristine, scale, container, footerHeight, false)
      return { count: first.count + second.count, sheets: first.sheets.concat(second.sheets) }
    }
    return buildLetterPages(pristine, scale, container, footerHeight, false)
  }

  let scale = 1
  let result = buildForMode(scale)
  let guard = 0

  // The preferred page count applies per variant, so "both" mode may use it
  // once for the original sheets and once for the internal sheets.
  const effectiveTarget = targetPages ? targetPages * (mode === 'both' ? 2 : 1) : null

  while (effectiveTarget && result.count > effectiveTarget && guard < 6) {
    result.sheets.forEach((sheet) => sheet.remove())
    scale = Math.max(0.2, scale * (effectiveTarget / result.count) * 0.97)
    guard++
    result = buildForMode(scale)
  }

  // The estimate above can overshrink (leaving a large slack gap before the
  // footer). Bisect toward the largest scale that still fits the chosen page
  // count so line spacing stays as loose as possible.
  if (effectiveTarget && result.count <= effectiveTarget && scale < 1) {
    let lo = scale
    let hi = 1
    let steps = 0

    while (hi - lo > 0.01 && steps < 10) {
      const mid = (lo + hi) / 2
      const trial = buildForMode(mid)

      if (trial.count <= effectiveTarget) {
        result.sheets.forEach((sheet) => sheet.remove())
        result = trial
        scale = mid
        lo = mid
      } else {
        trial.sheets.forEach((sheet) => sheet.remove())
        hi = mid
      }

      steps++
    }
  }

  return { count: result.count, sheets: result.sheets, scale }
}
