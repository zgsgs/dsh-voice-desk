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

/**
 * Paint `text` inside `root`. Returns false when the API is unavailable or the
 * sentence cannot be located (cleaned/paraphrased text, collapsed block).
 */
export function highlightSpokenText(root: Node, text: string): boolean {
  if (!supportsHighlightApi()) return false
  const range = findSpokenRange(root, text)
  if (range === null) return false
  const css = CSS as unknown as HighlightApi
  css.highlights!.set(HIGHLIGHT_NAME, new (css.Highlight as HighlightCtor)(range))
  return true
}

export function clearSpokenHighlight(): void {
  if (!supportsHighlightApi()) return
  ;(CSS as unknown as HighlightApi).highlights!.delete(HIGHLIGHT_NAME)
}

export const SPEAKING_HIGHLIGHT_NAME = HIGHLIGHT_NAME
