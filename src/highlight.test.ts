// @vitest-environment jsdom
import { describe, expect, it, beforeEach, vi } from 'vitest'
import {
  buildTextIndex,
  clearSpokenHighlight,
  findSpokenRange,
  highlightSpokenText,
  normalizeForMatch,
  resetSpokenCursor,
  SPEAKING_HIGHLIGHT_NAME,
  supportsHighlightApi,
  AUTO_FOLLOW_PAUSE_MS,
  __resetScrollIntent,
} from './highlight.ts'

describe('normalizeForMatch', () => {
  it('drops whitespace and case so cleaned speech still matches the DOM', () => {
    expect(normalizeForMatch('**已推送** 到 GitHub')).toBe('**已推送**到github')
    expect(normalizeForMatch('已推送 到 GitHub')).toBe('已推送到github')
  })

  it('ignores zero-width characters', () => {
    expect(normalizeForMatch('推\u200d广')).toBe('推广')
  })
})

describe('findSpokenRange', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('spans text nodes split by inline markup', () => {
    document.body.innerHTML = '<p>已经推到 <b>GitHub</b> 上了，版本 0.8.2。</p>'
    const range = findSpokenRange(document.body, '推到 GitHub 上了')
    expect(range).not.toBeNull()
    expect(range!.toString()).toBe('推到 GitHub 上了')
  })

  it('ignores punctuation differences caused by Markdown stripping', () => {
    document.body.innerHTML = '<p>任务已完成。</p>'
    expect(findSpokenRange(document.body, '任务已完成')).not.toBeNull()
  })

  it('picks the newest occurrence when the same line appears twice', () => {
    document.body.innerHTML = '<p>已发布</p><p>别的</p><p>已发布</p>'
    const range = findSpokenRange(document.body, '已发布')
    expect(range!.startContainer.parentElement?.textContent).toBe('已发布')
    const all = document.body.querySelectorAll('p')
    expect(range!.startContainer.parentElement).toBe(all[2])
  })

  it('never matches inside the plugin’s own overlay', () => {
    document.body.innerHTML =
      '<div class="dshv-panel">这条回复要点一下才读。</div><p>正文</p>'
    expect(findSpokenRange(document.body, '这条回复')).toBeNull()
  })

  it('returns null when the sentence is absent', () => {
    document.body.innerHTML = '<p>完全不同的内容</p>'
    expect(findSpokenRange(document.body, '找不到这句')).toBeNull()
  })

  it('indexes only visible characters', () => {
    document.body.innerHTML = '<p>a b</p>'
    const index = buildTextIndex(document.body)
    expect(index.chars).toBe('ab')
    expect(index.points).toHaveLength(2)
  })
})

