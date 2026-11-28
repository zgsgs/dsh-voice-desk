import assert from 'node:assert/strict'

const { TtsQueue } = await import('../lib/tts-queue.js')

let synthCalls = 0
let closeCalls = 0
const provider = {
  id: 'fake',
  synthesize: async () => {
    synthCalls++
    return Buffer.from([0xff, 0xfb, 0x90, 0x00])
  },
  close: async () => { closeCalls++ },
}
const queue = new TtsQueue({ voice: 'zh-CN-XiaoxiaoNeural', provider })

const frames = []
queue.subscribe((frame) => frames.push(frame))
queue.enqueue('single-session', '已经推到 GitHub 上了，数字 2026。')

const deadline = Date.now() + 3000
while (frames.length < 1 && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 20))
}

assert.equal(frames.length, 1, 'mixed Chinese/English is one frame')
assert.equal(frames[0].text, '已经推到 GitHub 上了，数字 2026。')
assert.equal(synthCalls, 1, 'one synthesis call, no per-language split')

// Changing the unused English voice must not close the live provider.
queue.updateVoices('zh-CN-XiaoxiaoNeural', 'en-US-JennyNeural')
queue.enqueue('single-session', '第二句。')
const deadline2 = Date.now() + 3000
while (frames.length < 2 && Date.now() < deadline2) {
  await new Promise((resolve) => setTimeout(resolve, 20))
}
assert.equal(frames.filter((f) => f.text === '第二句。').length, 1, 'second sentence plays')
assert.equal(closeCalls, 0, 'unchanged main voice keeps the provider')

await queue.close()
console.log('single voice ok')
