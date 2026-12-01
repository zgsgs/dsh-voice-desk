// External plugin speech contract:
// - registration is explicit and appears in /config + /settings
// - a per-source switch silences auto and manual requests
// - the llm/stream tap only auto-reads the main conversation
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { apply, TtsQueue } = await import('../lib/index.js')

process.env.DSH_VOICE_STATE_DIR = mkdtempSync(join(tmpdir(), 'dsh-voice-external-'))

const spoken = []
const originalEnqueue = TtsQueue.prototype.enqueue
TtsQueue.prototype.enqueue = function (sessionId, text) {
  spoken.push({ sessionId, text })
}

const listeners = new Map()
const routes = []
const provided = new Map()
const ctx = {
  on(name, fn) {
    listeners.set(name, fn)
  },
  effect(fn) {
    const result = fn()
    return typeof result === 'function' ? result : () => {}
  },
  provide(name, value) {
    provided.set(name, value)
  },
  webServer: {
    register(route) {
      routes.push(route)
      return () => {}
    },
  },
}

apply(ctx, {
  basePath: '/dsh-voice-api',
  voice: 'zh-CN-XiaoxiaoNeural',
  enabled: true,
  cacheDir: '/tmp/dsh-voice-external-cache',
  asr: {
    model: 'csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17',
    modelHost: 'https://huggingface.co',
    language: 'auto',
    useItn: true,
    autoSend: false,
    mode: 'toggle',
    hotkey: 'Control',
  },
})

const service = provided.get('dsh-voice')
assert.ok(service, 'ctx.provide("dsh-voice") missing')
assert.equal(service.version, 1)
assert.equal(service.sources().length, 0, 'no source should be registered at boot')
console.log('  ok  service is provided without implicit sources')

const handle = service.register({ id: 'dsh-course-desk', name: '课程台', version: '1.0.0' })
assert.equal(handle.id, 'dsh-course-desk')
assert.deepEqual(service.sources(), [
  { id: 'dsh-course-desk', name: '课程台', version: '1.0.0', enabled: true },
])
const configRoute = routes.find((route) => route.path === '/dsh-voice-api/config')
let configBody = ''
configRoute.handler({}, { statusCode: 200, setHeader() {}, end: (body) => { configBody = body } })
assert.equal(JSON.parse(configBody).sources[0].name, '课程台')
console.log('  ok  registration appears in /config')

const settingsRoute = routes.find((route) => route.path === '/dsh-voice-api/settings')
function postJson(route, payload) {
  const handlers = {}
  const req = { on(event, fn) { handlers[event] = fn; return req } }
  let status = 0
  let body = ''
  const res = {
    set statusCode(value) { status = value },
    get statusCode() { return status },
    setHeader() {},
    end(value) { body = value ?? '' },
  }
  route.handler(req, res)
  handlers.data(JSON.stringify(payload))
  handlers.end()
  return { status, body: body ? JSON.parse(body) : null }
}

const auto = handle.autoSpeak({ id: 'lesson-1', text: '**第一句。**第二句。' })
assert.equal(auto.ok, true)
assert.equal(auto.queued, 2)
assert.deepEqual(spoken.map((item) => item.text), ['第一句。', '第二句。'])
assert.equal(spoken[0].sessionId, 'ext:dsh-course-desk:lesson-1')
console.log('  ok  autoSpeak cleans markdown and enqueues per sentence')

const duplicate = handle.autoSpeak({ id: 'lesson-1', text: '**第一句。**第二句。' })
assert.equal(duplicate.ok, true)
assert.equal(duplicate.deduped, true)
assert.equal(spoken.length, 2, 'twin dispatch must not read twice again')
console.log('  ok  duplicate request is damped')

const off = postJson(settingsRoute, { sources: { 'dsh-course-desk': false } })
assert.equal(off.status, 200)
assert.equal(off.body.settings.sources[0].enabled, false)
assert.deepEqual(service.sources().map((source) => source.enabled), [false])
assert.equal(handle.autoSpeak({ id: 'lesson-2', text: '关闭后。' }).reason, 'disabled')
assert.equal(handle.speak({ id: 'lesson-3', text: '手动也关闭。' }).reason, 'disabled')
console.log('  ok  per-source switch blocks auto and manual requests')

postJson(settingsRoute, { sources: { 'dsh-course-desk': true } })
assert.equal(handle.autoSpeak({ id: 'lesson-4', text: '重新开启。' }).ok, true)
postJson(settingsRoute, { autoRead: false })
assert.equal(handle.autoSpeak({ id: 'lesson-5', text: '自动关闭。' }).reason, 'auto-off')
assert.equal(handle.speak({ id: 'lesson-6', text: '手动仍然可读。' }).ok, true)
console.log('  ok  global auto-read off affects autoSpeak only')

// Only session-* streams reach the auto tap. Plugin-owned calls pass through
// untouched even when they hit the same llm/stream waterfall.
spoken.length = 0
postJson(settingsRoute, { autoRead: true })
const llm = listeners.get('llm/stream')
assert.ok(llm, 'llm/stream listener missing')
const streamOf = (text) => async function* () {
  yield { type: 'text-delta', text }
  yield { type: 'finish', reason: { kind: 'stop' } }
}
const drain = async (iterable) => {
  for await (const _ of iterable) void _
}
await drain(llm({ sessionId: 'dsh-course-desk-abc' }, () => streamOf('插件自己的输出。')()))
assert.deepEqual(spoken, [], 'plugin session must not auto-read')
await drain(llm({ sessionId: 'session-main' }, () => streamOf('主对话输出。')()))
assert.deepEqual(spoken.map((item) => item.text), ['主对话输出。'])
console.log('  ok  llm/stream auto-reads only the main conversation')

// HTTP fallback for a non-host process: unregistered sources are rejected;
// registering first then speaking works.
const speakRoute = routes.find((route) => route.path === '/dsh-voice-api/speak')
const unregistered = postJson(speakRoute, { source: 'dsh-media-desk', text: '未注册。' })
assert.equal(unregistered.status, 409)
const registerRoute = routes.find((route) => route.path === '/dsh-voice-api/register')
const registered = postJson(registerRoute, { id: 'dsh-media-desk', name: '媒体台' })
assert.equal(registered.status, 200)
const externalSpeak = postJson(speakRoute, { source: 'dsh-media-desk', id: 'm1', text: '媒体台输出。' })
assert.equal(externalSpeak.body.ok, true)
console.log('  ok  HTTP register + speak fallback works')

service.cancelAll()
TtsQueue.prototype.enqueue = originalEnqueue
console.log('\nALL EXTERNAL SOURCE TESTS PASSED')
