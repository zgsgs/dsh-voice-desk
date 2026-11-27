// Auto playback must speak visual captions in block order, and never speak
// the image/chart/table itself. This is the first-play counterpart of replay.
import { tapStream } from '../lib/index.js'
import { cleanForSpeech } from '../lib/speech.js'

const spoken = []
const queue = { enqueue(_sessionId, text) { spoken.push(text) } }

async function* stream() {
  const text = '先看结论。\n![2026 年销量趋势](chart.png "销量趋势：下半年回升")\n表格说明：这张表对比 2021 和 2023 年销量。\n| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |\n| 2023 | 300 |\n'
  // Split at odd boundaries, like token deltas.
  for (let i = 0; i < text.length; i += 4) {
    yield { type: 'text-delta', index: 0, text: text.slice(i, i + 4) }
  }
  yield { type: 'block-end', index: 0, block: { type: 'text', text } }
  yield { type: 'block-end', index: 1, block: { type: 'image', alt: 'chart' } }
  yield { type: 'block-end', index: 2, block: { type: 'chart', caption: '图表说明：下半年回升。' } }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

for await (const _ of tapStream('visual-1', stream(), queue, { clean: true, english: 'read' })) {
  // drain
}

const said = spoken.join(' | ')
if (!said.includes('销量趋势：下半年回升')) throw new Error('auto missed image caption: ' + said)
if (said.includes('chart.png') || said.includes('| 2021 |') || said.includes('| 年份 |')) throw new Error('auto read visual content: ' + said)
if (!said.includes('图表说明：下半年回升')) throw new Error('auto missed chart block caption: ' + said)
if (!said.includes('表格说明：这张表对比')) throw new Error('auto missed table caption: ' + said)

// Replay uses the same message blocks. Normalising whitespace must yield the
// same speakable text as first playback.
const replay = cleanForSpeech('先看结论。\n![2026 年销量趋势](chart.png "销量趋势：下半年回升")\n表格说明：这张表对比 2021 和 2023 年销量。\n| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |\n| 2023 | 300 |\n图表说明：下半年回升。\n')
const normalise = (value) => value.replace(/\s/g, '')
if (normalise(spoken.join('')) !== normalise(replay)) {
  throw new Error('first playback and replay differ:\nfirst=' + said + '\nreplay=' + replay)
}
console.log('  ok  auto visual captions:', said)
console.log('  ok  first playback matches replay')
console.log('\nALL STREAM VISUAL TESTS PASSED')
