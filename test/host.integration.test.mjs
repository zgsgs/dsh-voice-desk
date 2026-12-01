// Integration test for the host half: drive apply() with a stub ctx,
// capture the llm/stream listener, feed a mock chunk stream, and verify:
// 1. chunks pass through losslessly
// 2. sentences reach the TTS queue and are broadcast as voice frames
// 3. the SSE/cancel/ping routes register
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, Config } from '../lib/index.js'
import { startFakeTts, fakeTtsConfig } from './helpers/fake-tts-server.mjs'

// Every apply() in this file shares one isolated host state directory, so a
// settings POST in one apply is visible to the "restarted" apply below.
const stateDir = mkdtempSync(join(tmpdir(), 'dsh-voice-host-'))
process.env.DSH_VOICE_STATE_DIR = stateDir

// --- stub ctx ---
const listeners = new Map()
const routes = []
const effects = []
let disposed = false

const ctx = {
  on(name, fn) {
    listeners.set(name, fn)
  },
  effect(fn) {
    effects.push(fn)
    const r = fn()
    return r ?? (() => {})
  },
  webServer: {
    register(route) {
      routes.push(route)
      return () => {}
    },
  },
}

// --- drive apply ---
const SENSE_VOICE_REPO = 'csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17'
const config = {
  basePath: '/dsh-voice-api',
  // Invalid profile value: apply must fall back to the default Xiaoxiao.
  voice: 'zh-CN-NopeNeural',
  enabled: true,
  cacheDir: '/tmp/dsh-voice-test-cache',
  asr: {
    model: SENSE_VOICE_REPO,
    modelHost: 'https://huggingface.co',
    language: 'auto',
    useItn: true,
    autoSend: false,
    mode: 'toggle',
    hotkey: 'Control',
  },
}
const fakeTts = await startFakeTts()
config.tts = fakeTtsConfig(fakeTts.baseUrl)
apply(ctx, config)

// routes registered?
const kinds = routes.map((r) => `${r.kind}:${r.path}`)
console.log('routes:', kinds.join(', '))
if (!routes.some((r) => r.path === '/dsh-voice-api/stream')) throw new Error('SSE route missing')
if (!routes.some((r) => r.path === '/dsh-voice-api/cancel')) throw new Error('cancel route missing')
if (!routes.some((r) => r.path === '/dsh-voice-api/config')) throw new Error('config route missing')
if (!routes.some((r) => r.path === '/dsh-voice-api/settings')) throw new Error('settings route missing')
// SenseVoice migration: host-side recognition + cache-through model proxy
if (!routes.some((r) => r.path === '/dsh-voice-api/asr')) throw new Error('asr route missing')
if (!routes.some((r) => r.path === '/dsh-voice-api/hf' && r.kind === 'prefix')) {
  throw new Error('hf model proxy route missing')
}
console.log('  ok  routes registered')

// /asr rejects malformed PCM payloads (length must be a multiple of 4)
{
  const asrRoute = routes.find((r) => r.path === '/dsh-voice-api/asr')
  const handlers = {}
  const req = { on(ev, fn) { handlers[ev] = fn; return req } }
  let status = 0
  let body = ''
  asrRoute.handler(req, {
    set statusCode(v) { status = v },
    get statusCode() { return status },
    setHeader() {},
    end(s) { body = s ?? '' },
  })
  handlers.data(Buffer.from([1, 2, 3])) // 3 bytes -> not f32-aligned
  handlers.end()
  if (status !== 400 || !body.includes('invalid pcm')) {
    throw new Error(`expected 400 invalid pcm, got ${status} ${body}`)
  }
  console.log('  ok  /asr rejects non-f32-aligned payloads')
}

