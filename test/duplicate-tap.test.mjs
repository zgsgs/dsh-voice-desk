// Wrapper-route regression test.
//
// @liustack/modlens (and any similar vision route) registers a synthetic
// adapter whose stream() re-enters the whole llm/stream waterfall with
// `{ ...options, provider: upstream, via: wrapperId }`. Both hops carry the
// identical reply, so a tap that speaks every llm/stream synthesizes each
// sentence twice. The voice tap must speak the outer hop only, pass the
// forwarded hop through untouched, and still speak a line that genuinely
// repeats (no text-window dedupe swallowing it).

const { apply, TtsQueue } = await import('../lib/index.js')

// Record what the tap hands to the TTS queue; synthesis itself is covered by
// the queue and integration tests.
const spoken = []
TtsQueue.prototype.enqueue = function (sessionId, text) {
  spoken.push(text)
}

let failures = 0
function assert(cond, label) {
  if (cond) console.log(`  ok  ${label}`)
  else {
    failures++
    console.error(`FAIL  ${label}`)
  }
}

const listeners = new Map()
const ctx = {
  on(name, fn) {
    listeners.set(name, fn)
  },
  effect(fn) {
    const r = fn()
    return typeof r === 'function' ? r : () => {}
  },
  webServer: {
    register() {
      return () => {}
    },
  },
}

apply(ctx, {
  basePath: '/dsh-voice-api',
  voice: 'zh-CN-XiaoxiaoNeural',
  enabled: true,
  cacheDir: '/tmp/dsh-voice-test-cache',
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

const tap = listeners.get('llm/stream')
if (!tap) throw new Error('llm/stream listener not registered')

const streamOf = (text) =>
  async function* () {
    yield { type: 'text-delta', text }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
const drain = async (it) => {
  for await (const _ of it) void _
}

// 1. The outer hop speaks once, sentence by sentence.
await drain(tap({ sessionId: 'session-wrap' }, () => streamOf('第一句。第二句。')()))
assert(
  JSON.stringify(spoken) === JSON.stringify(['第一句。', '第二句。']),
  `outer hop speaks exactly once (${JSON.stringify(spoken)})`,
)

// 2. The forwarded hop (modlens re-dispatch) passes through and stays silent.
spoken.length = 0
const forwarded = { sessionId: 'session-wrap', via: 'modlens', provider: 'upstream' }
await drain(tap(forwarded, () => streamOf('不该被朗读。'))())
assert(spoken.length === 0, `forwarded hop is not spoken (${JSON.stringify(spoken)})`)

// 3. A line that genuinely repeats still speaks both times.
spoken.length = 0
await drain(tap({ sessionId: 'session-wrap' }, () => streamOf('再说一次。')()))
await drain(tap({ sessionId: 'session-wrap' }, () => streamOf('再说一次。')()))
assert(
  spoken.filter((t) => t === '再说一次。').length === 2,
  `a genuine repeat speaks twice (${JSON.stringify(spoken)})`,
)

// 4. Auxiliary model calls (purpose set) stay silent.
spoken.length = 0
await drain(tap({ sessionId: 'session-wrap', purpose: 'session-title' }, () => streamOf('标题。'))())
assert(spoken.length === 0, `purpose calls are not spoken (${JSON.stringify(spoken)})`)

// 5. DSH twin dispatch: two options objects carrying the same last message id
//    are one turn; only the first may speak, but both streams still pass.
spoken.length = 0
let secondConsumed = 0
const twin = () => ({ sessionId: 'session-twin', messages: [{ id: 'u-1', role: 'user' }, { id: 'a-1', role: 'assistant' }] })
await drain(tap(twin(), () => streamOf('同一轮。')()))
await drain(tap(twin(), () => (async function* () {
  for await (const chunk of streamOf('同一轮。')()) { secondConsumed++; yield chunk }
})()))
assert(spoken.filter((t) => t === '同一轮。').length === 1, `twin dispatch speaks once (${JSON.stringify(spoken)})`)
assert(secondConsumed === 2, `twin stream still reaches the agent (${secondConsumed} chunks)`)

// 6. A new user message id is a new turn even when the text repeats.
spoken.length = 0
await drain(tap({ sessionId: 'session-twin', messages: [{ id: 'u-1', role: 'user' }, { id: 'a-1', role: 'assistant' }, { id: 'u-2', role: 'user' }] }, () => streamOf('同一轮。')()))
assert(spoken.includes('同一轮。'), `a fresh last message id speaks again (${JSON.stringify(spoken)})`)

console.log(failures === 0 ? '\nALL DUPLICATE-TAP TESTS PASSED' : `\n${failures} TEST(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
