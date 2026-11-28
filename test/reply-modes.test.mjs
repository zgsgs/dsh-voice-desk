// Reply modes: manual mode stays silent on auto playback, and /speak replays a
// chosen message through the same queue.
import { apply, Config } from '../lib/index.js'
import { startFakeTts, fakeTtsConfig } from './helpers/fake-tts-server.mjs'

const listeners = new Map()
const routes = []
const ctx = {
  on(name, fn) {
    listeners.set(name, fn)
  },
  effect(fn) {
    fn()
    return () => {}
  },
  webServer: {
    register(route) {
      routes.push(route)
      return () => {}
    },
  },
}

const config = {
  basePath: '/dsh-voice-api',
  voice: 'zh-CN-XiaoxiaoNeural',
  voiceEn: 'en-US-AriaNeural',
  enabled: true,
  cacheDir: '/tmp/dsh-voice-test-cache',
  reply: { mode: 'manual' },
  asr: { autoSend: false, mode: 'toggle', hotkey: 'Control' },
}
const fakeTts = await startFakeTts()
config.tts = fakeTtsConfig(fakeTts.baseUrl)
apply(ctx, config)

const frames = []
const sse = routes.find((r) => r.path === '/dsh-voice-api/stream')
sse.handler({ on() {} }, {
  writeHead() {},
  write(s) {
    if (!s.startsWith('event: audio')) return
    const line = s.split('\n').find((l) => l.startsWith('data: '))
    if (line) frames.push(JSON.parse(line.slice(6)))
  },
  on() {},
  end() {},
})

async function* stream() {
  yield { type: 'text-delta', index: 0, text: '这条回复不应该自动朗读。' }
  yield { type: 'finish', reason: { kind: 'stop' } }
}
const llm = listeners.get('llm/stream')
for await (const _ of llm({ provider: 't', model: 't', messages: [], sessionId: 'manual-1' }, stream)) {
  // drain
}

await new Promise((r) => setTimeout(r, 2500))
if (frames.length !== 0) throw new Error(`manual mode spoke ${frames.length} frame(s)`)
console.log('  ok  manual mode leaves auto playback silent')

const speakRoute = routes.find((r) => r.path === '/dsh-voice-api/speak')
if (!speakRoute) throw new Error('/speak route missing')
await new Promise((resolve, reject) => {
  const handlers = {}
  const req = { on(ev, fn) { handlers[ev] = fn; return req } }
  speakRoute.handler(req, {
    statusCode: 200,
    setHeader() {},
    end(body) {
      if (!String(body).includes('"ok":true')) return reject(new Error('unexpected /speak reply: ' + body))
      resolve()
    },
  })
  handlers.data(JSON.stringify({ sessionId: 'replay-1', text: '**这条**回复要点一下才读。' }))
  handlers.end()
})
console.log('  ok  /speak accepted the replay request')

const deadline = Date.now() + 30000
while (frames.length === 0 && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 300))
}
if (frames.length === 0) throw new Error('replay produced no frame')
if (frames.some((f) => f.sessionId !== 'replay-1')) throw new Error('replay frame has wrong session')
if (frames[0].text.includes('**')) throw new Error('replay was not cleaned: ' + frames[0].text)
console.log('  ok  /speak synthesized:', frames.map((f) => f.text).join(' | '))

// Config defaults: auto when the option is absent; speech always reports the
// full-reply mode, and the old /read-mode switch is gone.
const configRoute = routes.find((r) => r.path === '/dsh-voice-api/config')
if (!configRoute) throw new Error('/config route missing')
const readConfig = () => new Promise((resolve, reject) => {
  const routeRes = { statusCode: 0, setHeader() {}, end(body) { try { resolve(JSON.parse(String(body))) } catch (e) { reject(e) } } }
  configRoute.handler({}, routeRes)
})
const before = await readConfig()
if ('read' in (before.speech ?? {})) throw new Error('deprecated speech.read still exposed: ' + JSON.stringify(before.speech))
if (before.speech?.mode !== 'read') throw new Error('legacy profile should fall back to read: ' + JSON.stringify(before.speech))
if (routes.some((r) => r.path === '/dsh-voice-api/read-mode')) throw new Error('/read-mode must be removed')
console.log('  ok  /config exposes speech.mode, no deprecated speech.read, no read-mode route')

const defaults = new Config({})
if (defaults.reply.mode !== 'auto') throw new Error('reply.mode default wrong')
if ('read' in defaults.speech) throw new Error('speech.read should be removed')
if (defaults.speech.mode !== 'brief') throw new Error('DefaultConfig should prefer voice brief')
if (defaults.asr.callMode !== false) throw new Error('asr.callMode default wrong')
console.log('  ok  defaults: reply.mode=auto, speech.mode=brief, asr.callMode=false')

console.log('\nALL REPLY-MODE TESTS PASSED')
process.exit(0)
