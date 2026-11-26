/**
 * Read-along highlight appearance, kept in localStorage so changing it
 * takes effect immediately without restarting the host.
 *
 * Default is a 60%-opaque yellow: visible on both light and dark transcripts,
 * but still readable through the text.
 */
export interface HighlightSettings {
  /** #rrggbb, used as the background tint. */
  color: string
  /** Background opacity in percent (10–90). */
  opacity: number
}

export const DEFAULT_HIGHLIGHT: HighlightSettings = { color: '#ffd400', opacity: 60 }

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

export function highlightSettings(): HighlightSettings {
  if (highlightOverride !== null) return highlightOverride
  try {
    const raw = localStorage.getItem(HIGHLIGHT_KEY)
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<HighlightSettings>
      if (validColor(parsed.color) && clampOpacity(parsed.opacity) !== null) {
        return { color: parsed.color.toLowerCase(), opacity: clampOpacity(parsed.opacity)! }
      }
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
  document.documentElement.style.setProperty('--dshv-highlight-color', settings.color)
  document.documentElement.style.setProperty('--dshv-highlight-opacity', `${settings.opacity}%`)
}

/** Test hook: drop the module cache so localStorage is the only source. */
export function __resetHighlightCache(): void {
  highlightOverride = null
  emitHighlight()
}
