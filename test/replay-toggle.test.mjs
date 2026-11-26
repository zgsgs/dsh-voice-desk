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
  if (id === 'react-dom') return { createPortal: (node) => node }
  if (id === 'react/jsx-runtime') return { jsx: (...a) => a, jsxs: (...a) => a, Fragment: 'F' }
  if (id === '@deepseek-ai/dsh-client-ui-primitives') {
    return { IconMicrophoneOutlineRegular: () => null, IconStopFillRegular: () => null, Tooltip: (p) => p.children }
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

const longReply = '已经把朗读按钮的停止逻辑修好了。根因有两个：一是手动播放状态被逐帧匹配覆盖，二是取消请求用了过期的 sessionId。修复后第二次点击会暂停音频、清空本地队列，并按按钮自己的 sessionId 取消宿主队列。构建和 74 个测试都通过，新增了 speak → cancel 的回归用例。重载插件就可以验证，如果你还遇到播放停不下来，把控制台里的返回贴给我。'
const nodes = new Map([
  ['n1', { data: { finalNode: { messageId: 'm-1' }, blocks: [{ kind: 'text', text: '这条回复用于朗读回归测试。' }] } }],
  ['n2', { data: { finalNode: { messageId: 'm-2' }, blocks: [{ kind: 'text', text: longReply }] } }],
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

// No summary compression: /speak must receive the whole reply, and the
// speaker must still stop normally.
replayActions.speak('m-2')
const fullCall = calls.filter((c) => c.url === '/dsh-voice-api/speak').at(-1)
if (!fullCall) throw new Error('long reply did not POST /speak')
const sent = JSON.parse(fullCall.body).text
if (!sent.includes('74') || !sent.includes('重载插件')) throw new Error('full reply lost content: ' + sent)
if (sent.length < longReply.length) throw new Error('full reply was compressed: ' + sent.length)
console.log('  ok  speaker sends the full reply')
replayActions.speak('m-2')
if (replayActions.isSpeaking('m-2')) throw new Error('full playback did not stop')

console.log('\nALL REPLAY TOGGLE TESTS PASSED')
