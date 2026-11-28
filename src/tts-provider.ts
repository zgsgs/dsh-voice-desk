/**
 * TTS provider boundary.
 *
 * The queue only knows "synthesize this sentence" and "close"; Edge, a paid
 * OpenAI-compatible endpoint, and a local server all implement the same tiny
 * contract. That keeps the free default replaceable without another rewrite of
 * queueing, barge-in, caching, or duplicate damping.
 */
import { MsEdgeTTS, OUTPUT_FORMAT, type ProsodyOptions } from 'msedge-tts'

export interface TtsRequest {
  text: string
  voice: string
  prosody: ProsodyOptions
}

export interface TtsProvider {
  readonly id: string
  /** Synthesize one sentence. Implementations must be safe to call serially. */
  synthesize(req: TtsRequest): Promise<Buffer>
  /** Optional: open a socket before the first sentence arrives. */
  prewarm?(voice: string, prosody: ProsodyOptions): void
  close(): Promise<void>
}

const MP3_MAGIC = 0xff

function assertMp3(buf: Buffer, provider: string): Buffer {
  if (buf.length === 0 || buf[0] !== MP3_MAGIC) {
    throw new Error(`${provider} returned a non-MP3 body`)
  }
  return buf
}

/** Free default: Microsoft Edge read-aloud, one voice for both scripts. */
export class EdgeTtsProvider implements TtsProvider {
  readonly id = 'edge'
  private readonly tts = new MsEdgeTTS()
  private ready: Promise<void> | null = null
  private activeVoice: string | null = null

  async synthesize(req: TtsRequest): Promise<Buffer> {
    await this.ensureReady(req.voice)
    const { audioStream } = await this.tts.toStream(req.text, req.prosody)
    const chunks: Buffer[] = []
    for await (const chunk of audioStream) chunks.push(chunk as Buffer)
    return assertMp3(Buffer.concat(chunks), 'edge')
  }

  prewarm(voice: string, prosody: ProsodyOptions): void {
    void this.ensureReady(voice).catch(() => undefined)
  }

  private async ensureReady(voice: string): Promise<void> {
    if (this.ready !== null && voice === this.activeVoice) return this.ready
    // Changing metadata reopens the WebSocket, so a voice/prosody change must
    // close the old connection first instead of racing two handshakes.
    if (this.ready !== null) {
      this.ready = null
      await this.tts.close().catch(() => undefined)
    }
    this.activeVoice = voice
    this.ready = this.tts
      .setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
        wordBoundaryEnabled: false,
        sentenceBoundaryEnabled: false,
      })
      .catch((e) => {
        this.ready = null
        throw e
      })
    return this.ready
  }

  async close(): Promise<void> {
    this.ready = null
    this.activeVoice = null
    await this.tts.close()
  }
}

export interface OpenAiTtsOptions {
  /** Base URL, for example https://api.openai.com/v1 or http://127.0.0.1:8000/v1. */
  baseUrl: string
  apiKey?: string
  model: string
  /** Defaults to mp3, the format the browser player expects. */
  responseFormat?: 'mp3' | 'wav' | 'opus'
  timeoutMs?: number
}

/**
 * Any server exposing OpenAI's POST /audio/speech shape can be a paid or
 * local backend: OpenAI, a Qwen3-TTS wrapper, CosyVoice-FastAPI, etc.
 */
export class OpenAiTtsProvider implements TtsProvider {
  readonly id = 'openai-compatible'
  private readonly baseUrl: string
  private readonly apiKey: string | undefined
  private readonly model: string
  private readonly format: string
  private readonly timeoutMs: number

  constructor(options: OpenAiTtsOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.apiKey = options.apiKey
    this.model = options.model
    this.format = options.responseFormat ?? 'mp3'
    this.timeoutMs = options.timeoutMs ?? 30_000
  }

  async synthesize(req: TtsRequest): Promise<Buffer> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const res = await fetch(`${this.baseUrl}/audio/speech`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: this.model,
          input: req.text,
          voice: req.voice,
          response_format: this.format,
          speed: req.prosody.rate,
        }),
        signal: controller.signal,
      })
      if (!res.ok) {
        const detail = await res.text().catch(() => '')
        const suffix = detail ? ': ' + detail.slice(0, 180) : ''
        throw new Error(`${this.id} HTTP ${res.status}${suffix}`)
      }
      const bytes = Buffer.from(await res.arrayBuffer())
      if (this.format !== 'mp3') return bytes
      return assertMp3(bytes, this.id)
    } finally {
      clearTimeout(timer)
    }
  }

  async close(): Promise<void> {
    // Stateless HTTP: nothing to release.
  }
}
