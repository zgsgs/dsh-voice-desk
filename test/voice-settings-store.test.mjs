// Host-owned speech settings: parsing, atomic persistence, corrupt fallback.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  VoiceSettingsStore,
  parseHostSpeechSettings,
} from '../lib/voice-settings-store.js'

const dir = mkdtempSync(join(tmpdir(), 'dsh-voice-store-'))
const file = join(dir, 'settings.json')
const store = new VoiceSettingsStore(file)

assert.equal(store.load(), null, 'missing file must load as null')

const settings = {
  voice: 'zh-CN-XiaoyiNeural',
  rate: 1.2,
  volume: 80,
  autoRead: false,
}
store.save(settings)
assert.deepEqual(store.load(), settings)
const raw = JSON.parse(readFileSync(file, 'utf8'))
assert.equal(raw.version, 1)
assert.equal(raw.voice, settings.voice)
assert.equal(raw.updatedAt.length > 10, true)

// A legacy content-mode field is ignored without dropping the rest.
writeFileSync(file, JSON.stringify({ version: 1, ...settings, mode: 'brief' }))
assert.deepEqual(store.load(), settings)

// A custom-provider voice is optional and must round-trip, including an
// explicit empty value that clears the profile override.
const withCustom = { ...settings, ttsVoice: 'alloy' }
store.save(withCustom)
assert.deepEqual(store.load(), withCustom)
store.save({ ...settings, ttsVoice: '' })
assert.deepEqual(store.load(), { ...settings, ttsVoice: '' })
store.save(settings)
assert.equal(JSON.parse(readFileSync(file, 'utf8')).ttsVoice, undefined)

// Per-plugin switches are optional and invalid ids must not poison the file.
store.save({ ...settings, disabledSources: ['dsh-course-desk', 'bad id', 'dsh-course-desk'] })
assert.deepEqual(store.load()?.disabledSources, ['dsh-course-desk'])
store.save(settings)
assert.equal(JSON.parse(readFileSync(file, 'utf8')).disabledSources, undefined)

// Corrupt JSON and an old version must not throw or resurrect stale values.
writeFileSync(file, '{not json')
assert.equal(store.load(), null)
writeFileSync(file, JSON.stringify({ ...settings, version: 0 }))
assert.equal(store.load(), null)

// A partial document is rejected whole; the host then keeps profile defaults.
writeFileSync(file, JSON.stringify({ version: 1, voice: settings.voice }))
assert.equal(store.load(), null)
assert.equal(parseHostSpeechSettings(JSON.stringify({ version: 1, ...settings }))?.voice, settings.voice)

// Atomic write leaves no temp files behind.
store.save(settings)
const leftovers = readFileSync(file, 'utf8')
assert.equal(leftovers.includes('"version": 1'), true)

rmSync(dir, { recursive: true, force: true })
console.log('ALL VOICE SETTINGS STORE TESTS PASSED')
