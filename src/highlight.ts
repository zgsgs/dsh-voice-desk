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

import { applyHighlightTheme } from './highlight-settings.ts'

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

export interface SpokenMatch {
  range: Range
  /** Offset of the first matched character in the normalized index. */
  start: number
  /** Normalized character length of the match. */
  length: number
}

/** Which sentence the audio is currently speaking, used to keep matching in order. */
export interface SpokenFrame {
  sessionId: string
  seq: number
  /** Assistant message being replayed; omit for auto playback (newest reply). */
  messageId?: string
}

interface SpeechCursor {
  sessionId: string
  seq: number
  /** '' for auto playback, otherwise the pinned assistant message. */
  scope: string
  /** Normalized offset immediately after the last matched sentence. */
  end: number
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
      // Our own highlight wrappers/caption must never be highlighted, and neither should
      // the composer where the user's draft repeats the same words. Most importantly,
      // never paint the reader's own prompt: DSH keeps user text in a bubble, and a
      // spoken image title may exist there but not in the rendered assistant reply.
      if (e.hasAttribute('data-dshv') || e.classList.contains('dshv-panel')) return true
      if (e.hasAttribute('data-message-bubble')) return true
    }
    el = el.parentNode
  }
  return false
}

/** Flatten visible text under one or more roots into a searchable index. */
export function buildTextIndex(root: Node | readonly Node[]): TextIndex {
  const roots = Array.isArray(root) ? root : [root]
  const first = roots[0]
  const doc = first?.ownerDocument ?? (first as Document | undefined)
  const chars: string[] = []
  const points: TextPoint[] = []
  for (const item of roots) {
    if (doc === null || item === null) continue
    const walker = doc.createTreeWalker(item, 4 /* NodeFilter.SHOW_TEXT */)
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
  }
  return { chars: chars.join('').toLowerCase(), points }
}

/**
 * Find the last occurrence of `needle` under `root` when no cursor is given.
 * With `after`, find the first occurrence at or after that normalized offset:
 * spoken sentences arrive in order, so a short word must not match a later
 * duplicate elsewhere in the page.
 */
export function findSpokenMatch(
  root: Node | readonly Node[],
  needle: string,
  after?: number,
): SpokenMatch | null {
  const target = normalizeForMatch(needle)
  if (target === '') return null
  const { chars, points } = buildTextIndex(root)
  if (chars === '') return null
  const from = after === undefined ? -1 : Math.max(0, after)
  const at = from < 0 ? chars.lastIndexOf(target) : chars.indexOf(target, from)
  if (at < 0) return null
  const start = points[at]
  const endPoint = points[at + target.length - 1]
  if (start === undefined || endPoint === undefined) return null
  const range = start.node.ownerDocument.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(endPoint.node, endPoint.offset + 1)
  return { range, start: at, length: target.length }
}

/**
 * Find the last occurrence of `needle` under `root` and return a Range that
 * covers it. "Last" because the newest assistant reply sits at the bottom of
 * the transcript; older duplicates are already scrolled away.
 */
