// Regression: the per-message speaker must toggle from "read" to "stop" and
// cancel the host queue by the clicked session, even before audio arrives.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const code = readFileSync('lib/client.js', 'utf8')
const requireShim = createRequire(import.meta.url)
const react = {
  useState: (x) => [x, () => {}],
  useEffect: () => {},
  useRef: (x) => ({ current: x }),
  createElement: (...a) => a,
}

globalThis.Audio = class {
  paused = true
  play() { this.paused = false; return Promise.resolve() }
  pause() { this.paused = true }
  removeAttribute() {}
  load() {}
}
globalThis.EventSource = class {
  addEventListener() {}
  close() {}
}
globalThis.window = {
  setTimeout: setTimeout,
  __ModuleLoader__: { load: (r) => { registered = r } },
}
let registered = null
new Function('require', 'window', code)(requireShim, globalThis.window)
const pluginExports = registered.factory((id) => {
  if (id === 'react') return react
  if (id === 'react/jsx-runtime') return { jsx: (...a) => a, jsxs: (...a) => a, Fragment: 'F' }
  if (id === '@deepseek-ai/dsh-client-ui-primitives') {
    return { IconMicrophoneOutlineRegular: () => null, Tooltip: (p) => p.children }
  }
  throw new Error(`unexpected require: ${id}`)
})

const calls = []
globalThis.fetch = (url, init) => {
  calls.push({ url, body: init?.body ?? '' })
  if (url.endsWith('/config')) {
    return Promise.resolve({ ok: true, json: async () => ({ asr: { mode: 'toggle' }, basePath: '/dsh-voice-api' }) })
  }
  return Promise.resolve({ ok: true, json: async () => ({ ok: true }) })
}

const nodes = new Map([
  ['n1', { data: { finalNode: { messageId: 'm-1' }, blocks: [{ kind: 'text', text: '这条回复用于朗读回归测试。' }] } }],
])
const snapshot = { nodes }

let replayActions = null
pluginExports.apply({
  effect: (fn) => { const d = fn(); return () => { if (typeof d === 'function') d() } },
  sessions: { binding: () => ({ session: { cancel: () => Promise.resolve({ ok: true }) } }) },
  uiConversation: { binding: () => ({ target: () => ({ getSnapshot: () => snapshot }) }) },
  slots: {
    inject: (_name, fn) => { const d = fn(); return () => {} },
    register: (def) => {
      if (def.id === 'voice-replay') replayActions = def.inject('sess-1')
      return () => {}
    },
  },
})

if (!replayActions) throw new Error('voice-replay slot missing')
if (replayActions.isSpeaking('m-1')) throw new Error('idle button should not be speaking')

replayActions.speak('m-1')
const speakCall = calls.find((c) => c.url === '/dsh-voice-api/speak')
if (!speakCall) throw new Error('click did not POST /speak')
if (!speakCall.body.includes('朗读回归')) throw new Error('wrong body: ' + speakCall.body)
if (!replayActions.isSpeaking('m-1')) throw new Error('button did not enter speaking state')
console.log('  ok  click reads the reply and enters speaking state')

replayActions.speak('m-1')
const cancelCalls = calls.filter((c) => c.url === '/dsh-voice-api/cancel' && c.body.includes('sess-1'))
if (cancelCalls.length === 0) throw new Error('second click did not cancel the session')
if (replayActions.isSpeaking('m-1')) throw new Error('button stayed in speaking state after stop')
console.log('  ok  second click cancels host queue and clears the state')

console.log('\nALL REPLAY TOGGLE TESTS PASSED')
