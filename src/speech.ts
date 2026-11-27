/**
 * Speech shaping: turn assistant Markdown into something that sounds right
 * when read aloud.
 *
 * `cleanForSpeech`: deterministic Markdown -> spoken plain text. Tables,
 * images and chart fences are never read themselves; their authored caption
 * is the only speech. `SpeechStreamShaper` applies the same rule to token
 * deltas, so first playback and manual replay speak the same text.
 */

import briefRules from './brief-rules.zh.json' with { type: 'json' }

export interface SpeechOptions {
  /** Strip Markdown before speaking (default true). */
  clean?: boolean
  /** English handling: `read` (default) speaks English — the queue routes it
   *  to the English voice; `skip` drops English sentences (Chinese-only). */
  english?: 'read' | 'skip'
  /** `read` reads the reply; `brief` speaks a short human summary. */
  mode?: 'read' | 'brief'
}

const DEFAULTS = {
  english: 'read' as const,
  mode: 'read' as const,
}

const EMOJI_WORDS: Array<[RegExp, string]> = [
  [/✅/gu, '完成'],
  [/✔️?/gu, '完成'],
  [/❌/gu, '失败'],
  [/⚠️?/gu, '注意'],
  [/🔴/gu, '高优先级'],
  [/🟠/gu, '待确认'],
  [/🟡/gu, '待确认'],
  [/🟢/gu, '已完成'],
  [/⚪/gu, '已驳回'],
  [/📌|📍/gu, ''],
  [/🚀/gu, ''],
]

const EMOJI_ALL = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu

/** `| a | b |` line (at least one pipe on each side). */
const TABLE_ROW = /^\s*\|.*\|\s*$/
const TABLE_SEP_CELL = /^:?-{2,}:?$/

/** Fenced visual blocks: skip the diagram itself, read its caption if any. */
const VISUAL_FENCE_LANGS = new Set([
  'mermaid', 'chart', 'charts', 'graph', 'flow', 'flowchart', 'plantuml',
  'vega', 'vega-lite', 'echarts', 'diagram', 'svg',
])
/** A line that is only one image: its description may follow on the next line. */
const IMAGE_ONLY_LINE = /^\s*(?:!\[[^\]]*\]\([^)]*\)|!\[[^\]]*\]\[[^\]]*\]|<img\b[^>]*>)\s*$/iu
/**
 * Noise that must never be spoken: links (with or without a scheme), e-mail
 * addresses and local file paths. Reading them character by character is both
 * useless and annoying, so they are removed whole.
 */
const NOISE: Array<[RegExp, string]> = [
  // <https://...> autolinks
  [/<((?:https?|ftp):\/\/[^>]+)>/giu, ''],
  // schemes
  [/\b(?:https?|ftp|file|ssh):\/\/[^\s<>"'，。；、）]+/giu, ''],
  // www.
  [/\bwww\.[^\s<>"'，。；、）]+/giu, ''],
  // e-mail (before bare domains, so the whole address goes)
  [/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/gu, ''],
  // git@host:owner/repo
  [/\b[\w.-]+@[\w.-]+:[^\s<>"'，。；、）]+/gu, ''],
  // bare domains, optionally with a path
  [
    /\b(?:[a-z0-9-]+\.)+(?:com|cn|net|org|io|dev|app|ai|me|co|xyz|edu|gov|top|site|tech|link|run|sh)(?:\/[^\s<>"'，。；、）]*)?/giu,
    '',
  ],
  // POSIX absolute paths (~/..., /Users/..., /tmp/...)
  [/(?:^|\s)(?:~|\/(?:Users|home|var|tmp|opt|etc|Volumes|private))\/[^\s<>"'，。；、）]*/gu, ' '],
  // Windows paths
  [/\b[A-Za-z]:\\[^\s<>"'，。；、）]*/gu, ''],
]

/** Generic image labels are not captions; reading them adds no information. */
const GENERIC_IMAGE_CAPTION = /^(?:image|img|photo|picture|chart|graph|diagram|screenshot|图片|图像|照片|图表|表格|示意图|流程图|截图|图\s*\d+|表\s*\d+)$/iu

function plainCaption(value: string): string {
  return value
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const HTML_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '—', ndash: '–', hellip: '…', middot: '·', times: '×',
  copy: '©', reg: '®', trade: '™', rarr: '→', larr: '←', uarr: '↑', darr: '↓',
}

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|\w+);/giu, (all, name: string) => {
    if (name[0] === '#') {
      const code = name[1]?.toLowerCase() === 'x'
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : all
    }
    return HTML_ENTITIES[name.toLowerCase()] ?? all
  })
}

/** Use the image title (hover) first, then a descriptive alt text. */
export function imageCaption(alt: string, destination: string): string {
  const titleMatch = /(?:^|\s)(?:"([^"]*)"|'([^']*)'|“([^”]*)”)\s*$/u.exec(destination)
  const title = plainCaption(titleMatch?.[1] ?? titleMatch?.[2] ?? titleMatch?.[3] ?? '')
  const altText = plainCaption(alt)
  for (const candidate of [title, altText]) {
    if (candidate.length < 2) continue
    if (GENERIC_IMAGE_CAPTION.test(candidate)) continue
    if (/^https?:\/\/|^\/[^ ]+|^\.\.[^ ]+/.test(candidate)) continue
    if (/\.(?:png|jpe?g|gif|webp|svg|avif)$/iu.test(candidate)) continue
    return candidate
  }
  return ''
}

/** Split a Markdown image into its alt and hover title, if present. */
function markdownImageParts(line: string): { alt: string; title: string } | null {
  const inline = /!\[([^\]]*)\]\(([^)]*)\)/u.exec(line)
  if (inline) {
    const destination = inline[2]
    const titleMatch = /(?:^|\s)(?:"([^"]*)"|'([^']*)'|“([^”]*)”)\s*$/u.exec(destination)
    return {
      alt: plainCaption(inline[1]),
      title: plainCaption(titleMatch?.[1] ?? titleMatch?.[2] ?? titleMatch?.[3] ?? ''),
    }
  }
  const reference = /!\[([^\]]*)\]\[[^\]]*\]/u.exec(line)
  return reference ? { alt: plainCaption(reference[1]), title: '' } : null
}

/** A visible caption line directly before/after a visual block. */
const CAPTION_LINE = /^(?:表格|图表|流程图|示意图|图片|照片|图|表)\s*(?:说明|注释|注|标题)?\s*[：:]\s*(.+)$/u
/** A visible caption specifically for an image (not a table/chart). */
const IMAGE_CAPTION_LINE = /^(?:图片|照片|图注|图)\s*(?:说明|注释|注|标题)?\s*[：:]\s*(.+)$/u
/** A visible caption specifically for a table (not a chart/image). */
const TABLE_CAPTION_LINE = /^(?:表格|表)\s*(?:说明|注释|注|标题)?\s*[：:]\s*(.+)$/u
/** A line that is only a legacy caption label, with no explanation. */
const CAPTION_LABEL_ONLY = /^(?:图片|照片|图注|图表|流程图|示意图|表格|表|图)\s*(?:说明|注释|注|标题)?\s*[：:]?\s*$/u
/** Prefix of a caption that may still be arriving in token deltas. */
const CAPTION_PREFIX_START = /^(?:图片|照片|图注|图表|流程图|流程|流|示意图|示意|示|表格|表|图)/u

function captionLine(value: string | undefined): string | null {
  if (!value) return null
  const match = CAPTION_LINE.exec(value.trim())
  return match?.[1]?.trim() || null
}

function imageCaptionLine(value: string | undefined): string | null {
  if (!value) return null
  const match = IMAGE_CAPTION_LINE.exec(value.trim())
  return match?.[1]?.trim() || null
}

function tableCaptionLine(value: string | undefined): string | null {
  if (!value) return null
  const match = TABLE_CAPTION_LINE.exec(value.trim())
  return match?.[1]?.trim() || null
}

/**
 * If a whole block is one visible caption line, return the spoken content
 * after the label; otherwise null. Used by replay to drop a duplicate
 * post-caption when the visual block already carried a title.
 */
export function captionOnlyText(value: string): string | null {
  const text = String(value ?? '').trim()
  if (!text || text.includes('\n')) return null
  return captionLine(text)
}

/** Hidden caption written by the generator: <!-- dshv: ... --> */
function dshvComment(line: string): string | null {
  const match = /^\s*<!--\s*dshv(?:oice)?\s*:\s*(.*?)\s*-->\s*$/iu.exec(line)
  return match?.[1]?.trim() || null
}

function figureSpeechText(block: string): string {
  const img = /<img\b([^>]*)>/iu.exec(block)
  const title = img ? htmlAttr(img[1], 'title') : ''
  const alt = img ? htmlAttr(img[1], 'alt') : ''
  const titleText = title ? imageCaption('', `"${title}"`) : ''
  const altText = imageCaption(alt, '')
  const caption = /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/iu.exec(block)
  const captionText = caption ? cleanParagraph([caption[1]]) : ''
  return titleText || captionText || altText
}

function isVisualFence(lang: string): boolean {
  return VISUAL_FENCE_LANGS.has(lang.toLowerCase())
}

function htmlAttr(attrs: string, name: string): string {
  const re = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'iu')
  const m = re.exec(attrs)
  return m?.[1] ?? m?.[2] ?? ''
}

function stripInline(s: string): string {
  let out = decodeHtmlEntities(s)
    .replace(/<!--[\s\S]*?-->/gu, '')
    .replace(/<br\s*\/?>/giu, ' ')
    .replace(/<img\b([^>]*)>/giu, (_all, attrs: string) => {
      const title = htmlAttr(attrs, 'title')
      return imageCaption(htmlAttr(attrs, 'alt'), title ? `"${title}"` : '')
    })
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/u, '')
    .replace(/\[[ xX]\]\s+/gu, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/!\[([^\]]*)\]\(([^)]*)\)/g, (_all, alt: string, destination: string) =>
      imageCaption(alt, destination))
    .replace(/!\[([^\]]*)\]\[[^\]]*\]/gu, (_all, alt: string) => imageCaption(alt, ''))
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\[[^\]]*\]/gu, '$1')
    .replace(/\[\^[^\]]+\]/gu, '')
  for (const [re, replacement] of NOISE) out = out.replace(re, replacement)
  // Trailing punctuation left behind by a removed link ("见 github.com/a。").
  return out
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/<>/g, '')
    .replace(/[（(]\s*[)）]/g, '')
    .replace(/\s+([，。！？；：、,.!?;:])/g, '$1')
}

