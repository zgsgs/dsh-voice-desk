/**
 * Per-session TTS queue: serial synthesis (msedge-tts) + SSE broadcast.
 *
 * The llm/stream tap is lossless and synchronous-fast: it only segments
 * deltas and enqueues sentences. Synthesis runs on a background pump so the
 * model stream is never blocked by network/audio work.
 *
 * Language routing: one Edge TTS connection per voice (switching voices with
 * `setMetadata` reopens the WebSocket, so it must not happen per sentence).
 * A queued sentence is split into script runs; Chinese runs go to the Chinese
 * voice, English runs to the English voice.
 *
 * Barge-in: `cancel()` bumps the session epoch, which drops queued sentences
 * AND discards the in-flight synthesis result, so a user interrupt truly
 * silences the assistant instead of letting the current sentence leak out.
 */

import type { ProsodyOptions } from 'msedge-tts'
import { EdgeTtsProvider, type TtsProvider } from './tts-provider.js'

export interface VoiceFrame {
  sessionId: string
  seq: number
  /** Markdown-stripped sentence text (shown as live caption). */
  text: string
  /** Base64 MP3 bytes (24kHz mono). */
  audio: string
}

export type FrameListener = (frame: VoiceFrame) => void

export type SpeechLang = 'zh' | 'en'

export interface SpeechRun {
  text: string
  lang: SpeechLang
}

const MP3_MAGIC = 0xff
/** First retry delay after a failed TTS handshake; doubles every attempt. */
const RETRY_BASE_MS = 1000
/** Cap for the exponential backoff. */
const RETRY_MAX_MS = 30_000
/** Give up (and drop the pending sentences) after this many consecutive fails. */
const MAX_RETRIES = 5
/** Recent synthesized sentences kept for replay / duplicate lines. */
const CACHE_MAX_ENTRIES = 32
/** Hard cap so a long session cannot grow the plugin's memory without bound. */
const CACHE_MAX_BYTES = 12 * 1024 * 1024

const CJK_CHAR = /[\u3400-\u4dbf\u4e00-\u9fff]/
const LATIN_CHAR = /[A-Za-z]/
/** Runs shorter than this are left to the Chinese voice: too short to justify
 *  a voice switch (it would chop the sentence into unlistenable pieces). */
const MIN_EN_LETTERS = 4
/** Two identical whole replies closer than this are the same turn, not two
 *  turns: DSH can dispatch the same request twice (for example a checkpoint
 *  retry or a mirror stream), and each copy would otherwise be spoken. */
const SPEECH_DEDUPE_MS = 5_000

/**
 * Split text into Chinese / English runs for voice routing.
 *
 * Digits, punctuation and spaces carry no language: they inherit the previous
 * run, so "共 12 个" stays one Chinese run and "Version 0.8.2" one English run.
 */
export function splitByLanguage(text: string): SpeechRun[] {
  const chunks: string[] = []
  let buf = ''
  let current: SpeechLang | null = null
  const flush = (): void => {
    if (buf) chunks.push(buf)
    buf = ''
  }
  for (const ch of text) {
    let script: SpeechLang | null = null
    if (CJK_CHAR.test(ch)) script = 'zh'
    else if (LATIN_CHAR.test(ch)) script = 'en'
    if (script === null) {
      buf += ch
      continue
    }
    if (current !== null && script !== current) flush()
    current = script
    buf += ch
  }
  flush()

  const runs: SpeechRun[] = []
  for (const chunk of chunks) {
    const letters = (chunk.match(/[A-Za-z]/g) ?? []).length
    const cjk = (chunk.match(new RegExp(CJK_CHAR.source, 'g')) ?? []).length
    let lang: SpeechLang
    if (letters === 0 && cjk === 0) {
      // Pure punctuation/digits: speak with whatever came before.
      lang = runs[runs.length - 1]?.lang ?? 'zh'
    } else {
      lang = letters >= MIN_EN_LETTERS && cjk === 0 ? 'en' : 'zh'
    }
    const trimmed = chunk.trim()
    if (!trimmed) continue
    const prev = runs[runs.length - 1]
    if (prev && prev.lang === lang) prev.text += trimmed
    else runs.push({ text: trimmed, lang })
  }
  return runs
}

