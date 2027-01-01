<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import Button from '@/components/ui/button/Button.vue'
import { api, errorMessage } from '@/lib/api'
import type { Letter, Single } from '@/types/api'
import coverUrl from '@/assets/images/cover.jpeg'

// SPA port of the former Blade letter preview (pdf.letter): the pristine
// sheet below is cloned and flowed across exact A4 sheets by the pagination
// code, mirroring the server template so preview matches the mPDF output.

type ViewMode = 'original' | 'internal' | 'both'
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

const route = useRoute()
const router = useRouter()

const letterId = computed(() => Number(route.params.id))

const { data, isPending, isError, error } = useQuery({
  queryKey: computed(() => ['letter-preview', letterId.value]),
  queryFn: async () => {
    const { data } = await api.get<Single<Letter>>(`/api/v1/letters/${letterId.value}`)
    return data.data
  },
  enabled: computed(() => Number.isFinite(letterId.value) && letterId.value > 0),
})

const letter = computed(() => data.value ?? null)
const prevLetterId = computed(() => letter.value?.prev_letter_id ?? null)
const nextLetterId = computed(() => letter.value?.next_letter_id ?? null)

const VARIANT_STORAGE_KEY = 'letter-preview-variant'

function isViewMode(value: unknown): value is ViewMode {
  return value === 'original' || value === 'internal' || value === 'both'
}

function initialMode(): ViewMode {
  // Priority: explicit ?variant= in the URL, then the last variant the
  // user selected (persisted), then the internal default.
  const variant = route.query.variant
  if (isViewMode(variant)) return variant
  try {
    const stored = localStorage.getItem(VARIANT_STORAGE_KEY)
    if (isViewMode(stored)) return stored
  } catch {
    // Storage unavailable (private mode etc.) — fall through to default.
  }
  return 'internal'
}

const viewMode = ref<ViewMode>(initialMode())
const sheetsRootRef = ref<HTMLElement | null>(null)

let pristineSheet: HTMLElement | null = null
let pristineFooterHeight = 0
let builtSheets: HTMLElement[] = []
let tplUid = 0

function targetPages(): number | null {
  const pagesParam = parseInt(String(route.query.pages ?? ''), 10)
  if (Number.isFinite(pagesParam) && pagesParam > 0) return pagesParam
  const preferred = letter.value?.preferred_pages ?? null
  return preferred && preferred > 0 ? preferred : null
}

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

