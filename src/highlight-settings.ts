/**
 * Read-along highlight appearance, kept in localStorage so changing it
 * takes effect immediately without restarting the host.
 *
 * Two styles share one setting record:
 * - `background`: a translucent marker behind the text (default yellow 60%).
 * - `text`: the text itself turns green; the background stays transparent.
 *
 * The two colors/opacities are stored independently, so switching styles does
 * not destroy the other mode's custom appearance.
 */
export type HighlightMode = 'background' | 'text'

export interface HighlightSettings {
  mode: HighlightMode
  /** #rrggbb, background tint in `background` mode. */
  color: string
  /** Background opacity in percent (10–90). */
  opacity: number
  /** #rrggbb, text color in `text` mode. */
  textColor: string
}

export const DEFAULT_HIGHLIGHT: HighlightSettings = {
  mode: 'background',
  color: '#ffd400',
  opacity: 60,
  textColor: '#7ee787',
}

const HIGHLIGHT_KEY = 'dsh-voice:highlight'
let highlightOverride: HighlightSettings | null = null
const highlightListeners = new Set<() => void>()

function validColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

function clampOpacity(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.min(90, Math.max(10, Math.round(value)))
}

function normalize(parsed: Partial<HighlightSettings>): HighlightSettings | null {
  if (!validColor(parsed.color)) return null
  const opacity = clampOpacity(parsed.opacity)
  if (opacity === null) return null
  return {
    mode: parsed.mode === 'text' ? 'text' : 'background',
    color: parsed.color.toLowerCase(),
    opacity,
    textColor: validColor(parsed.textColor) ? parsed.textColor.toLowerCase() : DEFAULT_HIGHLIGHT.textColor,
  }
}

export function highlightSettings(): HighlightSettings {
  if (highlightOverride !== null) return highlightOverride
  try {
    const raw = localStorage.getItem(HIGHLIGHT_KEY)
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<HighlightSettings>
      const settings = normalize(parsed)
      // Old records only had color+opacity; keep them on the marker style.
      if (settings !== null) return settings
    }
  } catch {
    // Corrupt JSON / storage disabled: fall through to the defaults.
  }
  return { ...DEFAULT_HIGHLIGHT }
}

export function subscribeHighlight(fn: () => void): () => void {
  highlightListeners.add(fn)
  return () => highlightListeners.delete(fn)
}

function emitHighlight(): void {
  applyHighlightTheme()
  for (const fn of highlightListeners) fn()
}

function save(next: HighlightSettings): void {
  highlightOverride = next
  try { localStorage.setItem(HIGHLIGHT_KEY, JSON.stringify(next)) } catch { /* storage off */ }
  emitHighlight()
}

/** Returns false when the color is not a plain #rrggbb value. */
export function setHighlightColor(color: string): boolean {
  if (!validColor(color)) return false
  save({ ...highlightSettings(), color: color.toLowerCase() })
  return true
}

/** Returns false when the text color is not a plain #rrggbb value. */
export function setHighlightTextColor(color: string): boolean {
  if (!validColor(color)) return false
  save({ ...highlightSettings(), textColor: color.toLowerCase() })
  return true
}

export function setHighlightMode(mode: HighlightMode): boolean {
  if (mode !== 'background' && mode !== 'text') return false
  save({ ...highlightSettings(), mode })
  return true
}

/** Opacity is clamped to 10–90%; the stored value is rounded. */
export function setHighlightOpacity(opacity: number): boolean {
  const clamped = clampOpacity(opacity)
  if (clamped === null) return false
  save({ ...highlightSettings(), opacity: clamped })
  return true
}

export function resetHighlight(): void {
  save({ ...DEFAULT_HIGHLIGHT })
}

/** Push the current appearance into CSS variables consumed by the styles. */
export function applyHighlightTheme(settings: HighlightSettings = highlightSettings()): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.dshvHighlightMode = settings.mode
  root.style.setProperty('--dshv-highlight-color', settings.color)
  root.style.setProperty('--dshv-highlight-opacity', `${settings.opacity}%`)
  root.style.setProperty('--dshv-highlight-text-color', settings.textColor)
}

/** Test hook: drop the module cache so localStorage is the only source. */
export function __resetHighlightCache(): void {
  highlightOverride = null
  emitHighlight()
}
