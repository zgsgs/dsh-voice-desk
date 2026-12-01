// The speech contract is structural: a visual block speaks only its
// explanation, never the image/table/chart payload or a Chinese label.
// First playback (streaming) and replay (message-text) must agree.
import fs from 'node:fs'
import { tapStream } from '../lib/index.js'
import { buildSpeechPlan, cleanForSpeech, planFromMarkdown } from '../lib/speech-engine.js'

const fixtures = JSON.parse(fs.readFileSync(new URL('./speech-plan.fixtures.json', import.meta.url), 'utf8'))
const normalise = (value) => value.replace(/\s/g, '')

const exact = `## 语音测试

![图片](https://picsum.photos/seed/dshv/640/360)
图片说明：这是一张测试用的风景图，用来验证图片后置说明。

![趋势图](https://picsum.photos/seed/trend/640/360 "趋势图：下半年回升")
图片说明：这句不该被读。

| 版本 | 延迟 |
| --- | --- |
| 31 | 121 |
| 30 | 180 |
表格说明：31 版延迟最低。

\`\`\`mermaid
flowchart LR
A[开始] --> B[解析]
\`\`\`
流程图说明：先解析，再校验。

参考链接：[示例链接](https://example.com/test)`

const forbidden = [
  '图片说明', '表格说明', '图表说明', '流程图说明',
  'https://', 'picsum', 'mermaid', 'flowchart',
  '| 版本 |', '| 31 |', '| --- |',
]
const required = [
  '这是一张测试用的风景图',
  '趋势图：下半年回升',
  '31 版延迟最低',
  '先解析，再校验',
]

// Replay path.
const replay = cleanForSpeech(exact)
for (const text of forbidden) {
  if (replay.includes(text)) throw new Error('replay leaked: ' + text + '\n' + replay)
}
for (const text of required) {
  if (!replay.includes(text)) throw new Error('replay missed: ' + text + '\n' + replay)
}
console.log('  ok  replay speaks explanations only')

// Plan path: every visual segment carries a speechText, and none contains a
// table row, URL or caption label.
const plan = buildSpeechPlan([{ type: 'text', text: exact }])
const visuals = plan.filter((segment) => segment.kind === 'visual')
if (!visuals.some((segment) => segment.visualKind === 'image')) throw new Error('no image segment')
if (!visuals.some((segment) => segment.visualKind === 'table')) throw new Error('no table segment')
if (!visuals.some((segment) => segment.visualKind === 'diagram')) throw new Error('no diagram segment')
for (const segment of visuals) {
  if (!segment.speechText) throw new Error('visual without speechText: ' + segment.id)
  for (const text of forbidden) {
    if (segment.speechText.includes(text)) throw new Error('visual leaked: ' + text + ' in ' + segment.speechText)
  }
}
console.log('  ok  plan attaches explanations to every visual')

// First playback path: one-character deltas are the worst case for a
// line-oriented state machine, because “图片说明：” arrives as 5 separate tokens.
// Multi-character deltas are the other failure mode: the shaper used to strip
// the backticks from ```mermaid before the segmenter could drop the fence.
const chunkSizes = [1, 2, 3, 4, 8, 16]
for (const size of chunkSizes) {
  const spoken = []
  const queue = { enqueue(_sessionId, text) { spoken.push(text) } }
  async function* chunks(text) {
    for (let index = 0; index < text.length; index += size) {
      yield { type: 'text-delta', index: 0, text: text.slice(index, index + size) }
    }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  for await (const _ of tapStream('speech-plan-' + size, chunks(exact), queue, { clean: true, english: 'read' })) {
    // drain
  }
  const first = spoken.join('')
  for (const text of forbidden) {
    if (first.includes(text)) throw new Error('first playback leaked at ' + size + ': ' + text + '\n' + first)
  }
  for (const text of required) {
    if (!first.includes(text)) throw new Error('first playback missed at ' + size + ': ' + text + '\n' + first)
  }
  if (normalise(first) !== normalise(replay)) {
    throw new Error('first playback and replay differ at ' + size + ':\nfirst=' + first + '\nreplay=' + replay)
  }
}
console.log('  ok  stream speaks explanations only at chunk sizes ' + chunkSizes.join(','))

// DSH-shape fixtures: 20 synthetic samples covering plain text, tables,
// images, chart fences and mixed Markdown. They pin the contract without
// carrying any private conversation content.
for (const fixture of fixtures) {
  const text = cleanForSpeech(fixture.blocks.map((block) => block.text).join('\n'))
  for (const forbiddenText of fixture.mustNotInclude) {
    if (text.includes(forbiddenText)) throw new Error(fixture.name + ' leaked: ' + forbiddenText)
  }
  for (const requiredText of fixture.mustInclude) {
    if (!text.includes(requiredText)) throw new Error(fixture.name + ' missed: ' + requiredText)
  }
  if (!text.trim()) throw new Error(fixture.name + ' produced empty speech')
}
console.log('  ok  ' + fixtures.length + ' synthetic DSH fixtures')

// Native visual blocks (if a host ever emits them) take the same precedence:
// explicit summary > caption > title/alt, and never the raw payload.
const native = buildSpeechPlan([
  { type: 'image', alt: '图表', title: '趋势图：下半年回升', caption: '图片说明：这句不该被读。' },
  { type: 'table', caption: '这张表对比 2021 和 2023 年销量。' },
])
if (native[0].speechText !== '趋势图：下半年回升') throw new Error('image precedence: ' + JSON.stringify(native[0]))
if (native[1].speechText !== '这张表对比 2021 和 2023 年销量。') throw new Error('table caption: ' + JSON.stringify(native[1]))
console.log('  ok  native visual precedence')

// A markdown figure is a visible caption, not an image title; it should be
// spoken as the explanation.
const figure = planFromMarkdown('<figure><img src="x.png" alt="图"><figcaption>流程图说明：先解析，再校验。</figcaption></figure>')
if (figure[0]?.kind !== 'visual' || figure[0].speechText !== '先解析，再校验。') {
  throw new Error('figure caption: ' + JSON.stringify(figure))
}
console.log('  ok  figure caption')

console.log('ALL SPEECH PLAN TESTS PASSED')
