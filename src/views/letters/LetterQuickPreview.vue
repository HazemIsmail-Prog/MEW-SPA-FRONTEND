<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { paginateLetter } from '@/lib/letterPagination'

export interface QuickPreviewLetter {
  id?: number | null
  sender: string
  prefix: string
  suffix?: string | null
  receiver: string
  attention_prefix?: string | null
  attention_to?: string | null
  attention_suffix?: string | null
  subject: string
  address?: string | null
  body: string
  copyTo: string
  official: boolean
  internal: boolean
  code: boolean
  has_attachments?: boolean
  preferred_pages?: string | number | null
}

const props = defineProps<{ letter: QuickPreviewLetter }>()

const wrapRef = ref<HTMLElement | null>(null)
const pagesRef = ref<HTMLElement | null>(null)
const templateRef = ref<HTMLElement | null>(null)
const scale = ref(0.4)
const offsetX = ref(0)
const scaledHeight = ref(450)
let observer: ResizeObserver | null = null

function targetPages(): number | null {
  const raw = props.letter.preferred_pages
  if (raw === null || raw === undefined || raw === '' || raw === 'auto') return null
  const pages = Number(raw)
  return Number.isFinite(pages) && pages > 0 ? pages : null
}

function updateScale(): void {
  const wrap = wrapRef.value
  const container = pagesRef.value
  if (!wrap || !container) return
  const availableWidth = wrap.clientWidth
  if (availableWidth <= 0) return

  const firstSheet = container.querySelector('.sheet') as HTMLElement | null
  const sheetWidth = firstSheet?.offsetWidth || 794
  const nextScale = Math.min(1, Math.max(0, (availableWidth - 2) / sheetWidth))
  scale.value = nextScale
  offsetX.value = Math.max(0, (availableWidth - sheetWidth * nextScale) / 2)
  scaledHeight.value = Math.ceil(container.offsetHeight * nextScale) || 450
}

function renderPages(): void {
  const template = templateRef.value
  const container = pagesRef.value
  if (!template || !container) return

  const pristine = template.querySelector('.sheet') as HTMLElement | null
  if (!pristine) return

  const footer = pristine.querySelector('.sheet-footer') as HTMLElement | null
  const footerHeight = footer ? footer.offsetHeight : 0

  container.replaceChildren()
  paginateLetter(container, pristine, footerHeight, {
    mode: 'internal',
    targetPages: targetPages(),
  })
  updateScale()
}

function startRendering(): void {
  renderPages()

  // Wait for the Sultan faces themselves (not just fonts.ready) so the
  // pagination measures with the real font metrics.
  if (document.fonts?.load) {
    Promise.all([
      document.fonts.load('16px "Sultan Normal"'),
      document.fonts.load('16px "Sultan Bold"'),
      document.fonts.ready,
    ])
      .then(async () => {
        await nextTick()
        renderPages()
      })
      .catch(() => {
        renderPages()
      })
  }
}

watch(
  () => props.letter,
  async () => {
    await nextTick()
    renderPages()
  },
  { deep: true },
)

