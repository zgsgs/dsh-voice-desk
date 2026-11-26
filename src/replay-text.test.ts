import { describe, expect, it } from 'vitest'
import { assistantText } from './message-text.ts'

describe('assistantText', () => {
  it('reads the DSH AssistantBlock shape (kind: text)', () => {
    expect(assistantText([
      { kind: 'text', text: '第一段' },
      { kind: 'tool-call', callId: 'c1', name: 'bash', argsRaw: '{}' },
      { kind: 'text', text: '第二段' },
    ])).toBe('第一段\n第二段')
  })

  it('keeps the legacy type field working', () => {
    expect(assistantText([{ type: 'text', text: '旧结构' }])).toBe('旧结构')
  })

  it('ignores empty and non-text blocks', () => {
    expect(assistantText([{ kind: 'reasoning', text: '思考' }, { kind: 'text', text: '' }])).toBe('')
  })
})