export function findSpokenRange(root: Node | readonly Node[], needle: string): Range | null {
  return findSpokenMatch(root, needle)?.range ?? null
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

/* --- inline fallback -------------------------------------------------------
 * The DSH desktop shell exposes neither CSS.Highlight nor CSS.highlights. Its
 * Electron build therefore cannot paint a Range through the Custom Highlight
 * API, and a fixed overlay looks detached from the transcript while scrolling.
 * Fallback: wrap only the text nodes intersecting the current sentence in
 * inline spans. The span scrolls with its paragraph, inherits the transcript
 * typography, and is unwrapped before the next sentence is located.
 */
const INLINE_SELECTOR = '[data-dshv="speaking-inline"]'
let inlineWraps: HTMLElement[] = []

/** Remove wrappers and merge the text nodes back into their parents. */
function clearInlineHighlight(): void {
  for (const span of inlineWraps) {
    const parent = span.parentNode
    if (parent === null) continue
    while (span.firstChild !== null) parent.insertBefore(span.firstChild, span)
    parent.removeChild(span)
    if (typeof parent.normalize === 'function') parent.normalize()
  }
  inlineWraps = []
}

/** Wrap the text segments covered by `range` without replacing their content. */
function paintInline(range: Range): boolean {
  const common = range.commonAncestorContainer
  const doc = common.ownerDocument ?? (common as Document)
  if (doc === null) return false
  const nodes: Text[] = []
  if (common.nodeType === 3 /* Node.TEXT_NODE */) {
    nodes.push(common as Text)
  } else {
    const walker = doc.createTreeWalker(common, 4 /* NodeFilter.SHOW_TEXT */)
    let node = walker.nextNode() as Text | null
    while (node !== null) {
      try {
        if (range.intersectsNode(node)) nodes.push(node)
      } catch {
        // Detached / cross-document nodes are not paintable.
      }
      node = walker.nextNode() as Text | null
    }
  }
  const spans: HTMLElement[] = []
  for (const text of nodes) {
    if (text.parentNode === null) continue
    let start = 0
    let end = text.data.length
    if (text === range.startContainer) start = range.startOffset
    if (text === range.endContainer) end = range.endOffset
    if (start >= end) continue
    let target = text
    if (start > 0) target = text.splitText(start)
    if (target.data.length > end - start) target.splitText(end - start)
    if (target.data.length === 0) continue
    const span = doc.createElement('span')
    span.className = 'dshv-speaking-inline'
    span.setAttribute('data-dshv', 'speaking-inline')
    target.parentNode.insertBefore(span, target)
    span.appendChild(target)
    spans.push(span)
  }
  inlineWraps = spans
  return spans.length > 0
}

/** How long a manual scroll suppresses auto-follow for the next sentence. */
export const AUTO_FOLLOW_PAUSE_MS = 4000
let lastUserScrollAt: number | null = null
let scrollIntentListening = false

function markUserScroll(): void {
  lastUserScrollAt = Date.now()
}

function userScrolledRecently(): boolean {
  return lastUserScrollAt !== null && Date.now() - lastUserScrollAt < AUTO_FOLLOW_PAUSE_MS
}

function listenForScrollIntent(): void {
  if (scrollIntentListening || typeof window === 'undefined') return
  window.addEventListener('wheel', markUserScroll, { passive: true, capture: true })
  window.addEventListener('touchmove', markUserScroll, { passive: true, capture: true })
  scrollIntentListening = true
}

function stopListeningForScrollIntent(): void {
  if (!scrollIntentListening || typeof window === 'undefined') return
  window.removeEventListener('wheel', markUserScroll, true)
  window.removeEventListener('touchmove', markUserScroll, true)
  scrollIntentListening = false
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
  // A manual scroll means the user is reading elsewhere. Do not yank the
  // transcript back on the next sentence; resume after a short pause.
  if (userScrolledRecently()) return
  const start = range.startContainer
  const host = start.nodeType === 1 ? start as Element : start.parentElement
  const wrapped = host !== null && typeof host.closest === 'function'
    ? host.closest(INLINE_SELECTOR)
    : null
  const el = wrapped?.parentElement ?? host
  if (el === null || typeof el.scrollIntoView !== 'function') return
  try {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
  } catch {
    try { el.scrollIntoView() } catch { /* jsdom / detached node */ }
  }
}

let speechCursor: SpeechCursor | null = null

/** Reset the ordered matching cursor when playback restarts or stops. */
export function resetSpokenCursor(): void {
  speechCursor = null
}

/**
 * Find the replay button that owns this playback. Real DSH renders one
 * `[data-chat-turn]` block for the reply body and another for the action/cost
 * footer that carries the button; the body is the previous sibling with the
 * same turn id, not the button's ancestor.
 */
function findReplayAnchor(scope: ParentNode, messageId?: string): Element | null {
  const buttons = Array.from(scope.querySelectorAll<HTMLElement>('.dshv-replay'))
  if (messageId !== undefined) {
    return buttons.find((button) => button.dataset.dshvReplayMessage === messageId) ?? null
  }
  return buttons.length > 0 ? buttons[buttons.length - 1] : null
}

/** Text of a flow block, ignoring action rows / cost summaries. */
function blockText(el: Element): string {
  const text = (el as HTMLElement).innerText ?? el.textContent ?? ''
  return text.replace(/\s+/g, ' ').trim()
}

function isCostBlock(el: Element): boolean {
  return /^本轮费用\s*≈/.test(blockText(el))
}

/**
 * All rendered assistant blocks that belong to the same turn as the button.
 * Returning several siblings (instead of one ancestor) keeps sentences that
 * span separate Markdown blocks searchable in DOM order.
 */
function turnContentBlocks(anchor: Element): Element[] | null {
  const footer = anchor.closest('[data-chat-turn]')
  if (footer === null) return null
  const turn = footer.getAttribute('data-chat-turn')
  const parent = footer.parentElement
  if (turn === null || parent === null) return null
  const blocks = Array.from(parent.children).filter((el) => {
    if (el === footer) return false
    if (el.getAttribute('data-chat-turn') !== turn) return false
    if (el.querySelector('.dshv-replay') !== null) return false
    if (el.hasAttribute('data-message-bubble') || el.querySelector('[data-message-bubble]') !== null) return false
    if (isCostBlock(el)) return false
    const kind = el.getAttribute('data-chat-flow-kind')
    if (kind !== null) return kind === 'assistant-step' && blockText(el) !== ''
    return blockText(el) !== ''
  })
  if (blocks.length > 0) return blocks
  // Some shells put the body in the immediate previous sibling without a turn
  // id. Use it only when it is clearly content, never action/footer/cost.
  const prev = footer.previousElementSibling
  if (prev !== null
    && prev.querySelector('.dshv-replay') === null
    && prev.querySelector('[data-message-bubble]') === null
    && !isCostBlock(prev)
    && blockText(prev) !== '') {
    return [prev]
  }
  return null
}

/**
 * Narrow the search to one assistant reply. Manual replay pins a specific
 * message via the button marker; auto playback follows the newest replay
 * button. The old `data-chat-node-key` path remains as a harness fallback.
 */
function resolveSpeechRoot(root: Node, messageId?: string): Node | Node[] | null {
  if (typeof (root as Element).querySelectorAll !== 'function') return root
  const scope = root as ParentNode
  const anchor = findReplayAnchor(scope, messageId)
  if (anchor !== null) return turnContentBlocks(anchor)
  if (messageId !== undefined) {
    const nodes = scope.querySelectorAll('[data-chat-node-key]')
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      const node = nodes[i]
      if (!(node instanceof Element) || !node.dataset.chatNodeKey?.includes(messageId)) continue
      const turn = node.closest('[data-chat-turn]')
      return turn ?? node
    }
    // The pinned message is virtualized away or already replaced: do not fall
    // back to the page, or the highlight lands on a newer/older duplicate.
    return null
  }
  const turns = scope.querySelectorAll('[data-chat-turn]')
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i]
    if (!(turn instanceof Element)) continue
    if (turn.hasAttribute('hidden') || turn.closest('[hidden], [data-turn-process-hidden]') !== null) continue
    return turn
  }
  return root
}

