import { buildSpeechPlan, renderSpeechPlan, visualCaption } from './speech.ts'

/**
 * DSH native assistant messages are a sequence of `text` / `tool-call`
 * blocks. Pictures, tables and chart fences live inside the text block as
 * Markdown, so the only reliable path is the structured `SpeechPlan`.
 */
export function assistantText(blocks: readonly any[]): string {
  return renderSpeechPlan(buildSpeechPlan(blocks))
}

export { visualCaption }