function cellText(cell: string): string {
  return stripInline(cell.trim()).trim()
}

function parseTable(block: string[]): string[][] {
  return block.map((line) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map(cellText),
  )
}

function toNumber(cell: string): number | null {
  const cleaned = cell.replace(/[,\s，]/g, '').replace(/[%％]$/, '')
  const m = /^(-?\d+(?:\.\d+)?)(万|亿|千)?$/.exec(cleaned)
  if (!m) return null
  const base = Number(m[1])
  const unit = m[3] === '亿' ? 1e8 : m[3] === '万' ? 1e4 : m[3] === '千' ? 1e3 : 1
  return base * unit
}

/** Speak a table as: what it compares, and which row wins. */
export function tableToSpeech(block: string[]): string {
  const rows = parseTable(block)
  if (rows.length === 0) return ''
  // Header row (followed by a separator) vs plain first row.
  const hasHeader = rows.length >= 2 && rows[1].every((c) => TABLE_SEP_CELL.test(c.replace(/\s/g, '')))
  const header = hasHeader ? rows[0] : null
  const body = (hasHeader ? rows.slice(2) : rows).filter((r) => r.length > 1 && r.some((c) => c))
  if (body.length === 0) return header ? `表格，列为${header.join('、')}。` : ''

  const cols = header ?? []
  const colCount = Math.max(...body.map((r) => r.length))
  const names = Array.from({ length: colCount }, (_, i) => cols[i] ?? `第${i + 1}列`)

  // Pick the first numeric column with enough samples to be meaningful.
  let numericCol = -1
  for (let c = 1; c < colCount; c++) {
    const hits = body.filter((r) => toNumber(r[c] ?? '') !== null).length
    if (hits >= Math.max(2, Math.ceil(body.length / 2))) {
      numericCol = c
      break
    }
  }

  let speech = `表格，比较${names.slice(1).join('、') || names[0]}。`
  if (numericCol > 0) {
    const values = body
      .map((r) => ({ label: r[0] || '第一项', raw: r[numericCol] ?? '', n: toNumber(r[numericCol] ?? '') }))
      .filter((x) => x.n !== null) as Array<{ label: string; raw: string; n: number }>
    values.sort((a, b) => b.n - a.n)
    const top = values[0]
    if (top) {
      speech += `${names[numericCol]}最高的是${top.label}，${top.raw}。`
      const low = values[values.length - 1]
      if (low && low.label !== top.label && values.length > 2) {
        speech += `最低的是${low.label}，${low.raw}。`
      }
    }
  } else {
    const labels = body.map((r) => r[0]).filter(Boolean).slice(0, 5)
    if (labels.length) speech += `包含${labels.join('、')}。`
  }
  return speech
}

function cleanParagraph(lines: string[]): string {
  const parts: string[] = []
  for (const rawLine of lines) {
    if (!rawLine.trim()) continue
    if (/^\s*([-*_])\1{2,}\s*$/.test(rawLine)) continue // --- / *** / ___
    if (/^\s*\[[^\]]+\]:\s*/u.test(rawLine)) continue // link reference definition
    if (/^\s*\[\^[^\]]+\]:/u.test(rawLine)) continue // footnote definition
    if (/^\s*<!--[\s\S]*-->\s*$/u.test(rawLine)) continue // comment/block marker
    let s = rawLine
      .replace(/^\s*>\s?/, '') // blockquote
      .replace(/^\s*#{1,6}\s+/, '') // heading
      .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, '') // task list
      .replace(/^\s*[-*+]\s+/, '') // bullet
      .replace(/^\s*\d+[.)]\s+/, '') // ordered list
    s = stripInline(s)
    s = s.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$\n]+\$/g, '')
    for (const [re, word] of EMOJI_WORDS) s = s.replace(re, word)
    s = s.replace(EMOJI_ALL, '')
    s = s.replace(/[\u200B-\u200D\uFE0F]/g, '')
    // A standalone legacy caption is still only its explanation. This is the
    // compatibility branch, never the primary way to discover a caption.
    const stripped = captionLine(s)
    if (stripped !== null) s = stripped
    if (s.trim()) parts.push(s.trimEnd())
  }
  return parts.join('\n')
}

