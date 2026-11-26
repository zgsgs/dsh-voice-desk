/**
 * Sentence-level highlight for the reply that is currently being read.
 *
 * The harness renders assistant messages; we must not mutate its DOM. The CSS
 * Custom Highlight API paints a Range without touching the tree, so the reply
 * stays fully owned by the host and uninstalling the plugin leaves no residue.
 *
 * Matching is whitespace-insensitive: the speech pipeline strips Markdown, so
 * "**已推送** 到 GitHub" spoken as "已推送 到 GitHub" still maps back to the
 * rendered text node.
 */

const HIGHLIGHT_NAME = 'dshv-speaking'

/** Characters that carry no spoken value; ignore them when matching. */
const IGNORED = /[\s\u200b\u200c\u200d\ufeff]/

export interface TextPoint {
  node: Text
  /** Offset inside `node` (UTF-16 code unit). */
  offset: number
}

export interface TextIndex {
  /** Whitespace-stripped text, one char per point. */
  chars: string
  points: TextPoint[]
}

/** Collapse everything that does not affect what is heard. */
export function normalizeForMatch(text: string): string {
  let out = ''
  for (const ch of text) {
    if (IGNORED.test(ch)) continue
    out += ch
  }
  return out.toLowerCase()
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT'])

function isSkipped(node: Node): boolean {
  let el: Node | null = node.parentNode
  while (el !== null) {
    if (el.nodeType === 1) {
      const e = el as Element
      if (SKIP_TAGS.has(e.tagName)) return true
      // Our own overlay/caption must never be highlighted, and neither should
      // the composer where the user's draft repeats the same words.
      if (e.hasAttribute('data-dshv') || e.classList.contains('dshv-panel')) return true
    }
    el = el.parentNode
  }
  return false
}

/** Flatten visible text under `root` into a searchable index. */
export function buildTextIndex(root: Node): TextIndex {
  const doc = root.ownerDocument ?? (root as Document)
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */)
  const chars: string[] = []
  const points: TextPoint[] = []
  let node = walker.nextNode() as Text | null
  while (node !== null) {
    if (!isSkipped(node)) {
      const data = node.data
      for (let i = 0; i < data.length; i += 1) {
        const ch = data[i]
        if (IGNORED.test(ch)) continue
        chars.push(ch)
        points.push({ node, offset: i })
      }
    }
    node = walker.nextNode() as Text | null
  }
  return { chars: chars.join('').toLowerCase(), points }
}

/**
 * Find the last occurrence of `needle` under `root` and return a Range that
 * covers it. "Last" because the newest assistant reply sits at the bottom of
 * the transcript; older duplicates are already scrolled away.
 */
export function findSpokenRange(root: Node, needle: string): Range | null {
  const target = normalizeForMatch(needle)
  if (target === '') return null
  const { chars, points } = buildTextIndex(root)
  if (chars === '') return null
  const at = chars.lastIndexOf(target)
  if (at < 0) return null
  const start = points[at]
  const endPoint = points[at + target.length - 1]
  if (start === undefined || endPoint === undefined) return null
  const range = root.ownerDocument!.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(endPoint.node, endPoint.offset + 1)
  return range
}

type HighlightCtor = new (...ranges: Range[]) => unknown

interface HighlightApi {
  highlights?: Map<string, unknown>
  Highlight?: HighlightCtor
}

/** True when the browser can paint a Range without touching the DOM. */
export function supportsHighlightApi(): boolean {
  if (typeof CSS === 'undefined') return false
  const css = CSS as unknown as HighlightApi
  return typeof css.Highlight === 'function' && css.highlights instanceof Map
}

/* --- fallback overlay ------------------------------------------------------
 * The DSH desktop shell's Electron build does not expose CSS.Highlight /
 * CSS.highlights, even though the ::highlight rule parses. Painting a Range
 * therefore does nothing there. The fallback draws fixed rectangles over the
 * Range's client rects in a pointer-events:none layer: the host text nodes
 * stay untouched, and the boxes can be repositioned when the transcript
 * scrolls.
 */
const OVERLAY_ID = 'dshv-speaking-overlay'
let overlayRange: Range | null = null
let overlayListening = false
let overlayRaf: number | null = null

function speakOverlayHost(doc: Document): HTMLElement {
  let host = doc.getElementById(OVERLAY_ID)
  if (host === null) {
    host = doc.createElement('div')
    host.id = OVERLAY_ID
    host.setAttribute('data-dshv', 'speaking-overlay')
    host.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:9998;overflow:hidden;contain:layout style;'
    doc.body.appendChild(host)
  }
  return host
}

