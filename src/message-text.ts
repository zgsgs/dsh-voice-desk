import { captionOnlyText, imageCaption } from './speech.ts'

/** Blocks that render a visual; their caption is the only speakable text. */
const VISUAL_BLOCK = new Set(['image', 'chart', 'diagram', 'figure', 'table'])

export function visualCaption(block: any): string {
  const type = block.kind === undefined ? block.type : block.kind
  if (!VISUAL_BLOCK.has(type)) return ''
  // A visual may carry several descriptive fields. Prefer an explicit
  // caption, then the hover title, then alt text; `imageCaption` filters out
  // generic values such as “图片/图表”.
  for (const raw of [block.caption, block.title, block.alt]) {
    if (typeof raw !== 'string') continue
    const caption = imageCaption(raw, '')
    if (caption) return caption
  }
  return ''
}

/** Concatenate the text blocks of an assistant message. */
export function assistantText(blocks: readonly any[]): string {
  const parts: string[] = []
  let previousVisualHadCaption = false
  for (const block of blocks) {
    if (!block) continue
    if ((block.kind === 'text' || block.type === 'text') && typeof block.text === 'string') {
      // DSH often emits the visual block and its visible caption as two
      // separate blocks. If the visual already spoke its own title, the next
      // caption-only text block is a duplicate and must not be replayed.
      if (previousVisualHadCaption && captionOnlyText(block.text) !== null) {
        previousVisualHadCaption = false
        continue
      }
      parts.push(block.text)
      previousVisualHadCaption = false
      continue
    }
    const caption = visualCaption(block)
    if (caption) parts.push(caption)
    previousVisualHadCaption = caption !== ''
  }
  return parts.join('\n')
}
