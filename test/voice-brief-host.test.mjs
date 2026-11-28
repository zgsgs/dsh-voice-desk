// Host brief mode: the whole turn is accumulated and only one short summary
// enters the TTS queue, instead of every streamed sentence.
import { apply } from '../lib/index.js'
import { buildVoiceBrief } from '../lib/speech.js'
import { startFakeTts, fakeTtsConfig } from './helpers/fake-tts-server.mjs'

const listeners = new Map()
const routes = []
const ctx = {
  on(name, fn) { listeners.set(name, fn) },
  effect(fn) { fn(); return () => {} },
  webServer: { register(route) { routes.push(route); return () => {} } },
}

const fakeTts = await startFakeTts()
apply(ctx, {
  basePath: '/dsh-voice-api',
  voice: 'zh-CN-XiaoxiaoNeural',
  enabled: true,
  cacheDir: '/tmp/dsh-voice-test-cache',
  reply: { mode: 'auto' },
  speech: { clean: true, english: 'read', mode: 'brief' },
  // This suite covers the transitional in-plugin engine. External provider
  // behavior lives in test/external-brief.test.mjs.
  brief: { source: 'embedded', dir: '/tmp/dsh-voice-test-briefs', timeoutMs: 0, onMissing: 'read' },
  asr: { autoSend: false, mode: 'toggle', hotkey: 'Control' },
  tts: fakeTtsConfig(fakeTts.baseUrl),
})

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
if (typeof listeners.get('llm/stream') !== 'function') throw new Error('llm/stream missing')

async function* mockStream() {
  yield { type: 'text-delta', index: 0, text: '我统计了一下三个版本的延迟：\n\n| 版本 | 延迟 | 成功率 |\n' }
  yield { type: 'text-delta', index: 0, text: '|---|---|---|\n| 31 | 20ms | 99% |\n| 30 | 180ms | 95% |\n' }
  yield { type: 'text-delta', index: 0, text: '| 29 | 240ms | 90% |\n\n建议先上线31版，30版作为备用。' }
  yield { type: 'finish', reason: { kind: 'stop' } }
}
async function llmStream() {
  const fn = listeners.get('llm/stream')
  for await (const _ of fn({ provider: 't', model: 't', messages: [], sessionId: 'brief-1' }, mockStream)) {
    // drain
  }
}
await llmStream()

const deadline = Date.now() + 45000
while (!frames.map((f) => f.text).join('').includes('建议先上线31版') && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 300))
}
const text = frames.map((f) => f.text).join('')
if (frames.some((f) => f.sessionId !== 'brief-1')) throw new Error('wrong session')
const expected = buildVoiceBrief('我统计了一下三个版本的延迟：\n\n| 版本 | 延迟 | 成功率 |\n|---|---|---|\n| 31 | 20ms | 99% |\n| 30 | 180ms | 95% |\n| 29 | 240ms | 90% |\n\n建议先上线31版，30版作为备用。')
if (text.replace(/\s+/gu, '') !== expected.replace(/\s+/gu, '')) throw new Error('brief frames do not match one brief: ' + JSON.stringify({ text, expected }))
if (!text.includes('最好的是31')) throw new Error('ranking missing: ' + text)
if (!text.includes('前三名是31') || !text.includes('30') || !text.includes('29')) throw new Error('top three wrong: ' + text)
if (text.includes('|---') || text.includes('99%')) throw new Error('table evidence leaked: ' + text)
if (!text.includes('建议先上线31版')) throw new Error('next action missing: ' + text)
console.log('  ok  one brief frame:', text)

// Manual replay passes raw Markdown too, so it can recover a table ranking that
// the cleaned text has already stripped.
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
  handlers.data(JSON.stringify({
    sessionId: 'brief-2',
    text: '我统计了一下三个版本的延迟：建议先上线31版，30版作为备用。',
    raw: '我统计了一下三个版本的延迟：\n\n| 版本 | 延迟 |\n|---|---|\n| 31 | 20ms |\n| 30 | 180ms |\n\n建议先上线31版，30版作为备用。',
  }))
  handlers.end()
})
const replayDeadline = Date.now() + 45000
while (!frames.filter((f) => f.sessionId === 'brief-2').map((f) => f.text).join('').includes('建议先上线31版') && Date.now() < replayDeadline) {
  await new Promise((r) => setTimeout(r, 300))
}
const replayText = frames.filter((f) => f.sessionId === 'brief-2').map((f) => f.text).join('')
if (!replayText.includes('最好的是31') || !replayText.includes('建议先上线31版')) throw new Error('manual replay lost ranking: ' + replayText)
console.log('  ok  manual replay brief:', replayText)

console.log('\nVOICE BRIEF HOST TEST PASSED')
process.exit(0)
