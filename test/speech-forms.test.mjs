// Every output form that can reach a DSH assistant message: prose, code,
// links, images, tables, charts, diagrams, HTML, footnotes and tags.
// The assertion is two-sided: replay must equal the authored expectation, and
// streaming at 1/2/4/8/16-char deltas must equal replay.
import fs from 'node:fs'
import { tapStream } from '../lib/index.js'
import { cleanForSpeech } from '../lib/speech-engine.js'

const fixtures = JSON.parse(fs.readFileSync(new URL('./speech-forms.fixtures.json', import.meta.url), 'utf8'))
const normalise = (value) => value.replace(/\s/g, '')

async function streamAt(markdown, size) {
  const spoken = []
  const queue = { enqueue(_stream, text) { spoken.push(text) } }
  async function* deltas() {
    for (let i = 0; i < markdown.length; i += size) {
      yield { type: 'text-delta', index: 0, text: markdown.slice(i, i + size) }
    }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: markdown } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  for await (const _event of tapStream('forms', deltas(), queue, { clean: true, english: 'read' })) {
    // drain
  }
  return spoken.join('')
}

for (const fixture of fixtures) {
  const replay = cleanForSpeech(fixture.markdown)
  const expected = fixture.expected
  if (normalise(replay) !== normalise(expected)) {
    throw new Error(`${fixture.id}: replay ${JSON.stringify(replay)} != ${JSON.stringify(expected)}`)
  }
  for (const size of [1, 2, 4, 8, 16]) {
    const first = await streamAt(fixture.markdown, size)
    if (normalise(first) !== normalise(replay)) {
      throw new Error(`${fixture.id}: stream ${size} ${JSON.stringify(first)} != replay ${JSON.stringify(replay)}`)
    }
  }
}
console.log(`  ok  ${fixtures.length} output forms x 5 chunk sizes agree`)