// /config returns the ASR runtime config
{
  const cfgRoute = routes.find((r) => r.path === '/dsh-voice-api/config')
  let body = ''
  const cfgRes = {
    statusCode: 200,
    setHeader() {},
    end(s) {
      body = s
    },
  }
  cfgRoute.handler({}, cfgRes)
  const parsed = JSON.parse(body)
  if (!parsed.asr || parsed.asr.model !== SENSE_VOICE_REPO) {
    throw new Error('config route missing asr payload: ' + body)
  }
  // The client reads the keyboard press-to-talk key from here; without it the
  // hotkey route silently disables itself.
  if (parsed.asr.hotkey !== 'Control') {
    throw new Error('config route missing asr.hotkey: ' + body)
  }
  console.log('  ok  /config returns asr:', parsed.asr.model, '| host:', parsed.asr.modelHost)
  console.log('  ok  /config exposes the press-to-talk hotkey:', parsed.asr.hotkey)
  if (parsed.voice !== 'zh-CN-XiaoxiaoNeural') {
    throw new Error('config did not fall back from an invalid voice: ' + body)
  }
  if (parsed.voiceMode !== 'single' || parsed.tts?.provider !== 'openai-compatible') {
    throw new Error('config route missing single-voice/provider config: ' + body)
  }
  console.log('  ok  /config exposes one voice + provider:', parsed.voiceMode, parsed.tts.provider)
}