function normalizeSpeech(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]/gu, '')
}

function bigrams(value: string): Set<string> {
  const out = new Set<string>()
  for (let i = 0; i + 1 < value.length; i += 1) out.add(value.slice(i, i + 2))
  return out
}

function isDuplicateSpeech(a: string, b: string): boolean {
  const left = normalizeSpeech(a)
  const right = normalizeSpeech(b)
  if (!left || !right) return false
  if (left === right) return true
  // A caption is often the same sentence with a visual verb inserted: “趋势图显示
  // 下半年回升” vs “趋势图：下半年回升”. Treat that as one spoken thought.
  const leftCore = left.replace(/显示|展示|表明|说明|可见|可以看出/gu, '')
  const rightCore = right.replace(/显示|展示|表明|说明|可见|可以看出/gu, '')
  if (leftCore && rightCore && (leftCore.includes(rightCore) || rightCore.includes(leftCore))) return true
  const aGrams = bigrams(left)
  const bGrams = bigrams(right)
  if (aGrams.size === 0 || bGrams.size === 0) return false
  let shared = 0
  for (const gram of aGrams) if (bGrams.has(gram)) shared += 1
  return shared / (aGrams.size + bGrams.size - shared) >= 0.8
}

function dedupeSegments(segments: SpeechSegment[]): SpeechSegment[] {
  const out: SpeechSegment[] = []
  for (const segment of segments) {
    if (segment.kind === 'text' && !segment.text.trim()) continue
    if (segment.kind === 'visual' && !segment.speechText.trim()) continue
    const previous = out[out.length - 1]
    if (previous?.kind === 'visual' && segment.kind === 'text' &&
        ((segment.legacy && previous.visualKind !== 'table') ||
         isDuplicateSpeech(previous.speechText, segment.text))) {
      continue
    }
    if (previous?.kind === 'text' && segment.kind === 'visual' &&
        isDuplicateSpeech(previous.text, segment.speechText)) {
      continue
    }
    out.push(segment)
  }
  return out
}

function captionInfo(line: string): { kind: 'image' | 'table' | 'any'; text: string } | null {
  const value = line.trim()
  const image = imageCaptionLine(value)
  if (image !== null) return { kind: 'image', text: image }
  const table = tableCaptionLine(value)
  if (table !== null) return { kind: 'table', text: table }
  const any = captionLine(value)
  if (any !== null) return { kind: 'any', text: any }
  return null
}

function nextNonBlank(lines: string[], from: number): number {
  for (let i = from; i < lines.length; i += 1) if (lines[i].trim()) return i
  return -1
}