function buildPagesOnce(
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

// First pass reserves footer space on every page (conservative) to
// learn the page count. Later passes give every page before the
// known last one the full height budget, so non-last pages do not
// end with a large blank band where the footer was reserved.
// Rebuilds stop once the known last page matches the actual last
// page; if the hint keeps oscillating around a boundary, fall back
// to the conservative single pass so the footer can never overflow
// the last sheet.
function buildPages(
  pristine: HTMLElement,
  scale: number,
  container: HTMLElement,
  footerHeight: number,
  cover: boolean,
): { count: number; sheets: HTMLElement[] } {
  let knownLastPage: number | null = null
  let result = buildPagesOnce(pristine, scale, container, footerHeight, cover, null)

  for (let guard = 0; guard < 4 && result.count > 1; guard++) {
    const hint = result.count - 1
    if (hint === knownLastPage) break
    result.sheets.forEach((sheet) => sheet.remove())
    knownLastPage = hint
    result = buildPagesOnce(pristine, scale, container, footerHeight, cover, knownLastPage)
  }

  if (knownLastPage !== null && result.count - 1 !== knownLastPage) {
    result.sheets.forEach((sheet) => sheet.remove())
    result = buildPagesOnce(pristine, scale, container, footerHeight, cover, null)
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

function buildForMode(
  mode: ViewMode,
  scale: number,
  container: HTMLElement,
  footerHeight: number,
): { count: number; sheets: HTMLElement[] } {
  if (!pristineSheet) return { count: 0, sheets: [] }
  if (mode === 'original') {
    return buildPages(pristineSheet, scale, container, footerHeight, true)
  }
  if (mode === 'both') {
    const first = buildPages(pristineSheet, scale, container, footerHeight, true)
    const second = buildPages(pristineSheet, scale, container, footerHeight, false)
    return { count: first.count + second.count, sheets: first.sheets.concat(second.sheets) }
  }
  return buildPages(pristineSheet, scale, container, footerHeight, false)
}

function runPagination(): void {
  const container = sheetsRootRef.value
  if (!container || !letter.value) return


  if (!pristineSheet) {
    const original = container.querySelector('.sheet') as HTMLElement | null
    if (!original) return
    pristineSheet = original.cloneNode(true) as HTMLElement
    const footerEl = original.querySelector('.sheet-footer') as HTMLElement | null
    pristineFooterHeight = footerEl ? footerEl.offsetHeight : 0
    container.replaceChildren()
  } else {
    builtSheets.forEach((sheet) => sheet.remove())
    builtSheets = []
  }

  let scale = 1
  let result = buildForMode(viewMode.value, scale, container, pristineFooterHeight)
  let guard = 0

  // The preferred page count applies per variant, so "both" mode may use it
  // once for the original sheets and once for the internal sheets.
  const pages = targetPages()
  const effectiveTarget = pages ? pages * (viewMode.value === 'both' ? 2 : 1) : null

  while (effectiveTarget && result.count > effectiveTarget && guard < 6) {
    result.sheets.forEach((sheet) => sheet.remove())
    scale = Math.max(0.2, scale * (effectiveTarget / result.count) * 0.97)
    guard++
    result = buildForMode(viewMode.value, scale, container, pristineFooterHeight)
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
      const trial = buildForMode(viewMode.value, mid, container, pristineFooterHeight)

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

  builtSheets = result.sheets
}

// Scale the A4 sheets so they fit the available width (and height). A
// transform is used instead of CSS zoom for consistent mobile Safari and
// Firefox behavior; the wrapper clips any overflow and the root is centered
// by its left offset, so scaling around the top center keeps it centered.
function fitToViewport(): void {
  const root = sheetsRootRef.value
  const sheet = root?.querySelector('.sheet') as HTMLElement | null
  const viewport = root?.parentElement
  if (!root || !sheet || !viewport) return

  const sheetH = sheet.offsetHeight || 1123
  const sheetW = sheet.offsetWidth || 794
  const availableW = viewport.clientWidth - 8
  const availableH = window.innerHeight - 64
  const scale = Math.min(1, availableH / (sheetH + 48), availableW / (sheetW + 16))

  root.style.width = sheetW + 'px'
  root.style.left = `calc(50% - ${sheetW / 2}px)`
  root.style.transform = `scale(${scale})`
  viewport.style.height = `${Math.ceil(root.scrollHeight * scale)}px`
}

function setMode(mode: ViewMode): void {
  viewMode.value = mode
  // Remember the selection so prev/next navigation (which carries the
  // current query) and later visits keep the same variant.
  try {
    localStorage.setItem(VARIANT_STORAGE_KEY, mode)
  } catch {
    // Storage unavailable — the query param below still carries it.
  }
  void router.replace({ query: { ...route.query, variant: mode } })
  runPagination()
  fitToViewport()
}

function goToAdjacent(id: number | null): void {
  if (id === null) return
  void router.push({ name: 'letters-preview', params: { id }, query: route.query })
}

function onKeydown(event: KeyboardEvent): void {
  // RTL reading direction: ArrowRight goes to the previous letter,
  // ArrowLeft to the next one.
  if (event.key === 'ArrowRight') {
    goToAdjacent(prevLetterId.value)
  } else if (event.key === 'ArrowLeft') {
    goToAdjacent(nextLetterId.value)
  }
}

function startPagination(): void {
  const run = (): void => {
    runPagination()
    fitToViewport()
  }

  // Wait for the Sultan faces themselves (not just fonts.ready) so the
  // pagination measures with the real font metrics.
  if (document.fonts?.load) {
    Promise.all([
      document.fonts.load('16px "Sultan Normal"'),
      document.fonts.load('16px "Sultan Bold"'),
      document.fonts.ready,
    ]).then(run).catch(run)
  } else {
    run()
  }
}

watch(letter, async (current) => {
  if (!current) return
  pristineSheet = null
  builtSheets = []
  // Keep the user's last selected variant across prev/next navigation;
  // initialMode() only seeds the very first mount.
  await nextTick()
  startPagination()
})

onMounted(() => {
  window.addEventListener('resize', fitToViewport)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', fitToViewport)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="letter-preview-page">
    <div class="mode-bar">
      <RouterLink
        v-if="prevLetterId !== null"
        id="prevLetterLink"
        class="nav-prev"
        :to="{ name: 'letters-preview', params: { id: prevLetterId }, query: route.query }"
      >
        السابق ({{ prevLetterId }})
      </RouterLink>
      <button v-else type="button" class="nav-prev" disabled>السابق</button>

      <div class="mode-group">
        <button
          type="button"
          :class="{ active: viewMode === 'original' }"
          @click="setMode('original')"
        >
          الأصل
        </button>
        <button
          type="button"
          :class="{ active: viewMode === 'internal' }"
          @click="setMode('internal')"
        >
          داخلي
        </button>
        <button
          type="button"
          :class="{ active: viewMode === 'both' }"
          @click="setMode('both')"
        >
          الكل
        </button>
      </div>

      <RouterLink
        v-if="nextLetterId !== null"
        id="nextLetterLink"
        class="nav-next"
        :to="{ name: 'letters-preview', params: { id: nextLetterId }, query: route.query }"
      >
        التالي ({{ nextLetterId }})
      </RouterLink>
      <button v-else type="button" class="nav-next" disabled>التالي</button>
    </div>

    <div v-if="isPending" class="letter-preview-status">جارٍ التحميل…</div>

    <div v-else-if="isError || !letter" class="letter-preview-status">
      <p>تعذّر تحميل الكتاب الصادر</p>
      <p v-if="error" class="text-sm text-muted-foreground">{{ errorMessage(error) }}</p>
      <Button variant="outline" size="sm" class="mt-3" @click="router.push({ name: 'letters' })">
        عودة للقائمة
      </Button>
    </div>

    <template v-else>
      <div class="letter-sheet-viewport">
      <div
        :key="letter.id"
        id="sheetsRoot"
        ref="sheetsRootRef"
        class="letter-sheets-root"
        :data-preferred-pages="letter.preferred_pages ?? ''"
      >
        <div class="sheet" style="padding-bottom: 7rem">
          <div class="page-top-spacer mt-48"></div>

          <div class="content-wrapper justify-between mx-20">
            <p v-if="letter.internal" class="text-center text-2xl mb-2 font-sultann">
              مذكرة داخلية
            </p>

            <div class="grid grid-cols-[1fr_auto] gap-x-4 font-sultanb text-2xl">
              <div class="flex gap-2">
                <p>{{ letter.prefix }}</p>
                <p>/</p>
                <p class="font-sultanb">{{ letter.receiver }}</p>
              </div>
              <p class="text-start me-8">{{ letter.suffix }}</p>

              <template v-if="letter.attention_to">
                <div class="flex gap-2">
                  <p>عناية</p>
                  <p>{{ letter.attention_prefix }}</p>
                  <p>/</p>
                  <p class="font-sultanb">{{ letter.attention_to }}</p>
                </div>
                <p class="text-start me-8">{{ letter.attention_suffix || (letter.attention_prefix === 'السادة' ? 'المحترمين' : 'المحترم') }}</p>
              </template>
            </div>

            <p v-if="letter.address" class="font-sultann whitespace-pre-line" v-html="letter.address"></p>

            <p v-if="letter.official" class="font-sultanb text-xl">بالطريق الرسمي</p>

            <p class="font-sultanb text-xl">تحية طيبة وبعد،،،</p>

            <div
              class="letter-subject mt-5 pb-3 w-fit max-w-[85%] mx-auto text-center font-sultanb text-xl border-b border-black"
            >
              <span class="whitespace-pre-line" v-html="letter.subject"></span>
            </div>

            <div class="letter-body mt-5 text-justify font-sultann text-lg leading-10">
              <span v-html="letter.body"></span>
            </div>

            <div class="mt-5 font-sultanb text-xl text-center">وتفضلوا بقبول وافر الاحترام والتقدير</div>

            <div class="mt-5 font-sultanb text-2xl w-2/5 text-center ms-auto" v-html="letter.sender"></div>
          </div>

          <div class="sheet-footer text-xs font-sultann mx-20 mt-auto">
            <p v-if="letter.code">كود ترميز القطاع (15000)</p>
            <p v-if="letter.has_attachments">المرفقات: كما ورد أعلاه</p>
            <div class="copy-block">
              <p>نسخة لكل من:</p>
              <pre class="ms-5 font-sultann" v-html="letter.copyTo"></pre>
              <pre class="ms-5 font-sultann">الملف - {{ letter.id }}</pre>
            </div>
          </div>
        </div>
      </div>
      </div>
    </template>
  </div>
</template>

<style>
.letter-preview-page {
  background: #d6d6d6;
  min-height: 100vh;
  min-height: 100dvh;
  padding-bottom: 16px;
}

.letter-preview-page .font-sultanb {
  font-family: 'Sultan Bold', 'Sultan Normal', sans-serif;
}

.letter-preview-page .font-sultann {
  font-family: 'Sultan Normal', sans-serif;
}

/* Subject always uses the true Sultan Bold face (at bold weight,
   unlike the rest of the sheet which stays normal weight), including
   any inline markup carried in the subject HTML itself. */
.letter-preview-page .letter-subject,
.letter-preview-page .letter-subject * {
  font-family: 'Sultan Bold', 'Sultan Normal', sans-serif !important;
  font-weight: bold !important;
}

/* All letter text is normal weight; emphasis comes only from the
   Sultan Bold face itself, never from font-weight (no faux bold from
   <b>/<strong>/headings inside the letter HTML). */
.letter-preview-page .sheet b,
.letter-preview-page .sheet strong,
.letter-preview-page .sheet h1,
.letter-preview-page .sheet h2,
.letter-preview-page .sheet h3,
.letter-preview-page .sheet h4,
.letter-preview-page .sheet h5,
.letter-preview-page .sheet h6 {
  font-weight: normal;
}

.letter-preview-page .sheet {
  position: relative;
  width: 210mm;
  min-height: 297mm;
  margin: 24px auto;
  background: #ffffff;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  /* Default letter face; headings/receiver override with .font-sultanb. */
  font-family: 'Sultan Normal', sans-serif;
}

.letter-preview-page .sheet-page-number {
  position: absolute;
  left: 0.75rem;
  bottom: 0.5rem;
  font-family: 'Sultan Normal', Tahoma, sans-serif;
  font-size: 12px;
  line-height: 1;
  color: #6b7280;
}

.letter-preview-page .content-wrapper.shrunk,
.letter-preview-page .content-wrapper.shrunk * {
  line-height: calc(var(--lh, 1) * 1.9) !important;
}

.letter-sheet-viewport {
  position: relative;
  width: 100%;
  overflow: hidden;
}

.letter-sheets-root {
  position: absolute;
  top: 0;
  left: 0;
  width: 210mm;
  transform-origin: top center;
}

.letter-preview-page .mode-bar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  padding: 10px;
  background: rgba(214, 214, 214, 0.92);
  backdrop-filter: blur(4px);
}

.letter-preview-page .mode-group {
  display: flex;
  justify-self: center;
}

.letter-preview-page .mode-bar button,
.letter-preview-page .mode-bar a {
  padding: 6px 18px;
  border: 1px solid #9ca3af;
  background: #ffffff;
  color: #111827;
  font-family: Tahoma, Arial, sans-serif;
  font-size: 14px;
  cursor: pointer;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.letter-preview-page .mode-bar button:disabled {
  opacity: 0.45;
  cursor: default;
}

.letter-preview-page .mode-bar .nav-prev {
  justify-self: start;
  border-radius: 0 8px 8px 0;
}

.letter-preview-page .mode-bar .nav-next {
  justify-self: end;
  border-radius: 8px 0 0 8px;
}

.letter-preview-page .mode-group button:first-child {
  border-radius: 0 8px 8px 0;
}

.letter-preview-page .mode-group button:last-child {
  border-radius: 8px 0 0 8px;
}

.letter-preview-page .mode-group button + button {
  border-inline-start: none;
}

.letter-preview-page .mode-bar button.active {
  background: #111827;
  color: #ffffff;
}

.letter-preview-page .letter-preview-status {
  padding: 48px 16px;
  text-align: center;
  color: #374151;
  font-family: Tahoma, Arial, sans-serif;
}

@media (max-width: 640px) {
  .letter-preview-page .mode-bar {
    gap: 4px;
    padding: 6px;
  }

  .letter-preview-page .mode-bar button,
  .letter-preview-page .mode-bar a {
    padding: 5px 8px;
    font-size: 12px;
  }
}

@page {
  size: A4 portrait;
  margin: 0;
}

@media print {
  .letter-preview-page {
    min-height: 0;
    padding-bottom: 0;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .letter-preview-page .sheet {
    width: 210mm;
    min-height: 297mm;
    margin: 0;
    box-shadow: none;
    page-break-after: always;
    break-after: page;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .letter-preview-page .sheet:last-child {
    page-break-after: auto;
    break-after: auto;
  }

  .letter-sheet-viewport {
    overflow: visible !important;
    height: auto !important;
  }

  .letter-sheets-root {
    position: static !important;
    transform: none !important;
    width: auto !important;
    height: auto !important;
  }

  .letter-preview-page .mode-bar {
    display: none !important;
  }
}

.letter-preview-page .letter-body {
  text-justify: inter-word;
  text-align-last: start;
}

.letter-preview-page .letter-body ol,
.letter-preview-page .letter-body ul {
  list-style: none !important;
  padding-inline-start: 0 !important;
  margin: 0;
}

.letter-preview-page .letter-body ol {
  counter-reset: bullet-item;
}

.letter-preview-page .letter-body li {
  position: relative;
  padding-inline-start: 3.25rem;
}

.letter-preview-page .letter-body ul li::before {
  content: '•';
  position: absolute;
  inset-inline-start: 1rem;
  top: 0;
  font-family: 'Sultan Normal', sans-serif;
}

.letter-preview-page .letter-body ol li::before {
  counter-increment: bullet-item;
  content: counter(bullet-item) '.';
  position: absolute;
  inset-inline-start: 0.8rem;
  top: 0;
  font-family: 'Sultan Normal', sans-serif;
}

.letter-preview-page .letter-body li > p {
  margin: 0 !important;
}

.letter-preview-page .letter-sheets-root .sheet:first-of-type .letter-body > span > p:first-child,
.letter-preview-page .letter-sheets-root .sheet:first-of-type .letter-body > p:first-child {
  text-indent: 1.25rem;
}

.letter-preview-page table {
  border-collapse: separate !important;
  border-spacing: 0 !important;
  border: 1px solid #000 !important;
  width: 100%;
  margin: 0 auto;
}

.letter-preview-page td {
  border: 1px solid #000 !important;
  padding: 6px 10px;
  height: 2.5rem;
  vertical-align: top;
}

.letter-preview-page .letter-body td,
.letter-preview-page .letter-body th {
  border-top-color: #d4d4d8 !important;
  border-bottom-color: #d4d4d8 !important;
}

.letter-preview-page th {
  background: #f3f4f6;
  border: 1px solid #000 !important;
  padding: 6px 10px;
  height: 2.5rem;
  vertical-align: top;
}

.letter-preview-page .letter-body table,
.letter-preview-page .letter-body tr:first-child > td,
.letter-preview-page .letter-body tr:first-child > th {
  border-top-color: #000 !important;
}

.letter-preview-page .letter-body tr:last-child > td,
.letter-preview-page .letter-body tr:last-child > th {
  border-bottom-color: #000 !important;
}
</style>
