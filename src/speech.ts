/**
 * Speech shaping: turn assistant Markdown into something that sounds right
 * when read aloud.
 *
 * `cleanForSpeech`: deterministic Markdown -> spoken plain text. Tables,
 * images and chart fences are never read themselves; their authored caption
 * is the only speech. `SpeechStreamShaper` applies the same rule to token
 * deltas, so first playback and manual replay speak the same text.
 */

export interface SpeechOptions {
  /** Strip Markdown before speaking (default true). */
  clean?: boolean
  /** English handling: `read` (default) speaks English — the queue routes it
   *  to the English voice; `skip` drops English sentences (Chinese-only). */
  english?: 'read' | 'skip'
}

const DEFAULTS = {
  english: 'read' as const,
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
const IMAGE_ONLY_LINE = /^\s*(?:!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>)\s*$/iu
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

function isVisualFence(lang: string): boolean {
  return VISUAL_FENCE_LANGS.has(lang.toLowerCase())
}

function htmlAttr(attrs: string, name: string): string {
  const re = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'iu')
  const m = re.exec(attrs)
  return m?.[1] ?? m?.[2] ?? ''
}

function stripInline(s: string): string {
  let out = s
    .replace(/<img\b([^>]*)>/giu, (_all, attrs: string) => {
      const title = htmlAttr(attrs, 'title')
      return imageCaption(htmlAttr(attrs, 'alt'), title ? `"${title}"` : '')
    })
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/!\[([^\]]*)\]\(([^)]*)\)/g, (_all, alt: string, destination: string) =>
      imageCaption(alt, destination))
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  for (const [re, replacement] of NOISE) out = out.replace(re, replacement)
  // Trailing punctuation left behind by a removed link ("见 github.com/a。").
  return out
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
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
    const own = stripInline(line).trim()
    const after = imageCaptionLine(lines[nextNonBlank(lines, index + 1)] ?? '') !== null
      ? nextNonBlank(lines, index + 1)
      : -1
    const afterText = after >= 0 ? imageCaptionLine(lines[after]) : null
    const speech = own || override || afterText || ''
    const source: SpeechVisualSegment['source'] = own || override ? 'author' : 'legacy'
    if (speech) {
      pushVisual('image', speech, {
        alt: htmlAttr(line, 'alt') || undefined,
        title: htmlAttr(line, 'title') || undefined,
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
    if (!line.trim()) {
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
      const own = img ? imageCaption(htmlAttr(img[1], 'alt'), htmlAttr(img[1], 'title') ? `"${htmlAttr(img[1], 'title')}"` : '') : ''
      const text = own || (caption ? cleanParagraph([caption[1]]) : '')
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
    speechText = explicit || title || alt || caption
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
  private afterTable = false
  private captionBeforeTable = false
  private lastLineWasImageCaption = false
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
    if (this.inFence) return true
    // Hold a partial opening fence; stripInline would otherwise turn ``` into
    // an empty line and leak the code body to the sentence segmenter.
    if (/^\s*(?:`{1,3}|~{1,3})\s*$/u.test(line)) return true
    if (/^\s*(?:`{3,}|~{3,})/u.test(line)) return true
    if (/^\s*\|/u.test(line)) return true
    // A single-character token boundary can split “!” from “[” and leak the
    // raw image markup before IMAGE_ONLY_LINE is recognisable.
    if (/^\s*!$/u.test(line)) return true
    if (/^\s*<$/u.test(line)) return true
    if (/^\s*<(?:f|fi|fig|figu|figur|figure)/iu.test(line)) return true
    const image = line.lastIndexOf('![')
    if (image >= 0 && !/^!\[[^\]]*\]\([^)]*\)/u.test(line.slice(image))) return true
    if (/<img\b[^>]*$/iu.test(line)) return true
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
    if (!this.buffer) return ''
    const line = this.buffer
    this.buffer = ''
    return this.shape(line)
  }

  private shape(line: string): string {
    // Fenced code and mermaid/vega source are never speech. The segmenter
    // also drops fences, but it runs after this shaper, which removes
    // backticks as inline markers; keep the fence state here.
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
      const imageCaption = imageCaptionLine(line)
      if (imageCaption !== null) {
        this.lastLineWasImageCaption = true
        this.lastLineWasTableCaption = false
        return imageCaption
      }
    }

    if (IMAGE_ONLY_LINE.test(line)) {
      const inline = stripInline(line).trim()
      this.skipNextCaption = inline !== '' || this.lastLineWasImageCaption ? 'image' : false
      this.expectImageCaption = inline === '' && !this.lastLineWasImageCaption
      this.lastLineWasImageCaption = inline !== ''
      this.lastLineWasTableCaption = false
      return inline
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
      return hidden
    }
    const imageCaption = imageCaptionLine(line)
    const tableCaption = tableCaptionLine(line)
    const genericCaption = captionLine(line)
    if (line.trim() !== '') {
      this.lastLineWasImageCaption = imageCaption !== null
      this.lastLineWasTableCaption = tableCaption !== null
    }
    // Standalone captions are common when DSH emits a visual block and its
    // caption as separate blocks. Never read the label itself.
    if (imageCaption !== null) return imageCaption
    if (tableCaption !== null) return tableCaption
    if (genericCaption !== null) return genericCaption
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

/** What to synthesize for a completed turn: the cleaned full reply. */
export function speechForReply(raw: string, options: SpeechOptions = {}): string {
  const clean = options.clean ?? true
  let cleaned = clean ? cleanForSpeech(raw) : String(raw ?? '').trim()
  if (!cleaned) return ''
  // `clean: false` means raw passthrough: no shaping, no language filtering.
  // English is spoken by the English voice; `skip` is for Chinese-only output.
  if (clean && (options.english ?? DEFAULTS.english) === 'skip') {
    cleaned = dropEnglishSentences(cleaned)
  }
  return cleaned
}