function fenceAt(line: string): { marker: string; lang: string } | null {
  const match = /^\s*(`{3,}|~{3,})(.*)$/u.exec(line)
  if (!match) return null
  return { marker: match[1], lang: match[2].trim().split(/\s+/u)[0] ?? '' }
}

function fenceEnd(lines: string[], start: number, marker: string): number {
  const close = new RegExp(`^\\s*${marker[0]}{${marker.length},}\\s*$`, 'u')
  for (let i = start; i < lines.length; i += 1) if (close.test(lines[i])) return i
  return lines.length - 1
}

/**
 * Parse structural Markdown into a speech plan. It deliberately does not use
 * a “图片说明”/“表格说明” label as its main signal:
 * - images use alt/title, `<figure>/<figcaption>`;
 * - tables use `<caption>` or a legacy caption, never their rows;
 * - visual fences use a preceding hidden caption or a nearby legacy caption;
 * - ordinary prose stays ordinary prose.
 */
let visualSeq = 0

function nextVisualId(): string {
  visualSeq += 1
  return `visual-${visualSeq}`
}

export function planFromMarkdown(raw: string): SpeechSegment[] {
  const lines = String(raw ?? '').replace(/\r\n?/g, '\n').split('\n')
  const segments: SpeechSegment[] = []
  let paragraph: string[] = []
  let pendingHidden: string | null = null
  let pendingTableCaption: string | null = null
  let inIndentedCode = false

  const flushText = (): void => {
    const text = cleanParagraph(paragraph)
    paragraph = []
    if (text) segments.push({ kind: 'text', text })
  }

  const pushText = (text: string, legacy = false): void => {
    const cleaned = cleanParagraph([text])
    if (cleaned) segments.push({ kind: 'text', text: cleaned, ...(legacy ? { legacy: true } : {}) })
  }

  const pushVisual = (
    visualKind: VisualKind,
    speechText: string,
    meta: Partial<SpeechVisualSegment> = {},
  ): void => {
    if (!speechText.trim()) return
    segments.push({
      kind: 'visual',
      visualKind,
      id: nextVisualId(),
      speechText: plainCaption(speechText),
      ...meta,
      source: meta.source ?? 'author',
    })
  }

  const imageAt = (index: number, override?: string): number => {
    const line = lines[index]
    const parts = markdownImageParts(line)
    const alt = parts?.alt || htmlAttr(line, 'alt')
    const title = parts?.title || htmlAttr(line, 'title')
    const titleText = title ? imageCaption('', `"${title}"`) : ''
    const altText = imageCaption(alt, '')
    const after = imageCaptionLine(lines[nextNonBlank(lines, index + 1)] ?? '') !== null
      ? nextNonBlank(lines, index + 1)
      : -1
    const afterText = after >= 0 ? imageCaptionLine(lines[after]) : null
    // A visible caption is the author's explanation; it outranks a short alt.
    const speech = titleText || override || afterText || altText || ''
    const source: SpeechVisualSegment['source'] = titleText || altText ? 'author' : 'legacy'
    if (speech) {
      pushVisual('image', speech, {
        alt: alt || undefined,
        title: title || undefined,
        caption: override ?? afterText ?? undefined,
        source,
      })
    }
    return after >= 0 ? after : index
  }

  const tableAt = (index: number, override?: string): number => {
    let end = index
    while (end + 1 < lines.length && TABLE_ROW.test(lines[end + 1])) end += 1
    const afterIndex = nextNonBlank(lines, end + 1)
    const afterText = afterIndex >= 0 ? tableCaptionLine(lines[afterIndex]) : null
    const speech = pendingHidden ?? override ?? pendingTableCaption ?? afterText ?? ''
    const source: SpeechVisualSegment['source'] = pendingHidden || afterText ? 'legacy' : 'author'
    if (speech) pushVisual('table', speech, {
      caption: override ?? afterText ?? pendingTableCaption ?? undefined,
      source,
    })
    pendingHidden = null
    pendingTableCaption = null
    return afterText !== null ? afterIndex : end
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (inIndentedCode) {
      if (!line.trim() || /^(?: {4}|\t)/u.test(line)) continue
      inIndentedCode = false
    }
    if (!line.trim()) {
      flushText()
      continue
    }

    // Indented code block: skip the code body, even if it follows a blank line.
    if (/^(?: {4}|\t)/u.test(line) && !/^\s{4}(?:[-*+]|\d+[.)])\s+/u.test(line)) {
      flushText()
      inIndentedCode = true
      continue
    }

    // HTML blocks that are never speech: pre/code, inline SVG, collapsed
    // details, scripts and styles. Figure is handled separately because its
    // figcaption is the image explanation.
    if (/^\s*<(pre|svg|details|canvas|script|style|template|iframe|video|audio)\b/iu.test(line)) {
      const tag = /^\s*<(pre|svg|details|canvas|script|style|template|iframe|video|audio)\b/iu.exec(line)?.[1]?.toLowerCase() ?? ''
      let end = i
      if (tag) {
        const close = new RegExp(`</${tag}\\s*>`, 'iu')
        while (end < lines.length && !close.test(lines[end])) end += 1
      }
      flushText()
      i = end
      continue
    }

    // HTML comments are block markers unless they carry a dshv caption.
    const hidden = dshvComment(line)
    if (hidden !== null) {
      flushText()
      pendingHidden = hidden
      continue
    }
    if (/^\s*<!--[\s\S]*-->\s*$/u.test(line)) {
      flushText()
      continue
    }

    // Reference links and footnote definitions are metadata, not speech.
    if (/^\s*\[[^\]]+\]:\s*/u.test(line) || /^\s*\[\^[^\]]+\]:/u.test(line)) {
      flushText()
      continue
    }

    // HTML figure/figcaption is the semantic image form.
    if (/^\s*<figure\b/iu.test(line)) {
      let end = i
      while (end < lines.length && !/<\/figure\s*>/iu.test(lines[end])) end += 1
      const block = lines.slice(i, end + 1).join('\n')
      const img = /<img\b([^>]*)>/iu.exec(block)
      const caption = /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/iu.exec(block)
      const title = img ? htmlAttr(img[1], 'title') : ''
      const alt = img ? htmlAttr(img[1], 'alt') : ''
      const titleText = title ? imageCaption('', `"${title}"`) : ''
      const altText = imageCaption(alt, '')
      const captionText = caption ? cleanParagraph([caption[1]]) : ''
      const text = titleText || captionText || altText
      flushText()
      if (text) pushVisual('image', text, { caption: caption?.[1], source: 'author' })
      i = end
      continue
    }

    const fence = fenceAt(line)
    if (fence) {
      const end = fenceEnd(lines, i + 1, fence.marker)
      const isVisual = isVisualFence(fence.lang)
      if (isVisual) {
        flushText()
        const afterIndex = nextNonBlank(lines, end + 1)
        const afterText = afterIndex >= 0 ? captionInfo(lines[afterIndex]) : null
        const speech = pendingHidden ?? afterText?.text ?? ''
        const kind: VisualKind = /mermaid|flow|diagram|plantuml|graph/u.test(fence.lang) ? 'diagram' : 'chart'
        if (speech) pushVisual(kind, speech, {
          caption: afterText?.text,
          source: pendingHidden || afterText ? 'legacy' : 'author',
        })
        pendingHidden = null
        i = afterText ? afterIndex : end
      } else {
        if (pendingHidden !== null) {
          flushText()
          pushText(pendingHidden)
          pendingHidden = null
        } else {
          flushText()
        }
        i = end
      }
      continue
    }

    if (IMAGE_ONLY_LINE.test(line)) {
      flushText()
      const caption = pendingHidden
      const end = imageAt(i, caption ?? undefined)
      pendingHidden = null
      i = end
      continue
    }

    if (TABLE_ROW.test(line)) {
      flushText()
      i = tableAt(i)
      continue
    }

    const htmlTable = /^\s*<table\b/iu.test(line)
    if (htmlTable) {
      let end = i
      while (end < lines.length && !/<\/table\s*>/iu.test(lines[end])) end += 1
      const block = lines.slice(i, end + 1).join('\n')
      const caption = /<caption\b[^>]*>([\s\S]*?)<\/caption>/iu.exec(block)
      flushText()
      if (caption) pushVisual('table', cleanParagraph([caption[1]]), { caption: caption[1], source: 'author' })
      i = end
      continue
    }

    const caption = captionInfo(line)
    if (caption) {
      const next = nextNonBlank(lines, i + 1)
      const nextFence = next >= 0 ? fenceAt(lines[next]) : null
      const nextIsTable = next >= 0 && TABLE_ROW.test(lines[next])
      const nextIsImage = next >= 0 && IMAGE_ONLY_LINE.test(lines[next])
      flushText()
      if (nextIsTable) {
        i = tableAt(next, caption.text)
      } else if (nextIsImage) {
        i = imageAt(next, caption.text)
      } else if (nextFence && isVisualFence(nextFence.lang)) {
        const end = fenceEnd(lines, next + 1, nextFence.marker)
        const kind: VisualKind = /mermaid|flow|diagram|plantuml|graph/u.test(nextFence.lang) ? 'diagram' : 'chart'
        pushVisual(kind, caption.text, { caption: caption.text, source: 'legacy' })
        const afterIndex = nextNonBlank(lines, end + 1)
        i = afterIndex >= 0 && captionInfo(lines[afterIndex]) ? afterIndex : end
      } else {
        // A standalone caption without a visual is read as ordinary prose,
        // minus its label. This keeps old messages working without making the
        // label the primary detector.
        pushText(caption.text, true)
      }
      continue
    }

    if (pendingHidden !== null) {
      flushText()
      pushText(pendingHidden)
      pendingHidden = null
    }
    paragraph.push(line)
  }

  if (pendingHidden !== null) {
    flushText()
    pushText(pendingHidden)
    pendingHidden = null
  }
  flushText()

  return dedupeSegments(segments)
}

/** Render a plan into the text the TTS queue consumes. */
export function renderSpeechPlan(segments: readonly SpeechSegment[]): string {
  return segments
    .map((segment) => segment.kind === 'text' ? segment.text : segment.speechText)
    .filter(Boolean)
    .join('\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .replace(/ +([，。！？；：、,.!?;:])/g, '$1')
    .replace(/^[\s，。！？；：、,.!?;:]+/, '')
    .trim()
}

const VISUAL_BLOCKS = new Set(['image', 'table', 'chart', 'diagram', 'visual'])

/** A native visual block is an adapter layer; DSH currently emits Markdown. */
function segmentFromVisualBlock(block: any): SpeechVisualSegment | null {
  const type = String(block?.kind ?? block?.type ?? '')
  if (!VISUAL_BLOCKS.has(type)) return null
  const visualKind: VisualKind =
    type === 'visual'
      ? (['image', 'table', 'chart', 'diagram'].includes(String(block.visualKind))
          ? String(block.visualKind) as VisualKind
          : 'image')
      : type as VisualKind
  const usable = (value: unknown): string => {
    const text = plainCaption(String(value ?? ''))
    if (text.length < 2 || GENERIC_IMAGE_CAPTION.test(text)) return ''
    if (/^https?:\/\/|^\/[^ ]+|^\.\.[^ ]+/.test(text)) return ''
    if (/\.(?:png|jpe?g|gif|webp|svg|avif)$/iu.test(text)) return ''
    return text
  }
  const explicit = usable(block.speechText)
  const summary = usable(block.summary)
  const caption = usable(captionLine(block.caption) ?? block.caption)
  const title = usable(block.title)
  const alt = usable(block.alt)
  let speechText = ''
  if (visualKind === 'image') {
    speechText = explicit || title || caption || alt
  } else if (visualKind === 'table') {
    speechText = explicit || summary || caption
  } else {
    speechText = explicit || summary || caption || title || alt
  }
  if (!speechText) return null
  return {
    kind: 'visual',
    visualKind,
    id: nextVisualId(),
    speechText,
    summary: summary || undefined,
    caption: caption || undefined,
    alt: alt || undefined,
    title: title || undefined,
    source: 'native',
  }
}

/** The caption a streaming visual block should speak, if any. */
export function visualCaption(block: any): string {
  return segmentFromVisualBlock(block)?.speechText ?? ''
}

/** Build one plan from DSH blocks; the single entrance for replay and tests. */
export function buildSpeechPlan(blocks: readonly any[]): SpeechSegment[] {
  const segments: SpeechSegment[] = []
  for (const block of blocks) {
    if (!block) continue
    const type = String(block.kind ?? block.type ?? '')
    if (type === 'tool-call' || type === 'reasoning') continue
    if (VISUAL_BLOCKS.has(type)) {
      const segment = segmentFromVisualBlock(block)
      if (segment) segments.push(segment)
      continue
    }
    if (typeof block.text === 'string' && block.text) {
      segments.push(...planFromMarkdown(block.text))
    }
  }
  return dedupeSegments(segments)
}

/** Markdown -> spoken plain text, now through the structured planner. */
export function cleanForSpeech(raw: string): string {
  return renderSpeechPlan(planFromMarkdown(raw))
}

/**
 * Streaming variant of `cleanForSpeech`: hold only an unfinished visual
 * construct (image/table/comment) until it closes, so token-split markup is
 * still recognised. Ordinary prose passes through immediately to keep first
 * sentence latency and aborted-turn behaviour.
 *
 * The sentence segmenter calls `plainText` on every delta and would otherwise
 * drop an image's alt/title before the cleaner ever sees it. This shaper runs
 * first, converts visuals to their caption and drops table rows; the segmenter
 * still handles fences and sentence splitting.
 */
export class SpeechStreamShaper {
  private buffer = ''
  private inTable = false
  private inFence = false
  private inIndentedCode = false
  private inHtmlTable = false
  private skipHtmlTag: string | null = null
  private inFigure = false
  private figureLines: string[] = []
  private pendingImageAlt: string | null = null
  private afterTable = false
  private captionBeforeTable = false
  private lastLineWasImageCaption = false
  private suppressNextImageAlt = false
  private lastLineWasTableCaption = false
  private skipNextCaption: 'image' | 'any' | false = false
  private expectImageCaption = false

  /**
   * A visual block already spoke its own caption. The next text block may be
   * a human-written “图片说明：…” duplicate; drop that one caption line.
   */
  suppressNextCaption(kind: 'image' | 'any' = 'any'): void {
    this.skipNextCaption = kind
  }

  feed(chunk: string): string {
    this.buffer += chunk
    const lines = this.buffer.split('\n')
    this.buffer = lines.pop() ?? ''
    let out = ''
    for (const line of lines) out += `${this.shape(line)}\n`
    // Plain prose can leave immediately: holding the whole line would add a
    // full sentence's latency and, on an aborted turn, lose the first sentence
    // entirely. Only hold while a visual construct may still be incomplete.
    if (this.buffer && (this.expectImageCaption || this.afterTable || this.skipNextCaption)) {
      return out
    }
    if (this.buffer && !this.hold(this.buffer)) {
      out += this.shape(this.buffer)
      this.buffer = ''
    }
    return out
  }

  /** Is this partial line inside an unfinished image/table/comment? */
  private hold(line: string): boolean {
    if (this.inTable) return true
    // Hold an open HTML table line until its `</table>`; it is a visual
    // container, never prose.
    if (/^\s*<table\b/iu.test(line) && !/<\/table\s*>/iu.test(line)) return true
    if (this.inHtmlTable) return true
    if (this.inFence) return true
    if (this.inIndentedCode) return true
    if (this.skipHtmlTag) return true
    if (this.inFigure) return true
    if (this.pendingImageAlt !== null) return true
    if (/^(?: {4}|\t)/u.test(line)) return true
    if (/^(?: |\t){1,3}$/u.test(line)) return true
    if (/^\s*-{1,2}$/u.test(line)) return true
    // Hold footnote/reference definitions until the newline; a partial
    // "[^1]: 脚" would otherwise be shaped and its tail spoken as prose.
    if (/^\s*\[\^[^\]]*\]?:?/u.test(line)) return true
    if (/^\s*\[[^\]]+\]:/u.test(line)) return true
    // Hold partial URLs/e-mails; otherwise the tail after the last dot is
    // shaped and spoken as "com/test" / "example.com".
    if (/(?:^|\s)(?:h|ht|htt|http|https|https:|https:\/|https:\/\/|ftp|file)(?::\/\/)?[^\s]*$/u.test(line)) return true
    if (/[\w.+-]+@[\w.-]*$/u.test(line)) return true
    // A line ending in a bare word may be the first half of an e-mail or URL
    // split at a dot; hold it one chunk so cleanup sees the whole token.
    if (/\s[\w.+-]+$/u.test(line) && !/[。！？；：、,.!?;:]\s*$/u.test(line)) return true
    // Hold a partial opening fence; stripInline would otherwise turn ``` into
    // an empty line and leak the code body to the sentence segmenter.
    if (/^\s*(?:`{1,3}|~{1,3})\s*$/u.test(line)) return true
    if (/^\s*(?:`{3,}|~{3,})/u.test(line)) return true
    if (/^\s*\|/u.test(line)) return true
    // A single-character token boundary can split “!” from “[” and leak the
    // raw image markup before IMAGE_ONLY_LINE is recognisable.
    if (/^\s*!$/u.test(line)) return true
    if (/^\s*<$/u.test(line)) return true
    if (/<[^>]*$/u.test(line)) return true
    if (/&(?:#?[\w]*|lt|gt|amp|quot|apos|nbsp|mdash|ndash|hellip);?$/u.test(line)) return true
    if (/^\s*<(?:f|fi|fig|figu|figur|figure)/iu.test(line)) return true
    if (/^\s*<(?:t|ta|tab|tabl|table)$/iu.test(line)) return true
    if (/^\s*<table(?:[^>]*)$/iu.test(line)) return true
    if (/^\s*<caption(?:[^>]*)$/iu.test(line)) return true
    const image = line.lastIndexOf('![')
    if (image >= 0 && !/^!\[[^\]]*\]\([^)]*\)/u.test(line.slice(image))) return true
    if (/<img\b[^>]*$/iu.test(line)) return true
    if (/^\s*<!?(?:-{1,2})?$/u.test(line)) return true
    const comment = line.lastIndexOf('<!--')
    if (comment >= 0 && line.indexOf('-->', comment) < 0) return true
    // Hold an unclosed markdown link; otherwise the sentence splitter can cut
    // at the dots inside a URL and speak its tail as prose.
    const open = line.lastIndexOf('[')
    if (open >= 0) {
      const close = line.indexOf(']', open)
      if (close < 0) return true
      const after = line.slice(close + 1)
      if (!after) return true
      if (after.startsWith('(') && after.indexOf(')') < 0) return true
    }
    // Hold a partial “图片说明” label until its colon/newline arrives; otherwise
    // the first token would be spoken as ordinary prose.
    const trimmed = line.trim()
    if (!trimmed) return false
    if (CAPTION_PREFIX_START.test(trimmed) && trimmed.length <= 8 && !/[：:]\s*\S/u.test(trimmed)) {
      return true
    }
    return false
  }

  flush(): string {
    if (!this.buffer) {
      const pending = this.pendingImageAlt
      this.pendingImageAlt = null
      return pending ?? ''
    }
    const line = this.buffer
    this.buffer = ''
    // Let shape see the held alt so a final caption still wins.
    const shaped = this.shape(line)
    const pending = this.pendingImageAlt
    this.pendingImageAlt = null
    if (!pending) return shaped
    return shaped ? `${pending}\n${shaped}` : pending
  }

  private shape(line: string): string {
    // An image alt is held for one line: the next line may be its authored
    // caption, which must win. A blank line keeps the hold so a caption after
    // a paragraph break is still recognised.
    if (this.pendingImageAlt !== null) {
      const pendingCaption = imageCaptionLine(line)
      if (pendingCaption !== null) {
        this.pendingImageAlt = null
        this.expectImageCaption = false
        this.lastLineWasImageCaption = true
        return pendingCaption
      }
      if (!line.trim()) return ''
      const pendingAlt = this.pendingImageAlt
      this.pendingImageAlt = null
      const rest = this.shape(line)
      return rest ? `${pendingAlt}\n${rest}` : pendingAlt
    }

    // <figure> is buffered until its closing tag; figcaption (or title/alt)
    // is the only speech.
    if (this.inFigure) {
      this.figureLines.push(line)
      if (/<\/figure\s*>/iu.test(line)) {
        this.inFigure = false
        const text = figureSpeechText(this.figureLines.join('\n'))
        this.figureLines = []
        if (text) this.lastLineWasImageCaption = true
        return text
      }
      return ''
    }
    if (/^\s*<figure\b/iu.test(line)) {
      this.inFigure = true
      this.figureLines = [line]
      if (/<\/figure\s*>/iu.test(line)) {
        this.inFigure = false
        const text = figureSpeechText(this.figureLines.join('\n'))
        this.figureLines = []
        if (text) this.lastLineWasImageCaption = true
        return text
      }
      return ''
    }

    // HTML table: only its <caption> is speech; cells are never read.
    if (this.inHtmlTable) {
      const cap = /<caption\b[^>]*>([\s\S]*?)<\/caption>/iu.exec(line)
      if (/<\/table\s*>/iu.test(line)) this.inHtmlTable = false
      return cap ? cleanParagraph([cap[1]]) : ''
    }
    if (/^\s*<table\b/iu.test(line)) {
      const cap = /<caption\b[^>]*>([\s\S]*?)<\/caption>/iu.exec(line)
      if (!/<\/table\s*>/iu.test(line)) this.inHtmlTable = true
      return cap ? cleanParagraph([cap[1]]) : ''
    }

    // HTML blocks that are never speech: pre/code, SVG, collapsed details,
    // scripts, styles, embeds.
    if (this.skipHtmlTag) {
      if (new RegExp(`</${this.skipHtmlTag}\\s*>`, 'iu').test(line)) this.skipHtmlTag = null
      return ''
    }
    const htmlBlock = /^\s*<(pre|svg|details|canvas|script|style|template|iframe|video|audio)\b/iu.exec(line)
    if (htmlBlock) {
      const tag = htmlBlock[1].toLowerCase()
      if (!new RegExp(`</${tag}\\s*>`, 'iu').test(line)) this.skipHtmlTag = tag
      return ''
    }

    if (this.inIndentedCode) {
      if (!line.trim() || /^(?: {4}|\t)/u.test(line)) return ''
      this.inIndentedCode = false
    }
    if (/^(?: {4}|\t)/u.test(line) && !/^\s{4}(?:[-*+]|\d+[.)])\s+/u.test(line)) {
      this.inIndentedCode = true
      return ''
    }

    if (/^\s*([-*_])\1{2,}\s*$/u.test(line)) return ''

    // Footnote and link-reference definitions are metadata, not speech.
    if (/^\s*\[\^[^\]]+\]:/u.test(line) || /^\s*\[[^\]]+\]:\s*/u.test(line)) return ''

    // Fenced code and mermaid/vega source are never speech. The segmenter
    if (this.inFence) {
      if (/^\s*(?:`{3,}|~{3,})\s*$/u.test(line)) this.inFence = false
      return ''
    }
    if (/^\s*(?:`{3,}|~{3,})/u.test(line)) {
      this.inFence = true
      return ''
    }
    // A label with no explanation is only markup; never speak it.
    if (CAPTION_LABEL_ONLY.test(line.trim())) return ''
    if (
      this.skipNextCaption &&
      (this.skipNextCaption === 'any' ? captionLine(line) !== null : imageCaptionLine(line) !== null)
    ) {
      this.skipNextCaption = false
      this.expectImageCaption = false
      return ''
    }
    if (line.trim() !== '') {
      this.skipNextCaption = false
    }

    if (this.expectImageCaption) {
      if (!line.trim()) return line
      this.expectImageCaption = false
      const imageLineCaption = imageCaptionLine(line)
      if (imageLineCaption !== null) {
        this.lastLineWasImageCaption = true
        this.lastLineWasTableCaption = false
        return imageLineCaption
      }
    }

    if (IMAGE_ONLY_LINE.test(line)) {
      const parts = markdownImageParts(line)
      const title = parts?.title || htmlAttr(line, 'title')
      const alt = parts?.alt || htmlAttr(line, 'alt')
      const titleText = title ? imageCaption('', `"${title}"`) : ''
      const altText = imageCaption(alt, '')
      this.lastLineWasTableCaption = false
      const hadCaption = this.lastLineWasImageCaption || this.suppressNextImageAlt
      this.lastLineWasImageCaption = false
      this.suppressNextImageAlt = false
      if (hadCaption && !titleText) {
        // A preceding caption (visible or hidden) already explained this image.
        this.expectImageCaption = false
        this.skipNextCaption = 'image'
        return ''
      }
      if (titleText) {
        this.skipNextCaption = 'image'
        this.expectImageCaption = false
        return titleText
      }
      // Alt is the fallback when no visible caption follows; hold it for one
      // line so a post-caption can take precedence, matching replay.
      this.pendingImageAlt = altText || null
      this.expectImageCaption = !altText
      this.lastLineWasImageCaption = false
      return ''
    }

    if (TABLE_ROW.test(line)) {
      if (!this.inTable) {
        this.inTable = true
        this.captionBeforeTable = this.lastLineWasTableCaption
      }
      this.lastLineWasImageCaption = false
      this.lastLineWasTableCaption = false
      return ''
    }
    if (this.inTable) {
      this.inTable = false
      this.afterTable = true
    }
    if (this.afterTable) {
      // A blank line does not end the table's caption window.
      if (!line.trim()) return line
      this.afterTable = false
      const tableCaption = tableCaptionLine(line)
      if (tableCaption !== null) {
        const skip = this.captionBeforeTable
        this.captionBeforeTable = false
        this.lastLineWasImageCaption = false
        this.lastLineWasTableCaption = true
        return skip ? '' : tableCaption
      }
      this.captionBeforeTable = false
    }

    const hidden = dshvComment(line)
    if (hidden !== null) {
      // A hidden caption is ambiguous until the next block; let both image
      // and table consumers treat it as their own, then clear on that block.
      this.lastLineWasImageCaption = true
      this.lastLineWasTableCaption = true
      this.suppressNextImageAlt = true
      return hidden
    }
    const standaloneImageCaption = imageCaptionLine(line)
    const tableCaption = tableCaptionLine(line)
    const genericCaption = captionLine(line)
    if (line.trim() !== '') {
      this.lastLineWasImageCaption = standaloneImageCaption !== null
      this.lastLineWasTableCaption = tableCaption !== null
    }
    // Standalone captions are common when DSH emits a visual block and its
    // caption as separate blocks. Never read the label itself.
    if (standaloneImageCaption !== null) {
      this.suppressNextImageAlt = true
      return standaloneImageCaption
    }
    if (tableCaption !== null) {
      this.suppressNextImageAlt = true
      return tableCaption
    }
    if (genericCaption !== null) {
      this.suppressNextImageAlt = true
      return genericCaption
    }
    // Resolve markdown links before the sentence splitter sees them. A URL
    // contains dots, so splitting first would speak “com/test)” as a sentence.
    const links = line
      .replace(/\[([^\]]*)\]\([^)]*\)/gu, '$1')
      .replace(/https?:\/\/[^\s<>"']+/gu, '')
    return stripInline(links)
  }
}

