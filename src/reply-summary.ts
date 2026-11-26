/**
 * On-screen reply summary.
 *
 * The card above an assistant reply is a *display* surface, so it must stay
 * readable even when the speech settings ask for Chinese-only audio. It
 * reuses the deterministic speech cleaner (URLs, paths, Markdown noise) and
 * the extractive summarizer, then keeps a short standalone paragraph.
 *
 * No model calls: the card appears the moment the reply settles, and its text
 * is identical to what "read summary" sends to the host.
 */

import { cleanForSpeech, summarizeForSpeech, type SpeechOptions } from './speech.ts'

/** Replies shorter than this are already one glance; no card. */
export const SUMMARY_MIN_LENGTH = 180

/** Paragraph budget for the card (one comfortable screen paragraph). */
const SUMMARY_MAX_CHARS = 180

/**
 * Build the declarative summary shown above a reply.
 * @param raw - Assistant Markdown.
 * @param options - Speech limits from the host config.
 * @returns One clean paragraph, or '' when the reply is short/unusable.
 */
export function replySummary(raw: string, options: SpeechOptions = {}): string {
  const cleaned = cleanForSpeech(String(raw ?? ''))
  if (cleaned.length < SUMMARY_MIN_LENGTH) return ''
  const summary = summarizeForSpeech(cleaned, {
    ...options,
    // The display card has its own budget; do not let a short speech cap
    // truncate it into a stub.
    maxChars: Math.max(SUMMARY_MAX_CHARS, options.maxChars ?? SUMMARY_MAX_CHARS),
    maxSentences: Math.min(3, Math.max(2, options.maxSentences ?? 3)),
    summarizeThreshold: 0,
  })
  return summary.trim()
}
