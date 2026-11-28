// Cross-plugin contract: the sidecar dsh-brief writes is exactly what
// dsh-voice speaks; the voice side never re-summarizes it.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import { join } from 'node:path'
import { tapBriefStream } from '@zgsgs/dsh-brief'
import { readBrief, sourceHash } from '@zgsgs/dsh-voice-contract'
import { resolveBriefSpeech } from '../lib/index.js'

async function* stream(raw) {
  yield { type: 'text-delta', text: raw }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

const root = await mkdtemp(join(os.tmpdir(), 'dshv-e2e-'))
try {
  const raw = '我统计了一下三个版本的延迟：\n\n| 版本 | 延迟 |\n|---|---|\n| 31 | 20ms |\n| 30 | 180ms |\n| 29 | 240ms |\n\n建议先上线31版，30版作为备用。'
  for await (const _ of tapBriefStream('s-e2e', stream(raw), { briefDir: root, maxChars: 220, retentionDays: 7 })) {
    // drain
  }
  const sidecar = await readBrief({ sessionId: 's-e2e', sourceHash: sourceHash(raw), root })
  assert.ok(sidecar, 'dsh-brief wrote no sidecar')
  assert.match(sidecar.say, /最好的是31/u)

  const spoken = await resolveBriefSpeech({
    sessionId: 's-e2e',
    rawSource: raw,
    captionSource: raw,
    speech: { clean: true, english: 'read', mode: 'brief' },
    brief: { source: 'external', dir: root, timeoutMs: 0, onMissing: 'read' },
  })
  assert.equal(spoken, sidecar.say.trim(), 'voice changed the brief')
  assert.ok(!spoken.includes('|'), 'voice re-summarized the evidence')
  console.log('  ok  sidecar -> voice is byte-for-byte the authored say')
  console.log('E2E CONTRACT TEST PASSED')
} finally {
  await rm(root, { recursive: true, force: true })
}
