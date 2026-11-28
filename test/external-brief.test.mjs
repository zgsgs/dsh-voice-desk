// dsh-voice as consumer: an external VoiceBrief is spoken verbatim, never
// re-summarized; missing/skip/read fallbacks stay explicit.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import { join } from 'node:path'
import { makeBrief, sourceHash, writeBrief } from '@zgsgs/dsh-voice-contract'
import { resolveBriefSpeech } from '../lib/index.js'

const cases = []
const test = (name, fn) => cases.push({ name, fn })

const speech = { clean: true, english: 'read', mode: 'brief' }

async function withRoot(fn) {
  const root = await mkdtemp(join(os.tmpdir(), 'dshv-external-'))
  try {
    return await fn(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('external say is spoken exactly, not re-summarized', async () => {
  await withRoot(async (root) => {
    const raw = '很长的完整回复，包含表格和证据。'
    await writeBrief(makeBrief({ sessionId: 's-1', sourceText: raw, say: '只读这句结论。' }), { root })
    const text = await resolveBriefSpeech({
      sessionId: 's-1',
      rawSource: raw,
      captionSource: raw,
      speech,
      brief: { source: 'external', dir: root, timeoutMs: 0, onMissing: 'read' },
    })
    assert.equal(text, '只读这句结论。')
  })
})

test('missing brief falls back to read mode', async () => {
  await withRoot(async (root) => {
    const raw = '第一段结论。\n\n第二段补充。'
    const text = await resolveBriefSpeech({
      sessionId: 's-1',
      rawSource: raw,
      captionSource: raw,
      speech,
      brief: { source: 'external', dir: root, timeoutMs: 0, onMissing: 'read' },
    })
    assert.match(text, /第一段结论/u)
    assert.match(text, /第二段补充/u)
  })
})

test('missing brief can stay silent', async () => {
  await withRoot(async (root) => {
    const text = await resolveBriefSpeech({
      sessionId: 's-1',
      rawSource: '正文。',
      captionSource: '正文。',
      speech,
      brief: { source: 'external', dir: root, timeoutMs: 0, onMissing: 'skip' },
    })
    assert.equal(text, '')
  })
})

test('embedded source still uses the transitional engine', async () => {
  const raw = '我统计了一下三个版本的延迟：\n\n| 版本 | 延迟 |\n|---|---|\n| 31 | 20ms |\n| 30 | 180ms |\n\n建议先上线31版。'
  const text = await resolveBriefSpeech({
    sessionId: 's-1',
    rawSource: raw,
    captionSource: raw,
    speech,
    brief: { source: 'embedded', dir: '/tmp/dshv-never-used', timeoutMs: 0, onMissing: 'read' },
  })
  assert.match(text, /最好的是31/u)
})

test('read mode ignores the brief entirely', async () => {
  await withRoot(async (root) => {
    const raw = '完整回复。'
    await writeBrief(makeBrief({ sessionId: 's-1', sourceText: raw, say: '不该读这句。' }), { root })
    const text = await resolveBriefSpeech({
      sessionId: 's-1',
      rawSource: raw,
      captionSource: raw,
      speech: { clean: true, english: 'read', mode: 'read' },
      brief: { source: 'external', dir: root, timeoutMs: 0, onMissing: 'read' },
    })
    assert.equal(text, '完整回复。')
  })
})

test('hash normalization survives reconstructed message whitespace', async () => {
  await withRoot(async (root) => {
    const streamed = '第一段。第二段。'
    const reconstructed = '第一段。\n\n第二段。'
    await writeBrief(makeBrief({ sessionId: 's-1', sourceText: streamed, say: '结论。' }), { root })
    assert.equal(sourceHash(streamed), sourceHash(reconstructed))
    const text = await resolveBriefSpeech({
      sessionId: 's-1',
      rawSource: reconstructed,
      captionSource: reconstructed,
      speech,
      brief: { source: 'external', dir: root, timeoutMs: 0, onMissing: 'read' },
    })
    assert.equal(text, '结论。')
  })
})

let failed = 0
for (const { name, fn } of cases) {
  try {
    await fn()
    console.log('  ok  ' + name)
  } catch (error) {
    failed += 1
    console.error('  FAIL  ' + name + '\n        ' + (error?.stack ?? error))
  }
}
if (failed) throw new Error(`${failed} external brief test(s) failed`)
console.log('\nALL EXTERNAL BRIEF TESTS PASSED')
