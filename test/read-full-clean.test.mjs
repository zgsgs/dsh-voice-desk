// Full-reply streaming must still be cleaned: reading raw deltas aloud would
// pronounce Markdown markers, links and code fences literally.
import { apply } from '../lib/index.js'
import { startFakeTts, fakeTtsConfig } from './helpers/fake-tts-server.mjs'

const listeners = new Map()
const routes = []
const ctx = {
  on(name, fn) { listeners.set(name, fn) },
  effect(fn) { const r = fn(); return r ?? (() => {}) },
  webServer: { register(route) { routes.push(route); return () => {} } },
}
const config = {
  basePath: '/dsh-voice-api',
  voice: 'zh-CN-XiaoxiaoNeural',
  voiceEn: 'en-US-AriaNeural',
  enabled: true,
  reply: { mode: 'auto' },
  // Full reply, sentence-by-sentence streaming.
  speech: { clean: true, read: 'full', maxChars: 180, maxSentences: 3, summarizeThreshold: 80 },
  asr: { autoSend: false, mode: 'toggle', hotkey: 'Control' },
}
const fakeTts = await startFakeTts()
config.tts = fakeTtsConfig(fakeTts.baseUrl)
apply(ctx, config)

const frames = []
const res = {
  writeHead() {},
  write(s) {
    if (!s.startsWith('event: audio')) return
    const line = s.split('\n').find((l) => l.startsWith('data: '))
    if (line) frames.push(JSON.parse(line.slice(6)))
  },
  on() {},
  end() {},
}
routes.find((r) => r.path === '/dsh-voice-api/stream').handler({ on() {} }, res)

const llm = listeners.get('llm/stream')
const opts = { provider: 't', model: 't', messages: [], sessionId: 'session-full-1' }
async function* stream() {
  yield { type: 'text-delta', index: 0, text: '**最重要**的一句话，详见 https://example.com/x。\n\n' }
  yield { type: 'text-delta', index: 0, text: '`npm test` 已经通过，共 84 个用例。' }
  yield { type: 'finish', reason: { kind: 'stop' } }
}
for await (const _ of llm(opts, stream)) { /* drain */ }

const deadline = Date.now() + 30000
while (frames.length < 2 && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 300))
}
if (frames.length === 0) throw new Error('full read produced no frame')
const spoken = frames.map((f) => f.text).join(' | ')
if (spoken.includes('*')) throw new Error('markdown emphasis leaked: ' + spoken)
if (spoken.includes('`')) throw new Error('code fence leaked: ' + spoken)
if (spoken.includes('https://')) throw new Error('url leaked: ' + spoken)
if (!spoken.includes('最重要')) throw new Error('content lost: ' + spoken)
console.log('  ok  full streaming is cleaned:', spoken)
console.log('\nALL READ-FULL CLEAN TESTS PASSED')
process.exit(0)