// /settings applies rate/volume/auto and an allowlisted voice; English stays read.
{
  const route = routes.find((r) => r.path === '/dsh-voice-api/settings')
  const handlers = {}
  const req = { on(ev, fn) { handlers[ev] = fn; return req } }
  let status = 0
  let body = ''
  const res = {
    set statusCode(v) { status = v },
    get statusCode() { return status },
    setHeader() {},
    end(s) { body = s ?? '' },
  }
  route.handler(req, res)
  handlers.data(JSON.stringify({
    voice: 'zh-CN-XiaoyiNeural',
    voiceEn: 'en-US-JennyNeural',
    rate: 1.2,
    volume: 80,
    autoRead: false,
    english: 'skip',
    ttsVoice: 'alloy',
  }))
  handlers.end()
  if (status !== 200) throw new Error(`settings status ${status}`)
  const parsed = JSON.parse(body)
  if (!parsed.ok || parsed.settings.rate !== 1.2 || parsed.settings.autoRead !== false) {
    throw new Error('settings response wrong: ' + body)
  }
  if (parsed.settings.voice !== 'zh-CN-XiaoyiNeural') {
    throw new Error('settings rejected an allowlisted voice: ' + body)
  }
  if (parsed.settings.english !== 'read') {
    throw new Error('settings accepted English skip: ' + body)
  }
  if (parsed.settings.tts?.voice !== 'alloy') {
    throw new Error('settings did not apply the custom-provider voice: ' + body)
  }
  console.log('  ok  /settings applies rate/volume and an allowlisted voice')
  console.log('  ok  /settings applies the custom-provider voice')

  const persisted = JSON.parse(readFileSync(join(stateDir, 'settings.json'), 'utf8'))
  if (persisted.voice !== 'zh-CN-XiaoyiNeural' || persisted.rate !== 1.2 || persisted.volume !== 80) {
    throw new Error('settings were not persisted host-side: ' + JSON.stringify(persisted))
  }
  if (persisted.autoRead !== false) throw new Error('autoRead was not persisted: ' + JSON.stringify(persisted))
  if (persisted.ttsVoice !== 'alloy') {
    throw new Error('custom-provider voice was not persisted: ' + JSON.stringify(persisted))
  }
  console.log('  ok  /settings persists host-side settings')
  console.log('  ok  /settings persists the custom-provider voice')

  // A removed one-language voice must not be accepted, even if an old client
  // still has it in its dropdown.
  {
    const handlers2 = {}
    const req2 = { on(ev, fn) { handlers2[ev] = fn; return req2 } }
    let status2 = 0
    let body2 = ''
    const res2 = {
      set statusCode(v) { status2 = v },
      get statusCode() { return status2 },
      setHeader() {},
      end(s) { body2 = s ?? '' },
    }
    route.handler(req2, res2)
    handlers2.data(JSON.stringify({ voice: 'en-US-AriaNeural' }))
    handlers2.end()
    const parsed2 = JSON.parse(body2)
    if (status2 !== 200 || parsed2.settings.voice !== 'zh-CN-XiaoyiNeural') {
      throw new Error('removed voice was accepted: ' + body2)
    }
    const afterInvalid = JSON.parse(readFileSync(join(stateDir, 'settings.json'), 'utf8'))
    if (afterInvalid.voice !== 'zh-CN-XiaoyiNeural') {
      throw new Error('removed voice changed persisted settings: ' + JSON.stringify(afterInvalid))
    }
    console.log('  ok  /settings ignores removed one-language voices')
  }

  // A second apply() is the host restart path: it must adopt the persisted
  // values instead of falling back to the profile's Xiaoxiao/1.0/auto.
  const restartRoutes = []
  const restartCtx = {
    on() {},
    effect(fn) {
      const off = fn()
      return off ?? (() => {})
    },
    webServer: {
      register(route) {
        restartRoutes.push(route)
        return () => {}
      },
    },
  }
  const restartConfig = {
    ...JSON.parse(JSON.stringify(config)),
    basePath: '/restart-voice',
    reply: { mode: 'auto' },
  }
  // Prove the saved custom voice beats a fresh profile value, not just that
  // the previous apply() mutated the in-memory config object.
  restartConfig.tts.voice = ''
  apply(restartCtx, restartConfig)
  const restartCfgRoute = restartRoutes.find((r) => r.path === '/restart-voice/config')
  if (!restartCfgRoute) throw new Error('restart config route missing')
  let restartBody = ''
  restartCfgRoute.handler({}, { setHeader() {}, end(s) { restartBody = s } })
  const restarted = JSON.parse(restartBody)
  if (restarted.voice !== 'zh-CN-XiaoyiNeural' || restarted.rate !== 1.2 || restarted.volume !== 80) {
    throw new Error('restart lost persisted speech settings: ' + restartBody)
  }
  if (restarted.reply?.mode !== 'manual') {
    throw new Error('restart lost autoRead=false: ' + restartBody)
  }
  if (restarted.tts?.voice !== 'alloy') {
    throw new Error('restart lost the custom-provider voice: ' + restartBody)
  }
  console.log('  ok  host restart keeps voice/rate/volume/auto-read')
  console.log('  ok  host restart keeps the custom-provider voice')

  // A settings file written before the one-language voices were removed must
  // fall back to Xiaoxiao and be repaired on disk, not keep an unusable voice.
  const legacyDir = mkdtempSync(join(tmpdir(), 'dsh-voice-legacy-'))
  writeFileSync(join(legacyDir, 'settings.json'), JSON.stringify({
    version: 1,
    voice: 'en-US-AriaNeural',
    rate: 1,
    volume: 100,
    autoRead: true,
    // Legacy content-mode field: must be ignored, not reject the whole file.
    mode: 'brief',
    updatedAt: '2026-11-29T00:00:00.000Z',
  }, null, 2))
  process.env.DSH_VOICE_STATE_DIR = legacyDir
  try {
    const legacyRoutes = []
    const legacyCtx = {
      on() {},
      effect(fn) {
        const off = fn()
        return off ?? (() => {})
      },
      webServer: {
        register(route) {
          legacyRoutes.push(route)
          return () => {}
        },
      },
    }
    apply(legacyCtx, { ...JSON.parse(JSON.stringify(config)), basePath: '/legacy-voice', enabled: false })
    const legacyCfgRoute = legacyRoutes.find((r) => r.path === '/legacy-voice/config')
    if (!legacyCfgRoute) throw new Error('legacy config route missing')
    let legacyBody = ''
    legacyCfgRoute.handler({}, { setHeader() {}, end(s) { legacyBody = s } })
    const legacyConfig = JSON.parse(legacyBody)
    if (legacyConfig.voice !== 'zh-CN-XiaoxiaoNeural') {
      throw new Error('removed legacy voice was not replaced: ' + legacyBody)
    }
    const repaired = JSON.parse(readFileSync(join(legacyDir, 'settings.json'), 'utf8'))
    if (repaired.voice !== 'zh-CN-XiaoxiaoNeural') {
      throw new Error('legacy settings file was not repaired: ' + JSON.stringify(repaired))
    }
    console.log('  ok  legacy one-language voice falls back to Xiaoxiao and is repaired on disk')
  } finally {
    process.env.DSH_VOICE_STATE_DIR = stateDir
  }

  // Later tap tests expect auto playback; the settings call above switched
  // the runtime to manual on purpose.
  config.reply = { mode: 'auto' }
}