function locateSpokenText(root: Node, text: string, frame?: SpokenFrame): SpokenMatch | null {
  if (frame === undefined) return findSpokenMatch(root, text)
  const scoped = resolveSpeechRoot(root, frame.messageId)
  if (scoped === null) return null
  const previous = speechCursor
  const scope = frame.messageId ?? ''
  const sessionChanged = previous === null || previous.sessionId !== frame.sessionId
  const scopeChanged = previous !== null && previous.scope !== scope
  const sequenceRestarted = previous !== null && frame.seq <= previous.seq
  if (sessionChanged || scopeChanged || sequenceRestarted) {
    // Start of a new playback: anchor on the newest occurrence of the first
    // sentence inside this turn, then move forward from there.
    const match = findSpokenMatch(scoped, text)
    if (match !== null) speechCursor = {
      sessionId: frame.sessionId,
      seq: frame.seq,
      scope,
      end: match.start + match.length,
    }
    return match
  }
  let match = findSpokenMatch(scoped, text, previous.end)
  if (match === null) {
    // The transcript was re-rendered (or the cursor belongs to an older turn).
    // Re-anchor once instead of leaving the highlight stuck behind.
    match = findSpokenMatch(scoped, text)
    if (match !== null) {
      speechCursor = {
        sessionId: frame.sessionId,
        seq: frame.seq,
        scope,
        end: match.start + match.length,
      }
      return match
    }
    return null
  }
  speechCursor = {
    sessionId: frame.sessionId,
    seq: frame.seq,
    scope,
    end: match.start + match.length,
  }
  return match
}

/**
 * Paint `text` inside `root`. Uses the CSS Custom Highlight API when the shell
 * supports it, otherwise inline wrappers. Returns false only when the
 * sentence cannot be located (cleaned/paraphrased text, collapsed block).
 */
export function highlightSpokenText(
  root: Node,
  text: string,
  frame?: SpokenFrame,
): boolean {
  // Drop the previous sentence first: its wrappers are skipped by the index,
  // so leaving them in place would hide the next sentence from matching.
  clearInlineHighlight()
  const match = locateSpokenText(root, text, frame)
  if (match === null) return false
  const range = match.range
  applyHighlightTheme()
  if (supportsHighlightApi()) {
    const css = CSS as unknown as HighlightApi
    css.highlights!.set(HIGHLIGHT_NAME, new (css.Highlight as HighlightCtor)(range))
    listenForScrollIntent()
    revealRange(range)
    return true
  }
  const painted = paintInline(range)
  if (painted) {
    listenForScrollIntent()
    revealRange(range)
  }
  return painted
}

export function clearSpokenHighlight(): void {
  clearInlineHighlight()
  stopListeningForScrollIntent()
  lastUserScrollAt = null
  if (!supportsHighlightApi()) return
  ;(CSS as unknown as HighlightApi).highlights!.delete(HIGHLIGHT_NAME)
}

export const SPEAKING_HIGHLIGHT_NAME = HIGHLIGHT_NAME

/** Test hook: clear the manual-scroll pause between cases. */
export function __resetScrollIntent(): void {
  lastUserScrollAt = null
  stopListeningForScrollIntent()
}
