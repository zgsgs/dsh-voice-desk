/** Concatenate the text blocks of an assistant message. */
export function assistantText(blocks: readonly any[]): string {
  return blocks
    .filter((b) => b && (b.kind === 'text' || b.type === 'text') && typeof b.text === 'string')
    .map((b) => b.text as string)
    .join('\n')
}