interface QueuedSentence {
  text: string
  lang: SpeechLang
  epoch: number
}

interface SessionQueue {
  pending: QueuedSentence[]
  busy: boolean
  seq: number
  /** Bumped by cancel(); sentences carrying a stale epoch are dropped. */
  epoch: number
  /** Consecutive `ensureReady` failures; drives the backoff. */
  failures: number
  /** Pending retry timer, if the pump is waiting out a backoff. */
  retry: ReturnType<typeof setTimeout> | null
}

export class TtsQueue {
  private readonly queues = new Map<string, SessionQueue>()
  /** Last whole-reply key spoken per session, for duplicate-stream damping. */
  private readonly recentSpeech = new Map<string, { key: string; at: number }>()
  private readonly listeners = new Set<FrameListener>()
  private voices: Record<SpeechLang, string>
  /** Primary first; later entries are fallbacks (Edge -> paid/local, etc.). */
  private readonly providers: TtsProvider[]
  /** One voice for both scripts: no per-run socket or voice switch. */
  private readonly singleVoice: boolean
  /** Voice sent to a custom provider; empty falls back to the Edge voice. */
  private providerVoice: string
  private prosody: ProsodyOptions
  /** LRU-ish cache of synthesized MP3s, keyed by language + text. */
  private readonly cache = new Map<string, Buffer>()
  private cacheBytes = 0

  constructor(options: {
    voice?: string
    voiceEn?: string
    prosody?: ProsodyOptions
    singleVoice?: boolean
    provider?: TtsProvider | TtsProvider[]
    providerVoice?: string
  } = {}) {
    this.voices = {
      zh: options.voice ?? 'zh-CN-XiaoxiaoNeural',
      en: options.voiceEn ?? 'en-US-AriaNeural',
    }
    this.singleVoice = options.singleVoice !== false
    this.prosody = { rate: 1, volume: 100, ...options.prosody }
    this.providerVoice = options.providerVoice?.trim() ?? ''
    this.providers = Array.isArray(options.provider)
      ? options.provider
      : options.provider
        ? [options.provider]
        : [new EdgeTtsProvider()]
  }

  private voiceFor(item: QueuedSentence, provider: TtsProvider): string {
    const edgeVoice = this.singleVoice ? this.voices.zh : this.voices[item.lang]
    // Edge always gets an Edge voice. A custom provider gets its own ID; if it
    // is empty we still send the Edge voice as a last-resort default rather
    // than an empty string the server will reject.
    if (provider.id === 'edge') return edgeVoice
    return this.providerVoice || edgeVoice
  }

  /** Runtime provider voice change; Edge voices keep their own slot. */
  updateProviderVoice(voice: string): void {
    const next = voice.trim()
    if (next === this.providerVoice) return
    this.providerVoice = next
    this.clearCache()
  }

  /**
   * Try the primary provider, then each fallback. Edge is free but has no SLA;
   * one 429 must not silence the whole reply when a paid/local backend is set.
   */
  private async synthesize(item: QueuedSentence): Promise<Buffer> {
    let last: unknown = new Error('no TTS provider configured')
    for (const provider of this.providers) {
      try {
        return await provider.synthesize({
          text: item.text,
          voice: this.voiceFor(item, provider),
          prosody: this.prosody,
        })
      } catch (e) {
        last = e
        // eslint-disable-next-line no-console
        console.warn(`[dsh-voice] ${provider.id} synthesis failed: ${String(e)}`)
      }
    }
    throw last
  }

  private cacheKey(item: QueuedSentence): string {
    // Provider voice is part of the key: switching alloy -> echo must not
    // replay audio synthesized for the previous speaker.
    const voice = this.providerVoice || this.voices[item.lang]
    return `${item.lang}\u0000${voice}\u0000${this.prosody.rate}\u0000${this.prosody.volume}\u0000${item.text}`
  }

