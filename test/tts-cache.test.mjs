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
queue.enqueue('session', 'hello world')
queue.enqueue('session', 'hello world')

const deadline = Date.now() + 3000
while (frames.length < 2 && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 20))
}

assert.equal(frames.length, 2, 'both queued sentences should emit a frame')
assert.equal(synthCalls, 1, 'the duplicate sentence must reuse the cached audio')
assert.equal(frames[0].audio, frames[1].audio, 'cached frames keep the same audio')
assert.notEqual(frames[0].seq, frames[1].seq, 'each frame still gets a fresh sequence')
await queue.close()
console.log('tts cache ok')