describe('highlight lifecycle', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    __resetScrollIntent()
    resetSpokenCursor()
  })

  it('reports unsupported without the Custom Highlight API', () => {
    expect(supportsHighlightApi()).toBe(false)
    expect(highlightSpokenText(document.body, '任意')).toBe(false)
  })

  it('wraps the spoken text in an inline span when the API is unavailable', () => {
    document.body.innerHTML = '<p>正在朗读这一句。</p>'
    expect(supportsHighlightApi()).toBe(false)
    expect(highlightSpokenText(document.body, '正在朗读这一句')).toBe(true)
    const span = document.querySelector('.dshv-speaking-inline')
    expect(span).toBeTruthy()
    expect(span!.textContent).toBe('正在朗读这一句')
    expect(span!.parentElement?.tagName).toBe('P')
    clearSpokenHighlight()
    expect(document.querySelector('.dshv-speaking-inline')).toBeNull()
    expect(document.body.textContent).toBe('正在朗读这一句。')
  })

  it('wraps text split by inline markup and restores it on clear', () => {
    document.body.innerHTML = '<p>已经推到 <b>GitHub</b> 上了。</p>'
    expect(highlightSpokenText(document.body, '推到 GitHub 上了')).toBe(true)
    expect(document.querySelectorAll('.dshv-speaking-inline')).toHaveLength(3)
    expect(document.body.textContent).toBe('已经推到 GitHub 上了。')
    clearSpokenHighlight()
    expect(document.querySelectorAll('.dshv-speaking-inline')).toHaveLength(0)
    expect(document.body.textContent).toBe('已经推到 GitHub 上了。')
  })

  it('moves the marker to the next sentence without leaving old wrappers', () => {
    document.body.innerHTML = '<p>第一句。第二句。</p>'
    expect(highlightSpokenText(document.body, '第一句')).toBe(true)
    expect(highlightSpokenText(document.body, '第二句')).toBe(true)
    expect(document.querySelectorAll('.dshv-speaking-inline')).toHaveLength(1)
    expect(document.querySelector('.dshv-speaking-inline')!.textContent).toBe('第二句')
    clearSpokenHighlight()
    expect(document.body.textContent).toBe('第一句。第二句。')
  })

  it('follows the speech cursor instead of jumping to the last duplicate', () => {
    document.body.innerHTML =
      '<div id="old"><p>已发布</p></div>' +
      '<div id="live">' +
      '<p>先给结论</p>' +
      '<p>第一处已发布</p>' +
      '<p>中间继续</p>' +
      '<p>第二处已发布</p>' +
      '<p>最后收尾</p>' +
      '</div>'
    const frame = (seq: number) => ({ sessionId: 'turn-1', seq })
    const highlighted = () =>
      document.querySelector('.dshv-speaking-inline')!.closest('p')!.textContent
    expect(highlightSpokenText(document.body, '先给结论', frame(0))).toBe(true)
    // The client clears the painted span between audio frames; that must not
    // throw away the ordered cursor.
    clearSpokenHighlight()
    expect(highlightSpokenText(document.body, '已发布', frame(1))).toBe(true)
    expect(highlighted()).toBe('第一处已发布')
    clearSpokenHighlight()
    expect(highlightSpokenText(document.body, '中间继续', frame(2))).toBe(true)
    expect(highlighted()).toBe('中间继续')
    clearSpokenHighlight()
    expect(highlightSpokenText(document.body, '已发布', frame(3))).toBe(true)
    expect(highlighted()).toBe('第二处已发布')
    clearSpokenHighlight()
  })

  it('never paints the reader prompt when the spoken phrase only exists there', () => {
    document.body.innerHTML =
      '<div data-chat-turn="1">' +
      '<div data-chat-node-key="user:1"><div data-message-bubble>![趋势图](x.png "趋势图：下半年回升")</div></div>' +
      '<div data-chat-node-key="assistant:1"><p>语音测试</p><p>正文继续</p></div>' +
      '</div>'
    const frame = { sessionId: 'turn-1', seq: 0 }
    expect(highlightSpokenText(document.body, '趋势图：下半年回升', frame)).toBe(false)
    expect(document.querySelector('.dshv-speaking-inline')).toBeNull()
    expect(highlightSpokenText(document.body, '语音测试', frame)).toBe(true)
    expect(document.querySelector('.dshv-speaking-inline')!.closest('[data-chat-node-key]')!.getAttribute('data-chat-node-key')).toBe('assistant:1')
  })

  it('scopes auto playback to the newest turn and manual replay to its message', () => {
    document.body.innerHTML =
      '<div data-chat-turn="1">' +
      '<div data-chat-node-key="user:1"><div data-message-bubble>旧问题</div></div>' +
      '<div data-chat-node-key="assistant:old"><p>旧回复已发布</p></div>' +
      '</div>' +
      '<div data-chat-turn="2">' +
      '<div data-chat-node-key="user:2"><div data-message-bubble>已发布</div></div>' +
      '<div data-chat-node-key="assistant:new"><p>新回复已发布</p></div>' +
      '</div>'
    const nodeKey = () => document.querySelector('.dshv-speaking-inline')!.closest('[data-chat-node-key]')!.getAttribute('data-chat-node-key')
    expect(highlightSpokenText(document.body, '已发布', { sessionId: 's', seq: 0 })).toBe(true)
    expect(nodeKey()).toBe('assistant:new')
    clearSpokenHighlight()
    expect(highlightSpokenText(document.body, '已发布', { sessionId: 's', seq: 0, messageId: 'assistant:old' })).toBe(true)
    expect(nodeKey()).toBe('assistant:old')
    clearSpokenHighlight()
  })

  it('uses the reply body sibling, not its cost footer, in real DSH structure', () => {
    document.body.innerHTML =
      '<div class="flow">' +
      '<div data-chat-turn="18" data-chat-flow-kind="user-message"><div data-message-bubble>今天先做登录页还是先修按钮</div></div>' +
      '<div data-chat-turn="18" data-chat-flow-kind="turn-process">已完成，用时 8秒</div>' +
      '<div data-chat-turn="18" data-chat-flow-kind="assistant-step"><p>今天先做登录页，按钮明天再修。</p></div>' +
      '<div data-chat-turn="18" data-chat-flow-kind="turn-tail" class="footer">' +
      '<button class="dshv-replay" data-dshv-replay-message="m18">朗读</button>' +
      '<span>本轮费用 ≈ ¥0.0046 04:12</span>' +
      '</div>' +
      '</div>'
    const frame = { sessionId: 's', seq: 0, messageId: 'm18' }
    const highlighted = () => document.querySelector('.dshv-speaking-inline')?.closest('[data-chat-turn]')
    expect(highlightSpokenText(document.body, '今天先做登录页，按钮明天再修', frame)).toBe(true)
    expect(highlighted()?.querySelector('.dshv-replay')).toBeNull()
    expect(highlighted()?.textContent).toContain('今天先做登录页，按钮明天再修')
    expect(highlighted()?.textContent).not.toContain('本轮费用')
    clearSpokenHighlight()
    // Neither the cost footer nor the turn-process status may become the scope.
    expect(highlightSpokenText(document.body, '本轮费用', frame)).toBe(false)
    expect(highlightSpokenText(document.body, '已完成', frame)).toBe(false)
    expect(document.querySelector('.dshv-speaking-inline')).toBeNull()
    clearSpokenHighlight()
  })

  it('follows the last replay button for auto playback and spans split body blocks', () => {
    document.body.innerHTML =
      '<div class="flow">' +
      '<div data-chat-turn="1"><p>旧回复</p></div>' +
      '<div data-chat-turn="1" class="footer"><button class="dshv-replay" data-dshv-replay-message="old">朗读</button><span>本轮费用 ≈ ¥0.01</span></div>' +
      '<div data-chat-turn="2"><p>新回复第一段。</p></div>' +
      '<div data-chat-turn="2"><p>新回复第二段。</p></div>' +
      '<div data-chat-turn="2" class="footer"><button class="dshv-replay" data-dshv-replay-message="new">朗读</button><span>本轮费用 ≈ ¥0.02</span></div>' +
      '</div>'
    expect(highlightSpokenText(document.body, '新回复第二段', { sessionId: 's', seq: 0 })).toBe(true)
    expect(document.querySelector('.dshv-speaking-inline')!.textContent).toBe('新回复第二段')
    clearSpokenHighlight()
    expect(highlightSpokenText(document.body, '新回复第一段', { sessionId: 's', seq: 0 })).toBe(true)
    expect(document.querySelector('.dshv-speaking-inline')!.textContent).toBe('新回复第一段')
    clearSpokenHighlight()
  })

  it('scrolls a fully off-screen sentence into view', () => {
    const rectDesc = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects')
    const scrollDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    const scroll = vi.fn()
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: () => [{ left: 10, top: -500, bottom: -482, width: 120, height: 18, right: 130 }],
    })
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scroll })
    try {
      document.body.innerHTML = '<p>这句在屏幕外。</p>'
      expect(highlightSpokenText(document.body, '这句在屏幕外')).toBe(true)
      expect(scroll).toHaveBeenCalledWith({ block: 'center', inline: 'nearest', behavior: 'smooth' })
      clearSpokenHighlight()
    } finally {
      if (rectDesc) Object.defineProperty(Range.prototype, 'getClientRects', rectDesc)
      else delete (Range.prototype as any).getClientRects
      if (scrollDesc) Object.defineProperty(Element.prototype, 'scrollIntoView', scrollDesc)
      else delete (Element.prototype as any).scrollIntoView
    }
  })

  it('does not yank the transcript back after a manual scroll', () => {
    const rectDesc = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects')
    const scrollDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    const scroll = vi.fn()
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: () => [{ left: 10, top: -500, bottom: -482, width: 120, height: 18, right: 130 }],
    })
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scroll })
    vi.useFakeTimers()
    try {
      document.body.innerHTML = '<p>这句在屏幕外。</p>'
      vi.setSystemTime(1000)
      expect(highlightSpokenText(document.body, '这句在屏幕外')).toBe(true)
      expect(scroll).toHaveBeenCalled()
      clearSpokenHighlight()
      scroll.mockClear()

      vi.setSystemTime(2000)
      expect(highlightSpokenText(document.body, '这句在屏幕外')).toBe(true)
      scroll.mockClear()
      window.dispatchEvent(new Event('wheel'))
      expect(highlightSpokenText(document.body, '这句在屏幕外')).toBe(true)
      expect(scroll).not.toHaveBeenCalled()

      vi.setSystemTime(2000 + AUTO_FOLLOW_PAUSE_MS + 1)
      expect(highlightSpokenText(document.body, '这句在屏幕外')).toBe(true)
      expect(scroll).toHaveBeenCalled()
      clearSpokenHighlight()
    } finally {
      vi.useRealTimers()
      if (rectDesc) Object.defineProperty(Range.prototype, 'getClientRects', rectDesc)
      else delete (Range.prototype as any).getClientRects
      if (scrollDesc) Object.defineProperty(Element.prototype, 'scrollIntoView', scrollDesc)
      else delete (Element.prototype as any).scrollIntoView
    }
  })

  it('sets and clears a named highlight when the API exists', () => {
    class FakeHighlight {
      ranges: Range[]
      constructor(...ranges: Range[]) {
        this.ranges = ranges
      }
    }
    ;(globalThis as any).CSS = { Highlight: FakeHighlight, highlights: new Map() }
    document.body.innerHTML = '<p>正在朗读这一句。</p>'
    expect(highlightSpokenText(document.body, '正在朗读这一句')).toBe(true)
    const painted = (globalThis as any).CSS.highlights.get(SPEAKING_HIGHLIGHT_NAME)
    expect(painted.ranges[0].toString()).toBe('正在朗读这一句')
    clearSpokenHighlight()
    expect((globalThis as any).CSS.highlights.has(SPEAKING_HIGHLIGHT_NAME)).toBe(false)
  })
})
