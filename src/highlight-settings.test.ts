// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  __resetHighlightCache,
  applyHighlightTheme,
  DEFAULT_HIGHLIGHT,
  highlightSettings,
  resetHighlight,
  setHighlightColor,
  setHighlightOpacity,
} from './highlight-settings.ts'

describe('highlight appearance settings', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetHighlightCache()
    document.documentElement.removeAttribute('style')
  })

  it('defaults to a 60% yellow background', () => {
    expect(highlightSettings()).toEqual({ color: '#ffd400', opacity: 60 })
    expect(DEFAULT_HIGHLIGHT).toEqual({ color: '#ffd400', opacity: 60 })
  })

  it('stores a new color and opacity', () => {
    expect(setHighlightColor('#4D6BFE')).toBe(true)
    expect(setHighlightOpacity(35)).toBe(true)
    expect(highlightSettings()).toEqual({ color: '#4d6bfe', opacity: 35 })
    expect(JSON.parse(localStorage.getItem('dsh-voice:highlight')!)).toEqual({
      color: '#4d6bfe', opacity: 35,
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
    applyHighlightTheme({ color: '#ffd400', opacity: 60 })
    expect(document.documentElement.style.getPropertyValue('--dshv-highlight-color')).toBe('#ffd400')
    expect(document.documentElement.style.getPropertyValue('--dshv-highlight-opacity')).toBe('60%')
  })

  it('resets to the default yellow', () => {
    setHighlightColor('#123456')
    setHighlightOpacity(80)
    resetHighlight()
    expect(highlightSettings()).toEqual({ color: '#ffd400', opacity: 60 })
  })
})
