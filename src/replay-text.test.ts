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

  it('reads descriptive image and chart captions only', () => {
    expect(assistantText([
      { type: 'text', text: '前面' },
      { type: 'image', alt: '2026 年销量趋势图' },
      { type: 'image', alt: 'chart' },
      { type: 'chart', caption: '图表说明：下半年回升。' },
      { type: 'table', caption: '表格说明：31 版延迟最低。' },
    ])).toBe('前面\n2026 年销量趋势图\n下半年回升。\n31 版延迟最低。')
  })

  it('prefers a descriptive hover title over a generic alt', () => {
    expect(assistantText([
      { type: 'image', alt: '趋势图', title: '趋势图：下半年回升' },
    ])).toBe('趋势图：下半年回升')
  })

  it('drops a duplicate post-caption when the visual already has a caption', () => {
    expect(assistantText([
      { type: 'image', alt: '趋势图', title: '趋势图：下半年回升' },
      { type: 'text', text: '图片说明：这句不该被读。' },
    ])).toBe('趋势图：下半年回升')
  })

  it('keeps the explanation when the visual has no caption, without the label', () => {
    expect(assistantText([
      { type: 'image', alt: '图片' },
      { type: 'text', text: '图片说明：这是一张测试图。' },
    ])).toBe('这是一张测试图。')
  })
})