onMounted(() => {
  startRendering()

  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(updateScale)
    if (wrapRef.value) observer.observe(wrapRef.value)
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<template>
  <div ref="wrapRef" class="letter-quick-preview">
    <div class="quick-preview-canvas" :style="{ height: `${scaledHeight}px` }">
      <div
        ref="pagesRef"
        class="quick-preview-pages"
        :style="{ transform: `translateX(${offsetX}px) scale(${scale})` }"
      ></div>
    </div>

    <div ref="templateRef" class="quick-preview-template" aria-hidden="true">
      <div class="sheet">
        <div class="page-top-spacer mt-48"></div>

        <div class="content-wrapper mx-20">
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
            <pre class="ms-5 font-sultann">الملف - {{ letter.id ?? '—' }}</pre>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
.letter-quick-preview {
  width: 100%;
  direction: rtl;
}

.quick-preview-template {
  position: absolute;
  top: 0;
  left: -10000px;
  width: 210mm;
  visibility: hidden;
  pointer-events: none;
}

.quick-preview-canvas {
  position: relative;
  width: 100%;
  overflow: hidden;
}

.quick-preview-pages {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  width: 210mm;
  direction: ltr;
  transform-origin: top left;
}

.letter-quick-preview .sheet {
  position: relative;
  direction: rtl;
  color: #000000;
  width: 210mm;
  min-height: 297mm;
  margin: 0;
  padding-bottom: 7rem;
  background: #ffffff;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  font-family: 'Sultan Normal', sans-serif;
}

.letter-quick-preview .sheet-page-number {
  position: absolute;
  left: 0.75rem;
  bottom: 0.5rem;
  font-family: 'Sultan Normal', Tahoma, sans-serif;
  font-size: 12px;
  line-height: 1;
  color: #6b7280;
}

.letter-quick-preview .content-wrapper.shrunk,
.letter-quick-preview .content-wrapper.shrunk * {
  line-height: calc(var(--lh, 1) * 1.9) !important;
}

.letter-quick-preview .font-sultanb {
  font-family: 'Sultan Bold', 'Sultan Normal', sans-serif;
}

.letter-quick-preview .font-sultann {
  font-family: 'Sultan Normal', sans-serif;
}

.letter-quick-preview .letter-subject,
.letter-quick-preview .letter-subject * {
  font-family: 'Sultan Bold', 'Sultan Normal', sans-serif !important;
  font-weight: bold !important;
}

.letter-quick-preview .sheet b,
.letter-quick-preview .sheet strong,
.letter-quick-preview .sheet h1,
.letter-quick-preview .sheet h2,
.letter-quick-preview .sheet h3,
.letter-quick-preview .sheet h4,
.letter-quick-preview .sheet h5,
.letter-quick-preview .sheet h6 {
  font-weight: normal;
}

.letter-quick-preview .letter-body {
  text-justify: inter-word;
  text-align-last: start;
}

.letter-quick-preview .letter-body ol,
.letter-quick-preview .letter-body ul {
  list-style: none !important;
  padding-inline-start: 0 !important;
  margin: 0;
}

.letter-quick-preview .letter-body ol {
  counter-reset: bullet-item;
}

.letter-quick-preview .letter-body li {
  position: relative;
  padding-inline-start: 3.25rem;
}

.letter-quick-preview .letter-body ul li::before {
  content: '•';
  position: absolute;
  inset-inline-start: 1rem;
  top: 0;
  font-family: 'Sultan Normal', sans-serif;
}

.letter-quick-preview .letter-body ol li::before {
  counter-increment: bullet-item;
  content: counter(bullet-item) '.';
  position: absolute;
  inset-inline-start: 0.8rem;
  top: 0;
  font-family: 'Sultan Normal', sans-serif;
}

.letter-quick-preview .letter-body li > p {
  margin: 0 !important;
}

.letter-quick-preview .quick-preview-pages .sheet:first-of-type .letter-body > span > p:first-child,
.letter-quick-preview .quick-preview-pages .sheet:first-of-type .letter-body > p:first-child {
  text-indent: 1.25rem;
}

.letter-quick-preview table {
  border-collapse: separate !important;
  border-spacing: 0 !important;
  border: 1px solid #000 !important;
  width: 100%;
  margin: 0 auto;
}

.letter-quick-preview td {
  border: 1px solid #000 !important;
  padding: 6px 10px;
  height: 2.5rem;
  vertical-align: top;
}

.letter-quick-preview .letter-body td,
.letter-quick-preview .letter-body th {
  border-top-color: #d4d4d8 !important;
  border-bottom-color: #d4d4d8 !important;
}

.letter-quick-preview th {
  background: #f3f4f6;
  border: 1px solid #000 !important;
  padding: 6px 10px;
  height: 2.5rem;
  vertical-align: top;
}

.letter-quick-preview .letter-body table,
.letter-quick-preview .letter-body tr:first-child > td,
.letter-quick-preview .letter-body tr:first-child > th {
  border-top-color: #000 !important;
}

.letter-quick-preview .letter-body tr:last-child > td,
.letter-quick-preview .letter-body tr:last-child > th {
  border-bottom-color: #000 !important;
}
</style>
