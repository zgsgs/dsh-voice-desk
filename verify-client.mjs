// Verify the client bundle loads and exports the cordis plugin shape.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const code = readFileSync('lib/client.js', 'utf8')
const requireShim = createRequire(import.meta.url)

const react = {
  useState: (x) => [x, () => {}],
  useEffect: () => {},
  createElement: (...a) => a,
}

// browser-only APIs the bundle closes over at apply() time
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

// 1. executing the bundle must only REGISTER the factory (lazy model)
new Function('require', 'window', code)(requireShim, globalThis.window)
if (!registered || registered.id !== '@zgsgs/dsh-voice-desk') {
  throw new Error(`bundle did not register expected entry: ${JSON.stringify(registered?.id)}`)
}
console.log('1. registration ok:', registered.id)

// 2. materialize the factory with a react shim, inspect exports
const pluginExports = registered.factory((id) => {
  if (id === 'react') return react
  if (id === 'react-dom') return { createPortal: (node) => node }
  if (id === 'react/jsx-runtime') return { jsx: (...a) => a, jsxs: (...a) => a, Fragment: 'F' }
  if (id === '@deepseek-ai/dsh-client-ui-primitives') return { IconMicrophoneOutlineRegular: () => null, IconStopFillRegular: () => null, Tooltip: (props) => props.children }
  throw new Error(`unexpected require: ${id}`)
})
console.log('2. exports:', Object.keys(pluginExports))
if (typeof pluginExports.apply !== 'function') throw new Error('apply missing')
if (!Array.isArray(pluginExports.inject)) throw new Error('inject missing')
console.log('3. inject:', pluginExports.inject)

// 3. drive apply() with a minimal ctx/slots spy capturing both slot registrations
const registrations = []
pluginExports.apply({
  effect: (fn) => { const d = fn(); return () => { if (typeof d === 'function') d() } },
  slots: {
    inject: (_name, fn) => {
      const disposer = fn()
      if (typeof disposer !== 'function') throw new Error('slot inject factory must return a disposer')
      return disposer
    },
    register: (def, Comp) => {
      registrations.push({ def, hasComponent: typeof Comp === 'function' })
      return () => {}
    },
  },
})
console.log('4. registrations:', registrations.map((r) => `${r.def.name}${r.def.id ? `:${r.def.id}` : ''}`).join(', '))
const mic = registrations.find((r) => r.def.name === 'conversation.input.activity')
const replay = registrations.find((r) => r.def.id === 'voice-replay')
if (!mic || !mic.hasComponent) throw new Error('conversation.input.activity mic entry missing')
if (!replay || !replay.hasComponent) throw new Error('assistant-actions replay entry missing')
if (registrations.some((r) => r.def.id === 'voice')) throw new Error('overlay panel must be gone')
if (registrations.some((r) => r.def.id === 'voice-summary')) throw new Error('summary card must be gone')
if (registrations.length !== 3) throw new Error('expected exactly replay + settings + mic, got ' + registrations.length)
console.log('5. mic + replay entries ok, summary card gone, no overlay panel')

console.log('ALL CHECKS PASSED')
