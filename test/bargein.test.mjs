// Barge-in behavior test: drive the client bundle's apply() with stub
// ctx.sessions and verify the mic slot inject face wires the right primitives.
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
}
globalThis.EventSource = class {}

let registered = null
globalThis.window = {
  __ModuleLoader__: {
    load: (r) => {
      registered = r
    },
  },
}
new Function('require', 'window', code)(requireShim, globalThis.window)
const pluginExports = registered.factory((id) => {
  if (id === 'react') return react
  if (id === 'react-dom') return { createPortal: (node) => node }
  if (id === 'react/jsx-runtime') return { jsx: (...a) => a, jsxs: (...a) => a, Fragment: 'F' }
  if (id === '@deepseek-ai/dsh-client-ui-primitives') return { IconMicrophoneOutlineRegular: () => null, IconStopFillRegular: () => null, Tooltip: (props) => props.children }
  throw new Error(`unexpected require: ${id}`)
})

// --- stub ctx with sessions + fetch capture ---
const canceled = []
const fetchCalls = []
globalThis.fetch = (url, init) => {
  fetchCalls.push({ url, body: init?.body })
  return Promise.resolve({ ok: true })
}

const micActions = {}
let micComponent = null
pluginExports.apply({
  effect: (fn) => { const d = fn(); return () => { if (typeof d === 'function') d() } },
  sessions: {
    binding: (sessionId) => ({
      session: {
        cancel: () => {
          canceled.push(sessionId)
          return Promise.resolve({ ok: true })
        },
      },
    }),
  },
  slots: {
    inject: (_name, fn) => {
      const disposer = fn()
      if (typeof disposer !== 'function') throw new Error('slot inject factory must return a disposer')
      return disposer
    },
    register: (def, Comp) => {
      if (def.name === 'conversation.input.activity') {
        micComponent = Comp
        const actions = def.inject('sess-barge')
        Object.assign(micActions, actions)
      }
      return () => {}
    },
  },
})

if (!micComponent) throw new Error('mic slot missing')
if (typeof micActions.skipPlayback !== 'function') throw new Error('skipPlayback missing')
if (typeof micActions.cancelTurn !== 'function') throw new Error('cancelTurn missing')
console.log('  ok  mic inject face carries skipPlayback + cancelTurn')

// 1. skipPlayback: stops every source, then posts this session as well.
micActions.skipPlayback()
const cancelCalls = fetchCalls.filter((c) => c.url === '/dsh-voice-api/cancel')
if (cancelCalls.length === 0) throw new Error('skipPlayback did not call the host cancel route')
if (!cancelCalls.some((c) => c.body.includes('"all":true'))) {
  throw new Error('skipPlayback did not cancel all sources: ' + JSON.stringify(cancelCalls))
}
if (!cancelCalls.some((c) => c.body.includes('sess-barge'))) {
  throw new Error('skipPlayback did not name the session: ' + JSON.stringify(cancelCalls))
}
console.log('  ok  skipPlayback drops every source via /cancel (all + session)')

// 2. cancelTurn: routes through the session cancel (stop-button path)
micActions.cancelTurn()
if (canceled.length !== 1 || canceled[0] !== 'sess-barge') {
  throw new Error('cancelTurn did not cancel the session: ' + JSON.stringify(canceled))
}
console.log('  ok  cancelTurn routes through session.cancel()')

console.log('\nALL BARGE-IN TESTS PASSED')
