/**
 * Speech shaping: turn assistant Markdown into something that sounds right
 * when read aloud.
 *
 * `cleanForSpeech`: deterministic Markdown -> spoken plain text. Tables are
 * converted into a sentence about the column that matters (highest value),
 * because reading pipe rows aloud is unlistenable. The voice plugin always
 * speaks the cleaned full reply; summarising is a separate plugin's job.
 */

export interface SpeechOptions {
  /** Strip Markdown before speaking (default true). */
  clean?: boolean
  /** @deprecated ignored: the voice plugin always speaks the full reply. */
  mode?: 'stream' | 'summary'
  /** @deprecated ignored: summary reading belongs to a separate plugin. */
  read?: 'summary' | 'full'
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
