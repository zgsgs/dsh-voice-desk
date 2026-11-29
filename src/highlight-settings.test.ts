// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  __resetHighlightCache,
  applyHighlightTheme,
  DEFAULT_HIGHLIGHT,
  highlightSettings,
  resetHighlight,
  setHighlightColor,
  setHighlightMode,
  setHighlightOpacity,
  setHighlightTextColor,
} from './highlight-settings.ts'

describe('highlight appearance settings', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetHighlightCache()
    document.documentElement.removeAttribute('style')
    document.documentElement.removeAttribute('data-dshv-highlight-mode')
  })

  it('defaults to a 60% yellow background with a green text preset', () => {
    expect(highlightSettings()).toEqual({ mode: 'background', color: '#ffd400', opacity: 60, textColor: '#7ee787' })
    expect(DEFAULT_HIGHLIGHT).toEqual({ mode: 'background', color: '#ffd400', opacity: 60, textColor: '#7ee787' })
  })

  it('stores a new color and opacity', () => {
    expect(setHighlightColor('#4D6BFE')).toBe(true)
    expect(setHighlightOpacity(35)).toBe(true)
    expect(highlightSettings()).toEqual({ mode: 'background', color: '#4d6bfe', opacity: 35, textColor: '#7ee787' })
    expect(JSON.parse(localStorage.getItem('dsh-voice:highlight')!)).toEqual({
      mode: 'background', color: '#4d6bfe', opacity: 35, textColor: '#7ee787',
    })
  })

  it('rejects malformed colors and clamps opacity to 10–90', () => {
    expect(setHighlightColor('yellow')).toBe(false)
    expect(setHighlightColor('#fff')).toBe(false)
    expect(setHighlightOpacity(3)).toBe(true)
    expect(highlightSettings().opacity).toBe(10)
    expect(setHighlightOpacity(99)).toBe(true)
    expect(highlightSettings().opacity).toBe(90)
    expect(setHighlightOpacity(Number.NaN)).toBe(false)
  })

  it('applies the appearance as CSS variables for both API and inline paths', () => {
    applyHighlightTheme({ mode: 'background', color: '#ffd400', opacity: 60, textColor: '#7ee787' })
    expect(document.documentElement.style.getPropertyValue('--dshv-highlight-color')).toBe('#ffd400')
    expect(document.documentElement.style.getPropertyValue('--dshv-highlight-opacity')).toBe('60%')
    expect(document.documentElement.style.getPropertyValue('--dshv-highlight-text-color')).toBe('#7ee787')
    expect(document.documentElement.dataset.dshvHighlightMode).toBe('background')
  })

  it('switches to green text without touching the marker settings', () => {
    expect(setHighlightMode('text')).toBe(true)
    expect(setHighlightTextColor('#7EE787')).toBe(true)
    expect(highlightSettings()).toEqual({ mode: 'text', color: '#ffd400', opacity: 60, textColor: '#7ee787' })
    expect(document.documentElement.dataset.dshvHighlightMode).toBe('text')
    expect(setHighlightMode('background')).toBe(true)
    expect(highlightSettings().color).toBe('#ffd400')
    expect(highlightSettings().opacity).toBe(60)
  })

  it('resets to the default yellow', () => {
    setHighlightColor('#123456')
    setHighlightOpacity(80)
    resetHighlight()
    expect(highlightSettings()).toEqual({ mode: 'background', color: '#ffd400', opacity: 60, textColor: '#7ee787' })
  })
})
