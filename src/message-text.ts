import { imageCaption } from './speech.ts'

/** Blocks that render a visual; their caption is the only speakable text. */
const VISUAL_BLOCK = new Set(['image', 'chart', 'diagram', 'figure', 'table'])

export function visualCaption(block: any): string {
  const type = block.kind === undefined ? block.type : block.kind
  if (!VISUAL_BLOCK.has(type)) return ''
  const raw = block.caption ?? block.alt ?? block.title
  return typeof raw === 'string' ? imageCaption(raw, '') : ''
}

/** Concatenate the text blocks of an assistant message. */
export function assistantText(blocks: readonly any[]): string {
  const parts: string[] = []
  for (const block of blocks) {
    if (!block) continue
    if ((block.kind === 'text' || block.type === 'text') && typeof block.text === 'string') {
      parts.push(block.text)
      continue
    }
    const caption = visualCaption(block)
    if (caption) parts.push(caption)
  }
  return parts.join('\n')
}
