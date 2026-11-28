import assert from 'node:assert/strict'
import { createServer } from 'node:http'

const { OpenAiTtsProvider } = await import('../lib/tts-provider.js')
const { TtsQueue } = await import('../lib/tts-queue.js')

let body = null
let auth = null
const server = createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/v1/audio/speech') {
    res.statusCode = 404
    res.end('not found')
    return
  }
  auth = req.headers.authorization ?? null
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    body = JSON.parse(raw)
    res.statusCode = 200
    res.setHeader('content-type', 'audio/mpeg')
    res.end(Buffer.from([0xff, 0xfb, 0x90, 0x00]))
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port

const provider = new OpenAiTtsProvider({
  baseUrl: `http://127.0.0.1:${port}/v1`,
  apiKey: 'test-key',
  model: 'qwen3-tts',
})
const audio = await provider.synthesize({
  text: '中英 mixed.',
  voice: 'Cherry',
  prosody: { rate: 1.1, volume: 100 },
})
assert.equal(audio[0], 0xff)
assert.equal(auth, 'Bearer test-key')
assert.equal(body.model, 'qwen3-tts')
assert.equal(body.input, '中英 mixed.')
assert.equal(body.voice, 'Cherry')
assert.equal(body.response_format, 'mp3')
assert.equal(body.speed, 1.1)
await provider.close()
await new Promise((resolve) => server.close(resolve))

// A dead primary must not silence the reply when a fallback provider works.
let fallbackCalls = 0
const queue = new TtsQueue({
  provider: [
    { id: 'down', synthesize: async () => { throw new Error('429') }, close: async () => undefined },
    {
      id: 'backup',
      synthesize: async () => {
        fallbackCalls++
        return Buffer.from([0xff, 0xfb, 0x90, 0x00])
      },
      close: async () => undefined,
    },
  ],
})
const frames = []
queue.subscribe((frame) => frames.push(frame))
const warn = console.warn
console.warn = () => {}
queue.enqueue('fallback-session', '换一个后端也要能读。')
const deadline = Date.now() + 2000
while (frames.length < 1 && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 20))
}
console.warn = warn
assert.equal(frames.length, 1, 'fallback produces audio')
assert.equal(fallbackCalls, 1, 'fallback called once')
await queue.close()
console.log('tts provider ok')