// A custom basePath must still expose /config on the fixed bootstrap path,
// otherwise the client can never discover where the other routes live.
{
  const customRoutes = []
  const customCtx = {
    on() {},
    effect(fn) {
      fn()
      return () => {}
    },
    webServer: {
      register(route) {
        customRoutes.push(route)
        return () => {}
      },
    },
  }
  apply(customCtx, { ...config, basePath: '/custom-voice', enabled: false })
  const paths = customRoutes.map((r) => r.path)
  if (!paths.includes('/custom-voice/config')) {
    throw new Error('custom config route missing: ' + paths.join(', '))
  }
  if (!paths.includes('/dsh-voice-api/config')) {
    throw new Error('bootstrap config route missing: ' + paths.join(', '))
  }
  const bootstrap = customRoutes.find((r) => r.path === '/dsh-voice-api/config')
  let body = ''
  bootstrap.handler({}, { setHeader() {}, end(s) { body = s } })
  const parsed = JSON.parse(body)
  if (parsed.basePath !== '/custom-voice') {
    throw new Error('bootstrap /config reports the wrong base: ' + body)
  }
  console.log('  ok  custom basePath is discoverable via the bootstrap /config')
}

// Config schema defaults: hotkey must default to Control (the client treats
// an empty string as "keyboard route off").
{
  const defaults = new Config({}).asr
  if (defaults.hotkey !== 'Control') {
    throw new Error('asr.hotkey default wrong: ' + JSON.stringify(defaults))
  }
  console.log('  ok  asr.hotkey defaults to', defaults.hotkey)
}

// capture llm/stream listener
const llmStream = listeners.get('llm/stream')
if (typeof llmStream !== 'function') throw new Error('llm/stream listener missing')
console.log('  ok  llm/stream listener captured')

// collect broadcast frames by attaching a fake SSE client through the queue
// (the queue subscribes internally; we reach the fan-out by opening the SSE
// route handler with a mock response object)
const frames = []
const res = {
  writeHead() {},
  write(s) {
    if (s.startsWith('event: audio')) {
      const dataLine = s.split('\n').find((l) => l.startsWith('data: '))
      if (dataLine) frames.push(JSON.parse(dataLine.slice(6)))
    }
  },
  on() {},
  end() {},
}
const req = { on() {} }
const sseRoute = routes.find((r) => r.path === '/dsh-voice-api/stream')
sseRoute.handler(req, res)
console.log('  ok  SSE handler opened')

// --- mock llm stream ---
async function* mockStream() {
  yield { type: 'text-delta', index: 0, text: '这是第一句' }
  yield { type: 'tool-call-delta', index: 1, id: 'c1', name: 'read_file', argumentsDelta: '{}' }
  yield { type: 'text-delta', index: 0, text: '说完。这是第二句。' }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

const options = { provider: 'test', model: 'test', messages: [], sessionId: 'session-1' }
const wrapped = llmStream(options, mockStream)

// consume the wrapped stream; chunks must pass through unchanged
const seen = []
for await (const chunk of wrapped) seen.push(chunk)
if (seen.length !== 4) throw new Error(`expected 4 chunks, got ${seen.length}`)
if (seen[1].type !== 'tool-call-delta') throw new Error('tool-call chunk corrupted')
console.log('  ok  passthrough lossless (' + seen.length + ' chunks)')

// wait for the TTS pump to synthesize and broadcast (2 complete sentences)
const deadline = Date.now() + 30000
while (frames.length < 2 && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 300))
}
console.log('  broadcast frames:', frames.length)
for (const f of frames) {
  console.log(`    [${f.sessionId} #${f.seq}] ${f.text} | audio=${f.audio.length}b b64`)
}
if (frames.length < 2) throw new Error(`expected 2 voice frames, got ${frames.length}`)
if (frames.some((f) => f.sessionId !== 'session-1')) throw new Error('wrong sessionId on frame')
if (frames[0].text !== '这是第一句说完。') throw new Error('first sentence wrong: ' + frames[0].text)
if (!frames.every((f) => f.audio && f.audio.length > 100)) throw new Error('audio payload missing')
if (!fakeTts.calls.length || fakeTts.calls.some((c) => c.body.voice !== 'alloy')) {
  throw new Error('custom provider received a stale voice: ' + JSON.stringify(fakeTts.calls.map((c) => c.body.voice)))
}
console.log('  ok  custom provider synthesized with the saved voice:', 'alloy')

console.log('\nALL HOST INTEGRATION TESTS PASSED')
process.exit(0)
