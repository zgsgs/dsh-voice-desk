import { createServer } from 'node:http'

/** Deterministic OpenAI-compatible TTS stub for host tests (no network). */
export async function startFakeTts() {
  const bytes = Buffer.alloc(11232, 0)
  bytes[0] = 0xff
  bytes[1] = 0xfb
  bytes[2] = 0x90
  const calls = []
  const server = createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/audio/speech') {
      res.statusCode = 404
      res.end('not found')
      return
    }
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      let body = {}
      try { body = JSON.parse(raw) } catch {}
      calls.push({ auth: req.headers.authorization ?? null, body })
      res.statusCode = 200
      res.setHeader('content-type', 'audio/mpeg')
      res.end(bytes)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    calls,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

export function fakeTtsConfig(baseUrl) {
  return {
    provider: 'openai-compatible',
    baseUrl,
    apiKeyEnv: '',
    model: 'fake-tts',
    voice: '',
    fallback: 'none',
    timeoutMs: 2000,
  }
}