function drawOverlayRects(host: HTMLElement, range: Range): boolean {
  const rects = typeof range.getClientRects === 'function' ? range.getClientRects() : null
  if (rects === null || rects.length === 0) return false
  const doc = host.ownerDocument
  const nodes: HTMLElement[] = []
  for (let i = 0; i < rects.length; i += 1) {
    const rect = rects[i]
    if (rect.width < 1 || rect.height < 1) continue
    const box = doc.createElement('div')
    box.className = 'dshv-speaking-rect'
    box.setAttribute('data-dshv', 'speaking-rect')
    box.style.left = `${rect.left}px`
    box.style.top = `${rect.top}px`
    box.style.width = `${rect.width}px`
    box.style.height = `${rect.height}px`
    nodes.push(box)
  }
  if (nodes.length === 0) return false
  host.replaceChildren(...nodes)
  return true
}

function overlayTick(): void {
  overlayRaf = null
  if (overlayRange === null) return
  redrawOverlay()
  scheduleOverlayLoop()
}

function scheduleOverlayLoop(): void {
  if (overlayRaf !== null) return
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return
  overlayRaf = window.requestAnimationFrame(overlayTick)
}

function redrawOverlay(): void {
  if (overlayRange === null) return
  const doc = overlayRange.startContainer.ownerDocument
  if (doc === null) return
  const host = doc.getElementById(OVERLAY_ID)
  if (host === null) return
  if (!drawOverlayRects(host, overlayRange)) host.replaceChildren()
}

function clearOverlay(): void {
  overlayRange = null
  if (overlayRaf !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(overlayRaf)
  }
  overlayRaf = null
  if (typeof document !== 'undefined') document.getElementById(OVERLAY_ID)?.remove()
  if (overlayListening && typeof window !== 'undefined') {
    window.removeEventListener('scroll', redrawOverlay, true)
    window.removeEventListener('resize', redrawOverlay)
    overlayListening = false
  }
}

function rangeVisible(range: Range): boolean {
  if (typeof window === 'undefined' || typeof range.getClientRects !== 'function') return true
  const rects = range.getClientRects()
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i]
    if (r.width > 0 && r.height > 0
      && r.bottom > 0 && r.top < window.innerHeight
      && r.right > 0 && r.left < window.innerWidth) return true
  }
  return false
}

/** Keep the spoken sentence in view; only scroll when it is fully off-screen. */
function revealRange(range: Range): void {
  if (rangeVisible(range)) return
  const start = range.startContainer
  const el = start.nodeType === 1 ? start as Element : start.parentElement
  if (el === null || typeof el.scrollIntoView !== 'function') return
  try {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
  } catch {
    try { el.scrollIntoView() } catch { /* jsdom / detached node */ }
  }
}

function paintOverlay(range: Range): boolean {
  const doc = range.startContainer.ownerDocument
  if (doc === null || doc.body === null) return false
  const host = speakOverlayHost(doc)
  if (!drawOverlayRects(host, range)) {
    host.remove()
    return false
  }
  overlayRange = range
  if (!overlayListening && typeof window !== 'undefined') {
    window.addEventListener('scroll', redrawOverlay, true)
    window.addEventListener('resize', redrawOverlay)
    overlayListening = true
  }
  scheduleOverlayLoop()
  return true
}

/**
 * Paint `text` inside `root`. Uses the CSS Custom Highlight API when the shell
 * supports it, otherwise the overlay fallback. Returns false only when the
 * sentence cannot be located (cleaned/paraphrased text, collapsed block).
 */
export function highlightSpokenText(root: Node, text: string): boolean {
  const range = findSpokenRange(root, text)
  if (range === null) return false
  if (supportsHighlightApi()) {
    clearOverlay()
    const css = CSS as unknown as HighlightApi
    css.highlights!.set(HIGHLIGHT_NAME, new (css.Highlight as HighlightCtor)(range))
    revealRange(range)
    return true
  }
  const painted = paintOverlay(range)
  if (painted) revealRange(range)
  return painted
}

export function clearSpokenHighlight(): void {
  clearOverlay()
  if (!supportsHighlightApi()) return
  ;(CSS as unknown as HighlightApi).highlights!.delete(HIGHLIGHT_NAME)
}

export const SPEAKING_HIGHLIGHT_NAME = HIGHLIGHT_NAME
