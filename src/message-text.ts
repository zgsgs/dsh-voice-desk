import { buildSpeechPlan, renderSpeechPlan, visualCaption } from '@zgsgs/dsh-speech'

/**
 * DSH native assistant messages are a sequence of `text` / `tool-call`
 * blocks. Pictures, tables and chart fences live inside the text block as
 * Markdown, so the only reliable path is the structured `SpeechPlan`.
 */
export function assistantText(blocks: readonly any[]): string {
  return renderSpeechPlan(buildSpeechPlan(blocks))
}

/** Raw Markdown for the voice-brief path; never sent to the screen. */
export function assistantRawText(blocks: readonly any[]): string {
  return blocks
    .filter((block) => block && (block.kind === 'text' || block.type === 'text') && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n\n')
}

export { visualCaption }
