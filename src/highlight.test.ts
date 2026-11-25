// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest'
import {
  buildTextIndex,
  clearSpokenHighlight,
  findSpokenRange,
  highlightSpokenText,
  normalizeForMatch,
  SPEAKING_HIGHLIGHT_NAME,
  supportsHighlightApi,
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
  })

  it('reports unsupported without the Custom Highlight API', () => {
    expect(supportsHighlightApi()).toBe(false)
    expect(highlightSpokenText(document.body, '任意')).toBe(false)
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