  private remember(key: string, audio: Buffer): void {
    if (audio.length > CACHE_MAX_BYTES) return
    const previous = this.cache.get(key)
    if (previous) this.cacheBytes -= previous.length
    // Re-insert so the most recently used sentence is last.
    this.cache.delete(key)
    this.cache.set(key, audio)
    this.cacheBytes += audio.length
    while (this.cache.size > CACHE_MAX_ENTRIES || this.cacheBytes > CACHE_MAX_BYTES) {
      const oldest = this.cache.keys().next().value as string | undefined
      if (oldest === undefined) break
      const dropped = this.cache.get(oldest)
      this.cache.delete(oldest)
      if (dropped) this.cacheBytes -= dropped.length
    }
  }

  private emitFrame(
    sessionId: string,
    q: SessionQueue,
    item: QueuedSentence,
    audio: Buffer,
  ): void {
    // Barge-in happened while this sentence was synthesizing: drop it.
    if (item.epoch !== q.epoch) return
    const frame: VoiceFrame = {
      sessionId,
      seq: q.seq++,
      text: item.text,
      audio: audio.toString('base64'),
    }
    for (const fn of this.listeners) {
      try {
        fn(frame)
      } catch {
        // listener errors must not kill the pump
      }
    }
  }

  /** Switch voices; old sockets are closed and the audio cache is dropped. */
  updateVoices(voice: string, voiceEn: string): void {
    const voiceChanged = voice !== this.voices.zh
    if (!voiceChanged && voiceEn === this.voices.en) return
    this.voices = { zh: voice, en: voiceEn }
    // In single-voice mode only the Chinese slot is ever used; changing the
    // unused English voice must not tear down the live socket.
    if (this.singleVoice && !voiceChanged) return
    for (const provider of this.providers) {
      void provider.close().catch(() => undefined)
    }
    this.clearCache()
  }

  /** Swap the backend chain (Edge <-> paid/local) without restarting DSH. */
  updateProviders(providers: TtsProvider[]): void {
    const previous = this.providers.slice()
    this.providers.length = 0
    this.providers.push(...providers)
    for (const provider of previous) void provider.close().catch(() => undefined)
    this.clearCache()
  }

  /** Change rate / volume; cached audio is no longer valid. */
  updateProsody(patch: { rate?: number; volume?: number }): void {
    const next = { ...this.prosody, ...patch }
    if (next.rate === this.prosody.rate && next.volume === this.prosody.volume) return
    this.prosody = next
    this.clearCache()
  }

  private clearCache(): void {
    this.cache.clear()
    this.cacheBytes = 0
  }

  /** Open the primary provider before the first sentence needs it. */
  prewarm(lang: SpeechLang = 'zh'): void {
    const edgeVoice = this.singleVoice ? this.voices.zh : this.voices[lang]
    for (const provider of this.providers) {
      const voice = provider.id === 'edge' ? edgeVoice : (this.providerVoice || edgeVoice)
      try {
        provider.prewarm?.(voice, this.prosody)
      } catch {
        // prewarm is an optimization; a failed handshake must stay lazy.
      }
    }
  }