const CJK_RE = /[\u4e00-\u9fff]/gu

/** A sentence that carries Latin letters but no Chinese: speakable? No. */
function isEnglishSentence(sentence: string): boolean {
  const letters = (sentence.match(/[A-Za-z]/g) ?? []).length
  const cjk = (sentence.match(CJK_RE) ?? []).length
  return letters >= 4 && cjk === 0
}

/** Drop English-dominant sentences from cleaned text (line structure kept). */
export function dropEnglishSentences(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      // ASCII period included: English sentences end with it.
      const parts = line.match(/[^。！？!?.]+[。！？!?.]?/g) ?? []
      return parts.filter((p) => p.trim() && !isEnglishSentence(p.trim())).join('').trim()
    })
    .filter(Boolean)
    .join('\n')
}

/** Split a text block into Chinese/English sentence-ish pieces. */
function spokenSentences(value: string): string[] {
  // A dot inside `speech.mode` is not a sentence end; only a dot followed by
  // whitespace/end is. Chinese punctuation always ends a sentence.
  return (value.match(/[^。！？!?\n]+(?:[。！？!?]|\.(?=\s|$))?/gu) ?? [])
    .map((part) => part.trim())
    .filter(Boolean)
}

function hasAnyWord(text: string, words: readonly string[]): boolean {
  return words.some((word) => word && text.includes(word))
}

