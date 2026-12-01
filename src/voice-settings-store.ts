/**
 * Host-owned speech settings.
 *
 * The settings used to live in each browser's localStorage. Two clients then
 * pushed different values to the same host and the last connection won. Voice
 * was moved to host memory first, but that meant a DSH restart lost the user's
 * choice. This store is the single host-side source of truth for every speech
 * setting, persisted atomically under the DSH profile.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export interface HostSpeechSettings {
  voice: string
  rate: number
  volume: number
  autoRead: boolean
  /**
   * External plugins the user has switched off in this plugin's settings.
   * Unknown ids are kept so a plugin that is temporarily unloaded stays off
   * when it registers again.
   */
  disabledSources?: string[]
  /**
   * Optional custom-TTS voice override. Undefined means the profile's
   * `tts.voice` stays authoritative; an empty string means the user
   * explicitly cleared it and the Edge fallback voice should be used.
   */
  ttsVoice?: string
}

interface SettingsFile extends HostSpeechSettings {
  version: 1
  updatedAt: string
}

export const SETTINGS_VERSION = 1

/** Parse a settings file; anything malformed is treated as "no saved value". */
export function parseHostSpeechSettings(raw: string): HostSpeechSettings | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (parsed === null || typeof parsed !== 'object') return null
  const value = parsed as Partial<SettingsFile>
  if (value.version !== SETTINGS_VERSION) return null
  if (typeof value.voice !== 'string' || value.voice.trim() === '') return null
  if (typeof value.rate !== 'number' || !Number.isFinite(value.rate)) return null
  if (typeof value.volume !== 'number' || !Number.isFinite(value.volume)) return null
  if (typeof value.autoRead !== 'boolean') return null
  const ttsVoice = typeof value.ttsVoice === 'string'
    ? value.ttsVoice.trim().slice(0, 120)
    : undefined
  const disabledSources = normalizeDisabledSources(value.disabledSources)
  return {
    voice: value.voice,
    rate: value.rate,
    volume: value.volume,
    autoRead: value.autoRead,
    ...(disabledSources.length === 0 ? {} : { disabledSources }),
    ...(ttsVoice === undefined ? {} : { ttsVoice }),
  }
}

function normalizeDisabledSources(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const id = item.trim()
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id)) continue
    seen.add(id)
    if (seen.size >= 100) break
  }
  return [...seen]
}

export class VoiceSettingsStore {
  readonly file: string

  constructor(file: string) {
    this.file = file
  }

  load(): HostSpeechSettings | null {
    if (!existsSync(this.file)) return null
    try {
      return parseHostSpeechSettings(readFileSync(this.file, 'utf8'))
    } catch {
      return null
    }
  }

  /**
   * Write the whole settings document through a temp file + rename. A crash
   * mid-write must never leave a half-written file that silently resets the
   * user's voice on the next launch.
   */
  save(settings: HostSpeechSettings): void {
    const dir = dirname(this.file)
    mkdirSync(dir, { recursive: true })
    const document: SettingsFile = {
      version: SETTINGS_VERSION,
      ...settings,
      updatedAt: new Date().toISOString(),
    }
    const tmp = `${this.file}.${process.pid}.tmp`
    try {
      writeFileSync(tmp, JSON.stringify(document, null, 2) + '\n', { mode: 0o600 })
      renameSync(tmp, this.file)
    } catch (error) {
      try { unlinkSync(tmp) } catch { /* temp may not exist */ }
      throw error
    }
  }
}
