/**
 * Speech shaping: turn assistant Markdown into something that sounds right
 * when read aloud.
 *
 * Two stages:
 * - `cleanForSpeech`: deterministic Markdown -> spoken plain text. Tables are
 *   converted into a sentence about the column that matters (highest value),
 *   because reading pipe rows aloud is unlistenable.
 * - `summarizeForSpeech`: extractive compression for long replies. Keeps the
 *   conclusion, numbers and action items; drops greetings, restated context
 *   and trailing offers.
 *
 * No model calls: synthesis stays fast and offline, and behaviour is testable.
 */

export interface SpeechOptions {
  /** Strip Markdown before speaking (default true). */
  clean?: boolean
  /** `stream`: speak sentence by sentence while generating; `summary`: speak
   *  a compressed version after the turn completes. */
  mode?: 'stream' | 'summary'
  /** Hard cap for the summarized speech (characters). */
  maxChars?: number
  /** Max sentences kept by the summarizer. */
  maxSentences?: number
  /** Replies at or below this length are spoken verbatim (after cleaning). */
  summarizeThreshold?: number
  /** English handling: `auto` (default) speaks English sentences in a mixed
   *  reply but stays silent for an all-English one; `skip` drops English;
   *  `read` reads everything. */
  english?: 'auto' | 'skip' | 'read'
}

const DEFAULTS = {
  maxChars: 180,
  maxSentences: 3,
  summarizeThreshold: 80,
  english: 'auto' as const,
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

function stripInline(s: string): string {
  let out = s
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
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
  let text = String(raw ?? '').replace(/\r\n?/g, '\n')

  // Fenced code: content is not speech material.
  text = text.replace(/```[\s\S]*?```/g, '\n').replace(/~~~[\s\S]*?~~~/g, '\n')

  const lines = text.split('\n')
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (TABLE_ROW.test(line)) {
      const block: string[] = []
      let j = i
      while (j < lines.length && TABLE_ROW.test(lines[j])) {
        block.push(lines[j])
        j++
      }
      const speech = tableToSpeech(block)
      if (speech) out.push(speech)
      i = j - 1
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
    if (s.trim()) out.push(s.trimEnd())
  }

  return out
    .join('\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .replace(/ +([，。！？；：、,.!?;:])/g, '$1')
    .replace(/^[\s，。！？；：、,.!?;:]+/, '')
    .trim()
}

const FILLER_PREFIX =
  /^(好的?|好嘞|当然|没问题|收到|明白|了解|我来|我先|我帮你|以下|下面|首先|总的来说|综上|总结一下|简单来说|希望|如果需要|如有需要|另外|顺便|不过|当然可以|OK|Okay)[，,、：:\s]+/i

const TRAILING_OFFER =
  /^(希望|如需|如果需要|如果还有|需要我|要不要|还有什么|随时|请问|你可以|建议你试试|以上)/

const SIGNAL =
  /(已完成|完成了|做完|已修复|修复完成|已提交|已推送|已关闭|已创建|成功|失败|报错|错误|异常|结论|结果|建议|注意|必须|需要|共|总计|合计|最高|最低|通过|未通过|剩余|下一步)/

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

/** Split into sentences, keeping terminal punctuation. */
function sentencesOf(text: string): string[] {
  const parts = text.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) ?? []
  return parts.map((s) => s.trim()).filter(Boolean)
}

function stripFiller(sentence: string): string {
  let s = sentence
  for (let i = 0; i < 3; i++) {
    const next = s.replace(FILLER_PREFIX, '')
    if (next === s) break
    s = next
  }
  return s.trim()
}

function scoreSentence(s: string, index: number, total: number): number {
  let score = 0
  if (SIGNAL.test(s)) score += 3
  if (/\d/.test(s)) score += 2
  if (/(因为|所以|因此|但是|不过|其中|第一|最后|如果|建议)/.test(s)) score += 1
  if (index === 0) score += 1
  if (index === total - 1) score += 1
  if (s.length < 6) score -= 1
  if (s.length > 100) score -= 1
  return score
}

/** Compress a long reply into a few spoken sentences. */
export function summarizeForSpeech(cleaned: string, options: SpeechOptions = {}): string {
  const maxChars = options.maxChars ?? DEFAULTS.maxChars
  const maxSentences = options.maxSentences ?? DEFAULTS.maxSentences
  const threshold = options.summarizeThreshold ?? DEFAULTS.summarizeThreshold
  if (!cleaned || cleaned.length <= threshold) return cleaned

  const raw = sentencesOf(cleaned)
    .map(stripFiller)
    .filter((s) => s && !TRAILING_OFFER.test(s))
  if (raw.length <= 1) return raw.join('') || cleaned

  const scored = raw.map((s, i) => ({ s, i, score: scoreSentence(s, i, raw.length) }))
  const picked: typeof scored = []
  let chars = 0
  for (const item of [...scored].sort((a, b) => b.score - a.score)) {
    if (picked.length >= maxSentences) break
    if (chars + item.s.length > maxChars && picked.length > 0) continue
    picked.push(item)
    chars += item.s.length
  }
  if (picked.length === 0) picked.push(scored[0])

  picked.sort((a, b) => a.i - b.i)
  let speech = picked.map((p) => p.s).join('')
  if (speech.length > maxChars) speech = `${speech.slice(0, maxChars - 1)}…`
  if (!/[。！？!?]$/.test(speech)) speech += '。'
  return speech
}

/** What to synthesize for a completed turn. */
export function speechForReply(raw: string, options: SpeechOptions = {}): string {
  const clean = options.clean ?? true
  let cleaned = clean ? cleanForSpeech(raw) : String(raw ?? '').trim()
  if (!cleaned) return ''
  // `clean: false` means raw passthrough: no shaping, no language filtering.
  const english = options.english ?? DEFAULTS.english
  if (clean && english === 'skip') cleaned = dropEnglishSentences(cleaned)
  // `auto`/`skip`: an all-English reply stays silent — a Chinese voice mangles
  // it, and digit-only leftovers ("0.8.2") read like noise. Mixed replies keep
  // both languages.
  if (clean && english !== 'read' && !CJK_RE.test(cleaned) && /[A-Za-z]/.test(String(raw ?? ''))) {
    return ''
  }
  if (!cleaned) return ''
  if ((options.mode ?? 'summary') === 'summary') return summarizeForSpeech(cleaned, options)
  return cleaned
}