function startsWithWord(text: string, words: readonly string[]): boolean {
  const value = text.trimStart()
  return words.some((word) => word && value.startsWith(word))
}

function wordStartPattern(words: readonly string[]): RegExp {
  const escaped = words
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))
  return new RegExp(`^(?:${escaped.join('|')})[，,、\\s]+`, 'iu')
}

const ACK_PREFIX = wordStartPattern(briefRules.sentence.ackPrefixWords)

function briefSentenceScore(text: string, index: number, total: number): number {
  let score = 0
  // Wording lives in brief-rules.zh.json; this function only applies weights.
  for (const cue of briefRules.sentence.cues) {
    if (hasAnyWord(text, cue.words)) score += cue.weight
  }
  if (/\d/u.test(text)) score += 1
  if ([...text].length >= 14) score += 1
  if (index === total - 1) score += 1
  if (startsWithWord(text, briefRules.sentence.nextWords)) score -= 2
  if (startsWithWord(text, briefRules.sentence.ackPrefixWords)) score -= 3
  if (/[？?]$/u.test(text)) score -= 1
  if ([...text].length < 8) score -= 2
  return score
}

/**
 * Pick the sentences a person would actually report, not simply the first
 * sentence. Many model replies open with “好/收到/我先看看”; that opener is
 * meta, while the conclusion or caveat sits later.
 */
