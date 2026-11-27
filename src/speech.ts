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

/** Markdown -> spoken plain text (deterministic, no model). */
export function cleanForSpeech(raw: string): string {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n')

  const lines = text.split('\n')
  const out: string[] = []
  let pendingCaption: string | null = null

  const flushCaption = (): void => {
    if (pendingCaption === null) return
    out.push(pendingCaption)
    pendingCaption = null
  }

  /** First non-empty line after a block, if it is a visible caption. */
  const nextCaption = (from: number, kind: 'any' | 'image' | 'table' = 'any'): { text: string; index: number } | null => {
    for (let i = from; i < lines.length; i++) {
      if (!lines[i].trim()) continue
      const found = kind === 'image'
        ? imageCaptionLine(lines[i])
        : kind === 'table'
          ? tableCaptionLine(lines[i])
          : captionLine(lines[i])
      return found === null ? null : { text: found, index: i }
    }
    return null
  }

  /** Keep an already-emitted line when it is a caption for the block below. */
  const existingCaption = (): boolean => {
    const last = out[out.length - 1]
    return last !== undefined && captionLine(last) !== null
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // Fenced blocks are never spoken. Visual fences (Mermaid / charts /
    // flowcharts) may have a caption just before or after the fence.
    const fence = /^\s*(`{3,}|~{3,})(.*)$/u.exec(line)
    if (fence) {
      const marker = fence[1]
      const lang = fence[2].trim().split(/\s+/u)[0] ?? ''
      let j = i + 1
      while (j < lines.length) {
        const close = new RegExp(`^\\s*${marker[0]}{${marker.length},}\\s*$`, 'u')
        if (close.test(lines[j])) break
        j++
      }
      if (isVisualFence(lang)) {
        const after = nextCaption(j + 1)
        if (pendingCaption !== null) {
          flushCaption()
          if (after) j = after.index
        } else if (!existingCaption()) {
          if (after) {
            out.push(after.text)
            j = after.index
          }
        } else if (after) {
          // The caption before the fence is already spoken; do not repeat it.
          j = after.index
        }
      }
      pendingCaption = null
      i = j
      continue
    }

    // A hidden caption belongs to the next visual block; if it is followed by
    // ordinary prose, read the caption as a normal sentence instead.
    const hidden = dshvComment(line)
    if (hidden !== null) {
      pendingCaption = hidden
      continue
    }

    if (IMAGE_ONLY_LINE.test(line)) {
      // An image itself is never spoken. Prefer its own title/alt, otherwise
      // a visible “图片说明：...” line immediately after it.
      const after = nextCaption(i + 1, 'image')
      const inline = stripInline(line).trim()
      if (pendingCaption !== null) {
        flushCaption()
        if (after) i = after.index
      } else if (inline) {
        out.push(inline)
        if (after) i = after.index
      } else if (after) {
        out.push(after.text)
        i = after.index
      }
      continue
    }

    if (TABLE_ROW.test(line)) {
      const block: string[] = []
      let j = i
      while (j < lines.length && TABLE_ROW.test(lines[j])) {
        block.push(lines[j])
        j++
      }
      // Tables themselves are skipped: pipe rows are unlistenable. A caption
      // is the only table content that should be voiced, whether it was put
      // before or after the table.
      let end = j - 1
      const after = nextCaption(j, 'table')
      if (pendingCaption !== null) {
        flushCaption()
        if (after) end = after.index
      } else if (existingCaption()) {
        if (after) end = after.index
      } else if (after) {
        out.push(after.text)
        end = after.index
      }
      i = end
      continue
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) continue // --- / *** / ___
    let s = line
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
    if (s.trim()) {
      flushCaption()
      out.push(s.trimEnd())
    }
  }
  flushCaption()

  return out
    .join('\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .replace(/ +([，。！？；：、,.!?;:])/g, '$1')
    .replace(/^[\s，。！？；：、,.!?;:]+/, '')
    .trim()
    .split('\n')
    // A caption line that survived as standalone text must never speak its
    // own label (“图片说明：…”). Only the explanation after the colon is speech.
    .map((line) => captionLine(line) ?? line)
    .join('\n')
    .trim()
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
    if (/^\s*\|/u.test(line)) return true
    const image = line.lastIndexOf('![')
    if (image >= 0 && !/^!\[[^\]]*\]\([^)]*\)/u.test(line.slice(image))) return true
    if (/<img\b[^>]*$/iu.test(line)) return true
    const comment = line.lastIndexOf('<!--')
    if (comment >= 0 && line.indexOf('-->', comment) < 0) return true
    return false
  }

  flush(): string {
    if (!this.buffer) return ''
    const line = this.buffer
    this.buffer = ''
    return this.shape(line)
  }

  private shape(line: string): string {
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
    return stripInline(line)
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
