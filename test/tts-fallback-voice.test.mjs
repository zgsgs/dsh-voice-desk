// Custom provider voice must not leak into the Edge fallback. Edge only
// understands Edge voice IDs; a paid/local voice like "alloy" makes the
// fallback fail exactly when the primary is already down.
import assert from 'node:assert/strict'
import { TtsQueue } from '../lib/tts-queue.js'

const calls = []
const custom = {
  id: 'openai-compatible',
  async synthesize(req) {
    calls.push({ id: this.id, voice: req.voice })
    throw new Error('primary down')
  },
  async close() {},
}
const edge = {
  id: 'edge',
  async synthesize(req) {
    calls.push({ id: this.id, voice: req.voice })
    return Buffer.from([0xff, 0xfb, 0x90])
  },
  async close() {},
}

const frames = []
const queue = new TtsQueue({
  voice: 'zh-CN-XiaoyiNeural',
  providerVoice: 'alloy',
  singleVoice: true,
  provider: [custom, edge],
})
queue.subscribe((frame) => frames.push(frame))
queue.enqueue('fallback', '第一句。')

const deadline = Date.now() + 10_000
while (frames.length === 0 && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 100))
}
assert.equal(frames.length, 1, 'fallback frame missing')
assert.deepEqual(calls, [
  { id: 'openai-compatible', voice: 'alloy' },
  { id: 'edge', voice: 'zh-CN-XiaoyiNeural' },
])

// Runtime edit must reach the custom provider on the next sentence.
queue.updateProviderVoice('echo')
queue.enqueue('fallback', '第二句。')
const secondDeadline = Date.now() + 10_000
while (frames.length < 2 && Date.now() < secondDeadline) {
  await new Promise((resolve) => setTimeout(resolve, 100))
}
assert.equal(frames.length, 2, 'second fallback frame missing')
assert.equal(calls.at(-2).voice, 'echo')
assert.equal(calls.at(-1).voice, 'zh-CN-XiaoyiNeural')

await queue.close()
console.log('ALL TTS FALLBACK VOICE TESTS PASSED')