function briefSentences(value: string, maxSentences = briefRules.brief.maxSentences, maxChars = briefRules.brief.maxChars): string {
  const raw = spokenSentences(value)
    .map((sentence) => sentence.replace(ACK_PREFIX, '').trim())
    .filter((sentence) =>
      sentence &&
      !/^[#|>`]/u.test(sentence) &&
      // Next actions are appended after ranking/captions; don't let them
      // jump into the headline and push the ranking later.
      !startsWithWord(sentence, briefRules.sentence.excludeLeadWords),
    )
  const candidates = raw.map((text, index) => ({
    text,
    index,
    score: briefSentenceScore(text, index, raw.length),
  })).sort((a, b) => b.score - a.score || a.index - b.index)
  const picked: typeof candidates = []
  const pushCandidate = (candidate: (typeof candidates)[number]): boolean => {
    if (picked.some((item) => isDuplicateSpeech(item.text, candidate.text))) return true
    if (picked.length > 0 &&
        picked.reduce((size, item) => size + [...item.text].length, 0) + [...candidate.text].length > maxChars) return false
    picked.push(candidate)
    return true
  }
  // A caveat is often the only sentence that changes what the user should do.
  // Keep it even when a later “注意/下一步” sentence scores higher.
  const caveat = candidates.find((candidate) =>
    hasAnyWord(candidate.text, briefRules.sentence.caveatWords) &&
    candidate.score >= briefRules.brief.caveatMinScore,
  )
  if (caveat) pushCandidate(caveat)
  for (const candidate of candidates) {
    if (picked.length >= maxSentences) break
    if (!pushCandidate(candidate) && picked.length > 0) break
  }
  // Fall back to the first sentence only when every sentence is tiny/meta.
  if (picked.length === 0 && raw.length > 0 && briefRules.brief.fallbackFirstSentence) {
    picked.push({ text: raw[0], index: 0, score: 0 })
  }
  return picked.sort((a, b) => a.index - b.index).map((item) => item.text).join('')
}

function briefNumber(value: string): number | null {
  const raw = value.replace(/,/gu, '')
  // Ranges such as `35–40 分钟` are not a score; taking 35 would invent a
  // winner. Leave ranking to single-value metrics only.
  if (/\d\s*[-–—~至]\s*\d/u.test(raw)) return null
  const match = /[-+]?\d+(?:\.\d+)?/u.exec(raw)
  if (!match) return null
  const n = Number(match[0])
  return Number.isFinite(n) ? n : null
}

function tableCells(line: string): string[] {
  const inner = line.trim().replace(/^\|/u, '').replace(/\|$/u, '')
  return inner.split(/(?<!\\)\|/gu).map((cell) => cell.trim())
}

interface RankedRow { label: string; raw: string; n: number }

function formatTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/gu, (whole, key: string) => values[key] ?? whole)
}

