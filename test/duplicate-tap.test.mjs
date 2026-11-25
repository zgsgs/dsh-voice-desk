// Duplicate-tap regression test.
//
// dsh can route one llm/stream through the voice tap twice (one registration
// per runtime face); both wrappers then enqueue the same sentences and the
// assistant reads every line twice. The queue-level guard must collapse
// identical sentences inside its window while still speaking genuine repeats
// after the window (or a different sentence immediately).

import { MsEdgeTTS } from 'msedge-tts'

const synthesized = []
MsEdgeTTS.prototype.setMetadata = async () => {}
MsEdgeTTS.prototype.toStream = async (text) => {
  synthesized.push(text)
  return {
    audioStream: (async function* () {
      // Minimal MP3-ish payload; the queue only checks the frame sync word.
      yield Buffer.from([0xff, 0xfb, 0x90, 0x64])
    })(),
  }
}

const { TtsQueue } = await import('../lib/tts-queue.js')

let failures = 0
function assert(cond, label) {
  if (cond) console.log(`  ok  ${label}`)
  else {
    failures++
    console.error(`FAIL  ${label}`)
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const queue = new TtsQueue()
const frames = []
queue.subscribe((f) => frames.push(f))

queue.enqueue('sess-dup', '同一句话。')
await wait(150)
queue.enqueue('sess-dup', '同一句话。')
await wait(250)

assert(synthesized.length === 1, `identical sentence synthesized once (${synthesized.length})`)
assert(frames.length === 1, `one audio frame emitted (${frames.length})`)

queue.enqueue('sess-dup', '换一句。')
await wait(250)
assert(synthesized.length === 2, `a different sentence still speaks (${synthesized.length})`)
assert(frames.length === 2, `second frame emitted (${frames.length})`)

// A genuinely repeated line after the dedupe window is spoken again.
queue.queues.get('sess-dup').recent.set('同一句话。', Date.now() - 8000)
queue.enqueue('sess-dup', '同一句话。')
await wait(250)
assert(synthesized.length === 3, `a repeat after the window speaks again (${synthesized.length})`)

await queue.close()
console.log(failures === 0 ? '\nALL DUPLICATE-TAP TESTS PASSED' : `\n${failures} TEST(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
