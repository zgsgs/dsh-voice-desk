import assert from 'node:assert/strict'

const { TtsQueue } = await import('../lib/tts-queue.js')

const queue = new TtsQueue()
let synthCalls = 0
const tts = {
  setMetadata: async () => undefined,
  toStream: async () => {
    synthCalls++
    return {
      audioStream: (async function* () {
        yield Buffer.from([0xff, 0xfb, 0x90, 0x00])
      })(),
    }
  },
  close: async () => undefined,
}
queue.engineFor = () => ({ tts, ready: null })

const frames = []
queue.subscribe((frame) => frames.push(frame))

// DSH may dispatch the same turn's request twice (checkpoint retry / mirror
// stream). The whole-reply key makes the second copy a no-op.
queue.enqueue('duplicate-session', '同一段语音。', 'brief:same-hash')
queue.enqueue('duplicate-session', '同一段语音。', 'brief:same-hash')
// A genuinely new turn with the same text after the window is not suppressed
// by the same key alone; a different hash always plays.
queue.enqueue('duplicate-session', '另一段语音。', 'brief:other-hash')

const deadline = Date.now() + 3000
while (frames.length < 2 && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 20))
}

assert.equal(frames.length, 2, 'identical duplicate is skipped, the new reply plays')
assert.equal(frames[0].text, '同一段语音。')
assert.equal(frames[1].text, '另一段语音。')
assert.equal(frames[0].seq, 0)
assert.equal(frames[1].seq, 1)
await queue.close()
console.log('duplicate stream dedupe ok')
