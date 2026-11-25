// Reuse the SenseVoice model that DeepSeek Harness already downloaded for its
// built-in speech input, instead of fetching another ~230 MiB copy.
//
//   node scripts/link-builtin-model.mjs [repoId]
//
// The host's default cacheDir is ~/.cache/dsh-voice/models; the browser-side
// model loader mirrors that HF repo layout, so symlinking into it makes the
// recognizer find the files immediately.

import { existsSync, mkdirSync, symlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const REPO =
  process.argv[2] ?? 'csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17'
const CACHE = process.env.DSH_VOICE_CACHE_DIR ?? join(homedir(), '.cache', 'dsh-voice', 'models')
const SOURCE = join(homedir(), '.dsh', 'speech-to-text', 'sensevoice', 'models', 'sensevoice-onnx')
const TARGET = join(CACHE, REPO, 'resolve', 'main')
const FILES = ['model.int8.onnx', 'tokens.txt']

if (!existsSync(SOURCE)) {
  console.error(`[link-model] built-in model not found: ${SOURCE}`)
  console.error('[link-model] start a DSH speech-input session once to download it, or run npm run prefetch')
  process.exit(1)
}

mkdirSync(TARGET, { recursive: true })
for (const file of FILES) {
  const from = join(SOURCE, file)
  const to = join(TARGET, file)
  if (!existsSync(from)) {
    console.error(`[link-model] missing ${from}`)
    process.exitCode = 1
    continue
  }
  if (existsSync(to)) {
    console.log(`[link-model] already present: ${to}`)
    continue
  }
  symlinkSync(from, to)
  console.log(`[link-model] ${to} -> ${from}`)
}