  subscribe(listener: FrameListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Enqueue one sentence for a session; starts the pump if idle. */
  enqueue(sessionId: string, text: string, dedupeKey?: string): void {
    // One voice means one queue item per sentence: splitting by script would
    // only alternate sockets for no audible benefit.
    const runs = this.singleVoice ? [{ text, lang: 'zh' as SpeechLang }] : splitByLanguage(text)
    if (runs.length === 0) return
    if (dedupeKey !== undefined) {
      const now = Date.now()
      const previous = this.recentSpeech.get(sessionId)
      if (previous && previous.key === dedupeKey && now - previous.at < SPEECH_DEDUPE_MS) return
      this.recentSpeech.set(sessionId, { key: dedupeKey, at: now })
    }
    let q = this.queues.get(sessionId)
    if (!q) {
      q = {
        pending: [],
        busy: false,
        seq: 0,
        epoch: 0,
        failures: 0,
        retry: null,
      }
      this.queues.set(sessionId, q)
    }
    for (const run of runs) q.pending.push({ text: run.text, lang: run.lang, epoch: q.epoch })
    void this.pump(sessionId, q)
  }

  /**
   * Drop all pending sentences and invalidate the in-flight synthesis for
   * one session (barge-in). Sentences enqueued after this call get the new
   * epoch and play normally.
   */
  cancel(sessionId: string): void {
    const q = this.queues.get(sessionId)
    if (q) {
      q.epoch++
      q.pending.length = 0
      this.clearRetry(q)
    }
  }

  /** Cancel every session: the global "stop reading" action. */
  cancelAll(): void {
    for (const q of this.queues.values()) {
      q.epoch++
      q.pending.length = 0
      this.clearRetry(q)
    }
  }

  /** Snapshot for the service status call. */
  stats(): { pending: number; activeSessions: number } {
    let pending = 0
    let activeSessions = 0
    for (const q of this.queues.values()) {
      pending += q.pending.length
      if (q.busy || q.pending.length > 0) activeSessions++
    }
    return { pending, activeSessions }
  }

  /** Stop the backoff timer (if any) and let a fresh enqueue pump at once. */
  private clearRetry(q: SessionQueue): void {
    if (q.retry !== null) {
      clearTimeout(q.retry)
      q.retry = null
    }
  }

  /**
   * Re-run the pump after an exponential backoff.
   *
   * `ensureReady()` rejects whenever the Edge TTS handshake fails (offline,
   * blocked network, 403 after an upstream change). Retrying immediately —
   * which a `finally`-based re-pump would do — turns that into a hot loop of
   * WebSocket attempts. Back off instead, and drop the batch after a few
   * failures so a dead service cannot pin the queue forever.
   */
  private scheduleRetry(sessionId: string, q: SessionQueue): void {
    if (q.pending.length === 0) return
    q.failures++
    if (q.failures > MAX_RETRIES) {
      // eslint-disable-next-line no-console
      console.warn(
        `[dsh-voice] TTS still unavailable, dropping ${q.pending.length} pending sentence(s)`,
      )
      q.pending.length = 0
      // A later sentence gets a fresh retry budget instead of being dropped
      // on its first failure because the counter was never reset.
      q.failures = 0
      return
    }
    const delay = Math.min(RETRY_BASE_MS * 2 ** (q.failures - 1), RETRY_MAX_MS)
    this.clearRetry(q)
    q.retry = setTimeout(() => {
      q.retry = null
      void this.pump(sessionId, q)
    }, delay)
    // Do not keep the host process alive just for a retry (the client build
    // types the handle as a number, hence the cast).
    ;(q.retry as unknown as { unref?: () => void }).unref?.()
  }

  private async pump(sessionId: string, q: SessionQueue): Promise<void> {
    // A queued retry owns the next attempt: enqueues arriving during the
    // backoff must not bypass it.
    if (q.busy || q.retry !== null) return
    q.busy = true
    try {
      while (q.pending.length > 0) {
        const item = q.pending[0]
        if (item.epoch !== q.epoch) {
          q.pending.shift()
          continue
        }
        const key = this.cacheKey(item)
        const cached = this.cache.get(key)
        if (cached) {
          q.pending.shift()
          q.failures = 0
          // Touch the entry so frequently replayed lines survive eviction.
          this.remember(key, cached)
          this.emitFrame(sessionId, q, item, cached)
          continue
        }
        // Synthesize before shifting: a provider failure keeps the sentence
        // for the retry instead of dropping it.
        try {
          const buf = await this.synthesize(item)
          q.failures = 0
          q.pending.shift()
          // A valid MP3 frame starts with a sync word; drop metadata garbage.
          if (buf.length === 0 || buf[0] !== MP3_MAGIC) continue
          this.remember(key, buf)
          this.emitFrame(sessionId, q, item, buf)
        } catch (e) {
          // eslint-disable-next-line no-console
          console.warn(`[dsh-voice] TTS unavailable: ${String(e)}`)
          this.scheduleRetry(sessionId, q)
          return
        }
      }
    } catch (e) {
      // ensureReady failure: the pending sentences stay queued and the retry
      // is scheduled with backoff instead of re-entering the pump at once.
      // eslint-disable-next-line no-console
      console.warn(`[dsh-voice] TTS unavailable: ${String(e)}`)
      this.scheduleRetry(sessionId, q)
    } finally {
      q.busy = false
    }
  }

  async close(): Promise<void> {
    for (const q of this.queues.values()) this.clearRetry(q)
    for (const provider of this.providers) await provider.close()
  }
}