function rankedItem(row: RankedRow): string {
  return formatTemplate(briefRules.table.item, {
    label: row.label,
    raw: row.raw ? `（${row.raw}）` : '',
  })
}

/**
 * A GFM table is evidence, but its ranking is information. Only brief mode
 * uses this; read mode still never reads table rows. We rank the numeric
 * column with the most values and phrase it the way a person would report it.
 */
export function tableRankingSpeech(raw: string): string {
  const lines = String(raw ?? '').split('\n')
  const groups: string[][] = []
  let current: string[] = []
  for (const line of lines) {
    if (TABLE_ROW.test(line)) {
      current.push(line)
    } else if (current.length > 0) {
      groups.push(current)
      current = []
    }
  }
  if (current.length > 0) groups.push(current)

  for (const group of groups) {
    if (group.length < 3) continue
    const header = tableCells(group[0])
    if (!header.some((cell) => TABLE_SEP_CELL.test(cell) || /^:?-{2,}/u.test(cell))) {
      // second line must be the separator
    }
    const separator = group[1]
    if (!tableCells(separator).every((cell) => TABLE_SEP_CELL.test(cell))) continue
    const rows = group.slice(2).map((line) => tableCells(line)).filter((cells) => cells.length > 1)
    if (rows.length < 2) continue

    let bestCol = -1
    let bestHits = 0
    for (let c = 1; c < header.length; c += 1) {
      const hits = rows.filter((cells) => briefNumber(cells[c] ?? '') !== null).length
      if (hits > bestHits) { bestHits = hits; bestCol = c }
    }
    if (bestCol < 0 || bestHits < 2) continue

    const ranked: RankedRow[] = rows
      .map((cells) => ({
        label: stripInline(cells[0] ?? '') || briefRules.table.defaultLabel,
        raw: stripInline(cells[bestCol] ?? ''),
        n: briefNumber(cells[bestCol] ?? '') as number,
      }))
      .filter((row) => Number.isFinite(row.n))
      .sort((a, b) => b.n - a.n)
    if (ranked.length < 2) continue

    const metric = stripInline(header[bestCol] ?? '') || briefRules.table.defaultMetric
    const high = ranked[0]
    const low = ranked[ranked.length - 1]
    const order = ranked.slice(0, 3).map(rankedItem).join('、')
    const lowerBetter = hasAnyWord(metric, briefRules.table.lowerWords)
    const higherBetter = hasAnyWord(metric, briefRules.table.higherWords)
    if (lowerBetter) {
      const bestOrder = ranked.slice().reverse().slice(0, 3).map(rankedItem).join('、')
      return formatTemplate(briefRules.table.rankLower, {
        metric,
        best: rankedItem(low),
        high: rankedItem(high),
        bestOrder,
      })
    }
    if (higherBetter) {
      return formatTemplate(briefRules.table.rankHigher, {
        metric,
        best: rankedItem(high),
        low: rankedItem(low),
        order,
      })
    }
    return formatTemplate(briefRules.table.rankNeutral, {
      metric,
      order,
      high: rankedItem(high),
      low: rankedItem(low),
    })
  }
  return ''
}

/**
 * The voice-brief path: the screen may keep the whole reply, but the ear gets
 * only the conclusion, the ranking/visual explanations and the next action.
 * Generation can override this with `<!-- dshv-brief: ... -->`.
 */
export function buildVoiceBrief(raw: string): string {
  const source = String(raw ?? '').trim()
  if (!source) return ''
  const explicit = /<!--\s*dshv[-_]brief\s*:\s*([\s\S]*?)-->/iu.exec(source)
  if (explicit?.[1]?.trim()) return cleanForSpeech(explicit[1])

  const ranking = tableRankingSpeech(source)
  const clean = cleanForSpeech(source)
  if (!clean && !ranking) return ''
  // A one-line answer is already a brief; don't summarize it into a fragment.
  if (clean && !ranking && [...clean].length <= briefRules.brief.oneLineMaxChars &&
      !/^\s*[-*+]\s+/mu.test(source) && !/^\s*\|/mu.test(source)) return clean

  const plan = planFromMarkdown(source)
  const headline = briefSentences(clean)
  const captions = plan
    .filter((segment) => segment.kind === 'visual' && segment.visualKind !== 'table')
    .map((segment) => (segment as unknown as { speechText: string }).speechText)
    .filter(Boolean)
  const narrativeBullets = (source.match(/^\s*[-*+]\s+(?!\[[ xX]\])(.+)$/gmu) ?? [])
    .map((line) => stripInline(line.replace(/^\s*[-*+]\s+/u, '')).trim())
    .filter((line) =>
      line &&
      !/[0-9]/u.test(line) && // numbers are evidence; keep them on screen
      captionLine(line) === null &&
      startsWithWord(line, briefRules.bullets.actionWords),
    )
  const sentences = spokenSentences(clean)
  const next = sentences.find((sentence) => startsWithWord(sentence, briefRules.sentence.nextWords))
    ?? sentences.find((sentence) => startsWithWord(sentence, briefRules.sentence.nextFallbackWords))
    ?? ''

  const parts: string[] = []
  const push = (value: string, skipDuplicate = true): void => {
    const text = value.trim()
    if (!text) return
    if (skipDuplicate && parts.some((part) => isDuplicateSpeech(part, text))) return
    parts.push(text)
  }
  push(headline)
  if (ranking) push(ranking)
  else captions.slice(0, briefRules.brief.maxCaptions).forEach((caption) => push(caption))
  if (narrativeBullets.length > 0) narrativeBullets.slice(0, briefRules.brief.maxNarrativeBullets).forEach((line) => push(line))
  if (next) push(next)

  const brief = parts.join(' ').replace(/\s+/gu, ' ').trim()
  if ([...brief].length <= briefRules.brief.maxBriefChars) return brief || ranking || clean
  const hard = [...brief].slice(0, briefRules.brief.maxBriefChars).join('')
  const cut = Math.max(...['。', '！', '？', '；', '，', ',', ';'].map((mark) => hard.lastIndexOf(mark)))
  return cut >= briefRules.brief.hardCutMinChars ? hard.slice(0, cut + 1) : hard
}

/** What to synthesize for a completed turn: the cleaned full reply. */
export function speechForReply(raw: string, options: SpeechOptions = {}): string {
  const clean = options.clean ?? true
  if (clean && (options.mode ?? DEFAULTS.mode) === 'brief') {
    return buildVoiceBrief(raw)
  }
  let cleaned = clean ? cleanForSpeech(raw) : String(raw ?? '').trim()
  if (!cleaned) return ''
  // `clean: false` means raw passthrough: no shaping, no language filtering.
  // English is spoken by the English voice; `skip` is for Chinese-only output.
  if (clean && (options.english ?? DEFAULTS.english) === 'skip') {
    cleaned = dropEnglishSentences(cleaned)
  }
  return cleaned
}
