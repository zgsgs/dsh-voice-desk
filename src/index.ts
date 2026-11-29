import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
// Type-only: pulls the webServer Context merge (ctx.webServer) into scope.
import type {} from '@deepseek-ai/dsh-host-webserver'
// Type-only: chunk/options shapes for the llm/stream waterfall tap.
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import type { IncomingHttpHeaders, ServerResponse } from 'node:http'
import { PassThrough, Readable } from 'node:stream'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, stat, unlink } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import os from 'node:os'

// sherpa-onnx (k2-fsa, Apache-2.0) ships no TypeScript declarations; type
// the tiny surface we use. SenseVoice is the CN-native ASR we run host-side.
import sherpa_onnx from 'sherpa-onnx'
interface SherpaStream {
  acceptWaveform(sampleRate: number, samples: Float32Array): void
  free(): void
}
interface SherpaRecognizer {
  createStream(): SherpaStream
  decode(stream: SherpaStream): void
  getResult(stream: SherpaStream): { text: string }
  free(): void
}
const { createOfflineRecognizer } = sherpa_onnx as unknown as {
  createOfflineRecognizer(config: Record<string, unknown>): SherpaRecognizer
}

import { readBriefWhenReady, sourceHash } from '@zgsgs/dsh-voice-contract'
import { SentenceSegmenter, splitSentences } from './segmenter.ts'
import { TtsQueue, type VoiceFrame } from './tts-queue.ts'
import { EdgeTtsProvider, OpenAiTtsProvider, type TtsProvider } from './tts-provider.ts'
import { VoiceSettingsStore, type HostSpeechSettings } from './voice-settings-store.ts'
import { visualCaption } from './message-text.ts'
import { buildVoiceBrief, cleanForSpeech, speechForReply, SpeechStreamShaper, type SpeechOptions } from './speech.ts'

/**
 * dsh-voice host half: llm/stream tap -> sentence segmentation -> TTS queue
 * -> SSE broadcast to browser clients.
 */
export const name = 'voice'

/** Product default; a user can pick another voice from the allowlist. */
export const DEFAULT_VOICE = 'zh-CN-XiaoxiaoNeural'
/**
 * Only voices that can read mixed Chinese/English are offered. One-language
 * voices (Yunyang, Aria, Jenny, Guy) were removed so a user cannot pick a
 * voice that cannot read half of a normal reply.
 */
export const VOICE_IDS = [
  'zh-CN-XiaoxiaoNeural',
  'zh-CN-XiaoyiNeural',
  'zh-CN-YunxiNeural',
  'zh-CN-YunjianNeural',
] as const
// Host-side queue, exported for the regression tests that drive the tap.
export { TtsQueue } from './tts-queue.js'

export const inject = ['webServer']

/**
 * Fixed bootstrap path for `/config`.
 *
 * The client cannot know a custom `basePath` before it has talked to the
 * host, so the config route is always reachable here; every other route is
 * then addressed through the `basePath` the response carries.
 */
const BOOTSTRAP_BASE = '/dsh-voice-api'

/** Plugin config. */
export interface AsrRuntimeConfig {
  /** SenseVoice repo id on the hub (model.int8.onnx + tokens.txt inside). */
  model: string
  /** Upstream model host the `/hf` cache-through proxy fetches from. */
  modelHost: string
  /** SenseVoice language hint: 'auto', 'zh', 'en', 'ja', 'ko', 'yue'. */
  language: string
  /** Apply SenseVoice inverse text normalization (numbers/symbols). */
  useItn: boolean
  autoSend: boolean
  /**
   * Trailing-silence window (ms) that closes a segment in tap mode.
   *
   * Upstream used a fixed 2s, which fires the moment a speaker pauses for
   * breath and litters the conversation with half sentences.
   */
  silenceMs: number
  /** Stop the recorder right after the transcript is submitted (tap mode). */
  stopAfterSend: boolean
  /**
   * Run the NLMS echo canceller with the page's TTS playback as reference.
   *
   * Off by default: the desktop shell keeps TTS and mic in separate
   * AudioContexts, and Web Audio refuses cross-context node wiring. With it
   * off the recorder relies on the browser's `echoCancellation` constraint.
   */
  echoReference: boolean
  mode: 'toggle' | 'hold'
  /**
   * @deprecated Shortcuts now live in the settings tab. Retained so existing
   * profile configs still validate; the client ignores this value.
   */
  hotkey: string
}

function expandHomePath(value: string): string {
  return value.replace(/^~(?=$|\/)/u, os.homedir())
}

const RATE_MIN = 0.7
const RATE_MAX = 1.3
const VOLUME_MIN = 30
const VOLUME_MAX = 100

function clampRate(value: number): number {
  return Math.min(RATE_MAX, Math.max(RATE_MIN, value))
}

function clampVolume(value: number): number {
  return Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(value)))
}

/** Provider voice IDs are free-form, but must stay one short printable token. */
function normalizeTtsVoice(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 120)
}

/**
 * Where the host-owned speech settings live.
 *
 * Profile-scoped by default, matching the `<profile>/data/<plugin>/` convention
 * used by the other desktop plugins. Tests and headless runs can override with
 * `DSH_VOICE_STATE_DIR`.
 */
export function resolveVoiceSettingsPath(ctx: Context): string {
  const override = process.env.DSH_VOICE_STATE_DIR?.trim()
  if (override) return join(override, 'settings.json')
  const withServices = ctx as unknown as { get?: (name: string) => unknown }
  let profile: { dir?: unknown } | undefined
  try {
    profile = typeof withServices.get === 'function'
      ? withServices.get('profileContext') as { dir?: unknown } | undefined
      : undefined
  } catch {
    // A profile service that is not published yet is not fatal; fall through
    // to the explicit environment paths below.
  }
  const profileDir = typeof profile?.dir === 'string' && profile.dir.trim() ? profile.dir.trim() : ''
  const envProfileDir = process.env.DSH_PROFILE_DIR?.trim() ?? ''
  const envHome = process.env.DSH_HOME?.trim() ?? ''
  const baseDir = profileDir || envProfileDir || envHome || join(os.homedir(), '.dsh')
  return join(baseDir, 'data', 'dsh-voice', 'settings.json')
}

export interface BriefRuntimeConfig {
  /** external: consume a VoiceBrief sidecar; embedded: transitional old engine. */
  source: 'external' | 'embedded'
  /** Sidecar root; must match dsh-brief's briefDir. */
  dir: string
  timeoutMs: number
  /** Missing sidecar: read the cleaned reply, or stay silent. */
  onMissing: 'read' | 'skip'
}

export interface TtsRuntimeConfig {
  /** edge is the free default; openai-compatible covers paid and local servers. */
  provider: 'edge' | 'openai-compatible'
  baseUrl: string
  /** Environment variable name; the key itself is never stored in config. */
  apiKeyEnv: string
  model: string
  /** Empty means reuse the top-level `voice`. */
  voice: string
  /** Fall back to free Edge when the primary paid/local service fails. */
  fallback: 'none' | 'edge'
  timeoutMs: number
}

export interface Config {
  basePath: string
  voice: string
  voiceEn: string
  /** single: one voice reads both scripts; auto: legacy zh/en split. */
  voiceMode: 'single' | 'auto'
  /** TTS rate multiplier (1 = normal). */
  rate: number
  /** TTS volume 0-100. */
  volume: number
  enabled: boolean
  cacheDir: string
  asr: AsrRuntimeConfig
  reply: { mode: 'auto' | 'manual' }
  speech: Required<SpeechOptions>
  brief: BriefRuntimeConfig
  tts: TtsRuntimeConfig
}

export const Config: z<Config> = z.object({
  basePath: z.string().default('/dsh-voice-api'),
  voice: z.string().default('zh-CN-XiaoxiaoNeural'),
  voiceEn: z.string().default('en-US-AriaNeural'),
  voiceMode: z.union([z.const('single'), z.const('auto')]).default('single'),
  rate: z.number().min(0.7).max(1.3).default(1),
  volume: z.number().min(30).max(100).default(100),
  enabled: z.boolean().default(true),
  cacheDir: z.string().default(join(os.homedir(), '.cache', 'dsh-voice', 'models')),
  asr: z
    .object({
      model: z
        .string()
        .default('csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17'),
      modelHost: z.string().default('https://huggingface.co'),
      language: z.string().default('auto'),
      useItn: z.boolean().default(true),
      autoSend: z.boolean().default(false),
      // Plain min/max (no `.int()`): older bundled schemastery rejects the
      // integer refinement and the whole host plugin fails to import.
      silenceMs: z.number().min(500).max(10_000).default(3500),
      stopAfterSend: z.boolean().default(true),
      echoReference: z.boolean().default(false),
      // Hands-free loop: after the reply finishes playing, reopen the mic.
      callMode: z.boolean().default(false),
      mode: z.union([z.const('toggle'), z.const('hold')]).default('toggle'),
      hotkey: z.string().default('Control'),
    })
    .default({}),
  reply: z
    .object({
      // auto: speak every assistant reply; manual: only when the user clicks
      // the per-message play icon.
      mode: z.union([z.const('auto'), z.const('manual')]).default('auto'),
    })
    .default({}),
  speech: z
    .object({
      clean: z.boolean().default(true),
      english: z.union([z.const('read'), z.const('skip')]).default('read'),
      // brief: speak a short human summary; read: read the cleaned reply.
      // The product default is brief; the schema fallback stays read for
      // compatibility with older profiles.
      mode: z.union([z.const('brief'), z.const('read')]).default('brief'),
    })
    .default({}),
  brief: z
    .object({
      // external is the product default: dsh-brief owns content selection.
      // embedded keeps the old in-plugin engine as a transition/fallback.
      source: z.union([z.const('external'), z.const('embedded')]).default('external'),
      dir: z.string().default(join(os.homedir(), '.dsh', 'voice-briefs')),
      timeoutMs: z.number().min(0).max(2000).default(400),
      onMissing: z.union([z.const('read'), z.const('skip')]).default('read'),
    })
    .default({}),
  tts: z
    .object({
      provider: z.union([z.const('edge'), z.const('openai-compatible')]).default('edge'),
      baseUrl: z.string().default(''),
      apiKeyEnv: z.string().default('OPENAI_API_KEY'),
      model: z.string().default('tts-1'),
      // Empty reuses `voice`, so switching provider does not silently change
      // the speaker the user already picked.
      voice: z.string().default(''),
      fallback: z.union([z.const('none'), z.const('edge')]).default('edge'),
      timeoutMs: z.number().min(1000).max(120_000).default(30_000),
    })
    .default({}),
})

function buildProviders(tts: TtsRuntimeConfig): TtsProvider[] {
  const edgeProvider = new EdgeTtsProvider()
  const primary: TtsProvider = tts.provider === 'openai-compatible'
    ? new OpenAiTtsProvider({
        baseUrl: tts.baseUrl,
        apiKey: tts.apiKeyEnv ? process.env[tts.apiKeyEnv] : undefined,
        model: tts.model,
        timeoutMs: tts.timeoutMs,
      })
    : edgeProvider
  const providers: TtsProvider[] = [primary]
  if (tts.fallback === 'edge' && primary.id !== 'edge') providers.push(edgeProvider)
  return providers
}

export function apply(ctx: Context, config: Config): void {
  const base = config.basePath.replace(/\/+$/, '') || BOOTSTRAP_BASE

  // --- SSE fan-out: every client connection receives every voice frame. ---
  const clients = new Set<(frame: VoiceFrame) => void>()
  // Older profiles and test stubs may omit these; normalize once so the
  // settings endpoint and the queue always see concrete values.
  // Host is the single source of truth: unknown/old values fall back to the
  // product default, so stale profile values cannot bring back a bad voice.
  config.voice = (VOICE_IDS as readonly string[]).includes(config.voice) ? config.voice : DEFAULT_VOICE
  config.voiceEn = 'en-US-AriaNeural'
  config.voiceMode = 'single'
  config.reply = config.reply ?? { mode: 'auto' }
  // Test stubs and older configs may omit `speech`; fall back to the schema
  // defaults instead of crashing the tap.
  const speech: Required<SpeechOptions> = config.speech ?? {
    clean: true,
    english: 'read',
    mode: 'read',
  }
  // Mixed Chinese/English is always read by the one voice.
  speech.english = 'read'

  // The last settings written from the UI win over the profile defaults. They
  // live in a host-owned file so a DSH restart no longer resets the voice.
  const settingsStore = new VoiceSettingsStore(resolveVoiceSettingsPath(ctx))
  const savedSettings = settingsStore.load()
  /** Undefined: profile owns the custom voice; string: host settings override it. */
  let savedTtsVoice = savedSettings?.ttsVoice
  let settingsNeedsRewrite = false
  if (savedSettings) {
    if ((VOICE_IDS as readonly string[]).includes(savedSettings.voice)) {
      config.voice = savedSettings.voice
    } else {
      // Old settings may point at a removed one-language voice. Do not keep
      // it around: fall back to Xiaoxiao and repair the file below.
      config.voice = DEFAULT_VOICE
      settingsNeedsRewrite = true
    }
  }
  const initialRate = savedSettings ? clampRate(savedSettings.rate) : (Number.isFinite(config.rate) ? config.rate : 1)
  const initialVolume = savedSettings ? clampVolume(savedSettings.volume) : (Number.isFinite(config.volume) ? config.volume : 100)
  config.rate = initialRate
  config.volume = initialVolume
  if (savedSettings) {
    config.reply = { mode: savedSettings.autoRead ? 'auto' : 'manual' }
    speech.mode = savedSettings.mode
    if (initialRate !== savedSettings.rate || initialVolume !== savedSettings.volume) {
      settingsNeedsRewrite = true
    }
  }
  if (savedSettings && settingsNeedsRewrite) {
    try {
      settingsStore.save({
        voice: config.voice,
        rate: config.rate,
        volume: config.volume,
        autoRead: config.reply.mode === 'auto',
        mode: speech.mode ?? 'brief',
        ...(savedSettings.ttsVoice === undefined ? {} : { ttsVoice: savedSettings.ttsVoice }),
      })
    } catch (error) {
      // Same rule as the settings endpoint: a read-only profile must not stop
      // the plugin from starting; the repaired value still applies in memory.
      // eslint-disable-next-line no-console
      console.warn(`[dsh-voice] could not repair speech settings at ${settingsStore.file}: ${String(error)}`)
    }
  }
  const brief: BriefRuntimeConfig = config.brief ?? {
    source: 'external',
    dir: join(os.homedir(), '.dsh', 'voice-briefs'),
    timeoutMs: 400,
    onMissing: 'read',
  }
  config.brief = {
    source: brief.source === 'embedded' ? 'embedded' : 'external',
    dir: brief.dir?.trim() ? expandHomePath(brief.dir.trim()) : join(os.homedir(), '.dsh', 'voice-briefs'),
    timeoutMs: Number.isFinite(brief.timeoutMs) ? Math.min(2000, Math.max(0, brief.timeoutMs)) : 400,
    onMissing: brief.onMissing === 'skip' ? 'skip' : 'read',
  }
  const tts: TtsRuntimeConfig = config.tts ?? {
    provider: 'edge',
    baseUrl: '',
    apiKeyEnv: 'OPENAI_API_KEY',
    model: 'tts-1',
    voice: '',
    fallback: 'edge',
    timeoutMs: 30_000,
  }
  const ttsBaseUrl = tts.baseUrl?.trim() ?? ''
  const ttsProvider = tts.provider === 'openai-compatible' && ttsBaseUrl ? 'openai-compatible' : 'edge'
  config.tts = {
    provider: ttsProvider,
    baseUrl: ttsBaseUrl,
    apiKeyEnv: tts.apiKeyEnv?.trim() || 'OPENAI_API_KEY',
    model: tts.model?.trim() || 'tts-1',
    voice: tts.voice?.trim() || '',
    fallback: tts.fallback === 'none' ? 'none' : 'edge',
    timeoutMs: Number.isFinite(tts.timeoutMs) ? Math.min(120_000, Math.max(1000, tts.timeoutMs)) : 30_000,
  }
  if (tts.provider === 'openai-compatible' && !ttsBaseUrl) {
    // eslint-disable-next-line no-console
    console.warn('[dsh-voice] tts.baseUrl is empty; using the free Edge provider')
  }
  // A voice saved from the settings tab wins only for a real custom provider;
  // on Edge it is dormant so a later profile/provider change can use it.
  if (config.tts.provider === 'openai-compatible' && savedTtsVoice !== undefined) {
    config.tts.voice = savedTtsVoice
  }
  const providers = buildProviders(config.tts)
  const queue = new TtsQueue({
    // Edge slot always holds the Edge voice. Custom providers get their own
    // `providerVoice`; keeping them separate makes Edge fallback usable again.
    voice: config.voice,
    voiceEn: config.voiceEn,
    prosody: { rate: initialRate, volume: initialVolume },
    singleVoice: config.voiceMode === 'single',
    provider: providers,
    providerVoice: config.tts.provider === 'openai-compatible' ? config.tts.voice : '',
  })
  /** Last voice applied to the queue; avoids reopening the socket on no-op. */
  let queueVoice = config.voice
  const unsubscribe = queue.subscribe((frame) => {
    for (const send of clients) {
      try {
        send(frame)
      } catch {
        // dead socket: the close handler removes it
      }
    }
  })
  ctx.effect(() => unsubscribe)

  // --- llm/stream lossless tap: segment and enqueue, never block the model. ---
  /**
   * Request objects already tapped (belt only: never tap one object twice).
   *
   * Wrapper routes such as @liustack/modlens' vision route do not reuse the
   * request object: they forward it as `{ ...options, provider: upstream,
   * via: wrapperId }` and re-enter the whole `llm/stream` waterfall. That
   * inner hop yields the identical reply this outer hop already speaks, so it
   * must pass through untouched — see the `via` guard below.
   */
  const tappedOptions = new WeakSet<GenerateOptions>()
  /** Last request identity per session; twin dispatches of one turn land here. */
  const recentRequests = new Map<string, { key: string; at: number }>()
  const REQUEST_DEDUPE_MS = 2_000
  ctx.on('llm/stream', (options: GenerateOptions, next): AsyncIterable<StreamChunk> => {
    const sessionId = options.sessionId
    if (!config.enabled || sessionId === undefined) return next()
    // Auxiliary model calls (session title, context compaction, auto-review)
    // are not the assistant's reply; reading them aloud is pure noise.
    if (options.purpose !== undefined) return next()
    // A wrapper route re-dispatches the request with its own id in `via`;
    // that inner hop repeats the reply the outer hop already speaks.
    if (forwardedVia(options) !== undefined) return next()
    const requestKey = requestTapKey(options)
    if (requestKey !== undefined) {
      const now = Date.now()
      const previous = recentRequests.get(sessionId)
      if (previous && previous.key === requestKey && now - previous.at < REQUEST_DEDUPE_MS) return next()
      recentRequests.set(sessionId, { key: requestKey, at: now })
    }
    if (tappedOptions.has(options)) return next()
    tappedOptions.add(options)
    // Manual reply mode: the host stays silent; the client replays a chosen
    // message through /speak instead.
    if ((config.reply?.mode ?? 'auto') === 'manual') return next()
    return tapStream(sessionId, next(), queue, speech, config.brief)
  })

  // --- HTTP surface: SSE stream, cancel, and the wiring ping. ---
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: `${base}/stream`,
      handler: (req, res: ServerResponse) => {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
        })
        res.write('retry: 3000\n\n')
        const send = (frame: VoiceFrame): void => {
          res.write(`event: audio\ndata: ${JSON.stringify(frame)}\n\n`)
        }
        clients.add(send)
        // Opening the voice socket at app connect hides the first-sentence
        // handshake; a failure is retried when the first sentence arrives.
        queue.prewarm('zh')
        const heartbeat = setInterval(() => {
          res.write(': hb\n')
        }, 25000)
        const cleanup = (): void => {
          clearInterval(heartbeat)
          clients.delete(send)
        }
        req.on('close', cleanup)
        res.on('close', cleanup)
      },
    }),
  )

  // Replay one assistant message on demand (manual reply mode / per-message
  // play icon). The text arrives from the client, is cleaned with the same
  // speech rules as auto playback, then goes through the session queue.
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: `${base}/speak`,
      handler: (req, res) => {
        let body = ''
        req.on('data', (c) => {
          body += c
        })
        req.on('end', async () => {
          let sessionId = ''
          let text = ''
          let raw = ''
          try {
            const parsed = JSON.parse(body || '{}') as { sessionId?: unknown; text?: unknown; raw?: unknown }
            if (typeof parsed.sessionId === 'string') sessionId = parsed.sessionId
            if (typeof parsed.text === 'string') text = parsed.text
            if (typeof parsed.raw === 'string') raw = parsed.raw
          } catch {
            // malformed body: answer 400 below
          }
          if (sessionId === '' || text === '') {
            res.statusCode = 400
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ error: 'sessionId and text are required' }))
            return
          }
          try {
            const source = (raw || text).slice(0, 20_000)
            const speechText = await resolveBriefSpeech({
              sessionId,
              rawSource: raw || text,
              captionSource: source,
              speech,
              brief: config.brief,
            })
            if (speechText) {
              const { sentences, tail } = splitSentences(speechText)
              for (const piece of [...sentences, tail]) {
                const t = piece.trim()
                if (t) queue.enqueue(sessionId, t)
              }
            }
            res.statusCode = 200
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ ok: true, source: speech.mode === 'brief' ? (config.brief?.source ?? 'external') : 'read' }))
          } catch (error) {
            res.statusCode = 500
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ error: String((error as Error)?.message ?? error) }))
          }
        })
      },
    }),
  )

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: `${base}/cancel`,
      handler: (req, res) => {
        let body = ''
        req.on('data', (c) => {
          body += c
        })
        req.on('end', () => {
          let sessionId: string | undefined
          try {
            sessionId = JSON.parse(body || '{}').sessionId
          } catch {
            // ignore malformed body
          }
          if (sessionId) queue.cancel(sessionId)
          res.statusCode = 200
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ ok: true }))
        })
      },
    }),
  )

  // Runtime voice/rate/volume settings from the plugin settings tab. They are
  // applied immediately and persisted host-side; clients never keep a copy to
  // replay, so two devices cannot overwrite each other's settings on connect.
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: `${base}/settings`,
      handler: (req, res: ServerResponse) => {
        let body = ''
        req.on('data', (c) => { body += c })
        req.on('end', () => {
          try {
            const patch = JSON.parse(body || '{}') as Record<string, unknown>
            // Voice is host-owned. A client may switch it explicitly, but
            // cannot reintroduce a second English voice or auto mode.
            const voice = typeof patch.voice === 'string' && (VOICE_IDS as readonly string[]).includes(patch.voice)
              ? patch.voice
              : config.voice
            const voiceEn = config.voiceEn
            // Only a real custom provider consumes a provider voice. Ignoring
            // it on Edge keeps the profile's dormant custom voice intact for a
            // later provider switch instead of overwriting it with an Edge ID.
            const ttsVoice = typeof patch.ttsVoice === 'string'
              ? normalizeTtsVoice(patch.ttsVoice)
              : undefined
            if (config.tts.provider === 'openai-compatible' && ttsVoice !== undefined) {
              config.tts.voice = ttsVoice
              savedTtsVoice = ttsVoice
              queue.updateProviderVoice(ttsVoice)
            }
            const rate = typeof patch.rate === 'number' ? clampRate(patch.rate) : config.rate
            const volume = typeof patch.volume === 'number' ? clampVolume(patch.volume) : config.volume
            if (typeof patch.autoRead === 'boolean') {
              config.reply = { mode: patch.autoRead ? 'auto' : 'manual' }
            }
            if (patch.mode === 'brief' || patch.mode === 'read') {
              speech.mode = patch.mode
            }
            config.rate = rate
            config.volume = volume
            if (voice !== queueVoice) {
              queueVoice = voice
              queue.updateVoices(voice, voiceEn)
              config.voice = voice
            }
            // TTS backend stays profile-owned; the settings tab no longer
            // switches models per browser.
            queue.updateProsody({ rate, volume })
            const persisted: HostSpeechSettings = {
              voice,
              rate,
              volume,
              autoRead: config.reply.mode === 'auto',
              mode: speech.mode ?? 'brief',
              ...(savedTtsVoice === undefined ? {} : { ttsVoice: savedTtsVoice }),
            }
            let persistedOk = true
            try {
              settingsStore.save(persisted)
            } catch (error) {
              persistedOk = false
              // A read-only profile must not make the UI unusable; the value
              // stays live for this run and the failure is visible in the log.
              // eslint-disable-next-line no-console
              console.warn(`[dsh-voice] could not persist speech settings to ${settingsStore.file}: ${String(error)}`)
            }
            res.statusCode = 200
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({
              ok: true,
              persisted: persistedOk,
              settings: {
                voice,
                voiceEn,
                voiceMode: config.voiceMode,
                tts: { ...config.tts },
                rate,
                volume,
                autoRead: config.reply.mode === 'auto',
                english: speech.english,
                mode: speech.mode ?? 'brief',
              },
            }))
          } catch {
            res.statusCode = 400
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ ok: false, error: 'invalid json' }))
          }
        })
      },
    }),
  )

  const configHandler = (_req: unknown, res: ServerResponse): void => {
    res.statusCode = 200
    res.setHeader('content-type', 'application/json')
    // Always report the normalized base so the client can build its URLs.
    res.end(JSON.stringify({
      asr: config.asr,
      reply: config.reply ?? { mode: 'auto' },
      speech: { ...speech },
      brief: { ...config.brief },
      tts: { ...config.tts },
      voice: config.voice,
      voiceEn: config.voiceEn,
      voiceMode: config.voiceMode,
      rate: config.rate,
      volume: config.volume,
      basePath: base,
    }))
  }
  // Serve /config on the configured base AND on the fixed bootstrap path,
  // so a client that does not know a custom basePath can still discover it.
  for (const prefix of new Set([base, BOOTSTRAP_BASE])) {
    ctx.effect(() =>
      ctx.webServer.register({
        kind: 'exact',
        path: `${prefix}/config`,
        handler: configHandler,
      }),
    )
  }

  // --- SenseVoice ASR (host-side, via sherpa-onnx). ---
  // The browser records + segments audio and POSTs raw little-endian f32
  // PCM (16 kHz); we run SenseVoice locally. Model files live in cacheDir
  // (filled by the /hf cache-through proxy on first use, or prefetch).
  let recognizer: SherpaRecognizer | null = null
  const getRecognizer = (): SherpaRecognizer => {
    if (recognizer) return recognizer
    const repo = join(config.cacheDir, config.asr.model, 'resolve', 'main')
    recognizer = createOfflineRecognizer({
      modelConfig: {
        senseVoice: {
          model: join(repo, 'model.int8.onnx'),
          language: config.asr.language,
          useInverseTextNormalization: config.asr.useItn ? 1 : 0,
        },
        tokens: join(repo, 'tokens.txt'),
        numThreads: 4,
        debug: 0,
        provider: 'cpu',
      },
      decodingMethod: 'greedy_search',
    })
    return recognizer
  }

  // Incremental ASR: a live-caption session accumulates a sliding window of
  // audio (bounded below) instead of re-decoding the whole hold each time.
  // SenseVoice is a non-streaming model, but decoding a fixed-size tail costs
  // a bounded amount per interim pass, so preview latency stops growing with
  // hold length.
  const PARTIAL_WINDOW_S = 8
  const PARTIAL_WINDOW_SAMPLES = PARTIAL_WINDOW_S * 16000
  const asrSessions = new Map<string, Float32Array>()
  // Retire sessions older than this; interims are best-effort previews.
  const SESSION_TTL_MS = 60_000
  const asrSessionTouch = new Map<string, number>()
  const touchSession = (id: string): void => {
    asrSessionTouch.set(id, Date.now())
  }
  const sessionSweeper = setInterval(() => {
    const now = Date.now()
    for (const [id, last] of asrSessionTouch) {
      if (now - last > SESSION_TTL_MS) {
        asrSessions.delete(id)
        asrSessionTouch.delete(id)
      }
    }
  }, 30_000)
  sessionSweeper.unref()

  const decodeSamples = (samples: Float32Array): string => {
    const rec = getRecognizer()
    const stream = rec.createStream()
    stream.acceptWaveform(16000, samples)
    rec.decode(stream)
    const text = rec.getResult(stream).text
    stream.free()
    return text
  }

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: `${base}/asr`,
      handler: (req, res) => {
        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
          let buf = Buffer.concat(chunks)
          // The desktop shell's custom scheme rejects binary request bodies on
          // some routes, so the client may post `{ pcm: base64 }` instead of
          // raw little-endian f32 bytes. Both encodings are accepted.
          // Test doubles and synthetic requests may omit headers entirely.
          const headers = req.headers ?? {}
          const contentType = String(headers['content-type'] ?? '')
          if (contentType.includes('application/json')) {
            try {
              const parsed = JSON.parse(buf.toString('utf8') || '{}') as { pcm?: unknown }
              if (typeof parsed.pcm !== 'string') throw new Error('missing pcm')
              buf = Buffer.from(parsed.pcm, 'base64')
            } catch (error) {
              res.statusCode = 400
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify({ error: String(error) }))
              return
            }
          }
          res.setHeader('content-type', 'application/json')
          if (buf.length % 4 !== 0 || buf.length === 0) {
            res.statusCode = 400
            res.end(JSON.stringify({ error: 'invalid pcm payload' }))
            return
          }
          const delta = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4)
          const session = String(headers['x-dsh-session'] ?? '')
          try {
            let text: string
            if (session !== '') {
              // Incremental interim: append the delta to the session window.
              const prev = asrSessions.get(session) ?? new Float32Array(0)
              const merged = new Float32Array(prev.length + delta.length)
              merged.set(prev, 0)
              merged.set(delta, prev.length)
              // Keep only the tail of the window: enough context for a
              // coherent caption, fixed cost per pass.
              if (merged.length > PARTIAL_WINDOW_SAMPLES) {
                text = decodeSamples(merged.subarray(merged.length - PARTIAL_WINDOW_SAMPLES))
              } else {
                text = decodeSamples(merged)
              }
              asrSessions.set(session, merged)
              touchSession(session)
            } else {
              // Final transcription: decode exactly what was sent.
              text = decodeSamples(delta)
            }
            res.statusCode = 200
            res.end(JSON.stringify({ text }))
          } catch (error) {
            res.statusCode = 500
            res.end(JSON.stringify({ error: String(error) }))
          }
        })
      },
    }),
  )

  // --- HuggingFace model proxy with on-disk cache. ---
  // Browsers fetch whisper models cross-origin, but hf-mirror.com (and
  // huggingface.co on some routes) do not send CORS headers on every
  // response path (HTTP/3 edge nodes, 307 redirect targets). Proxying
  // through the host keeps every model download same-origin, which also
  // makes the CN mirror work out of the box.
  //
  // The proxy also acts as a cache-through: complete upstream responses are
  // mirrored into cacheDir (mirroring the HF repo path layout), so after one
  // prefetch pass the browser loads weights straight from local disk.
  const inflight = new Map<string, Promise<void>>()
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: `${base}/hf`,
      handler: (req, res) => {
        const suffix = req.url!.slice(`${base}/hf`.length)
        const rel = decodeURIComponent(suffix.split('?')[0])
          .split('/')
          .filter((s) => s && s !== '.' && s !== '..')
        if (rel.length === 0) {
          res.statusCode = 400
          res.end('bad path')
          return
        }
        const localPath = join(config.cacheDir, ...rel)
        const upstreamUrl = config.asr.modelHost.replace(/\/+$/, '') + suffix
        void serveModel(localPath, upstreamUrl, req.headers, res, inflight)
      },
    }),
  )

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: base,
      handler: (_req, res) => {
        res.statusCode = 200
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ ok: true, name: 'dsh-voice', enabled: config.enabled }))
      },
    }),
  )

  // --- teardown: release the recognizer, the TTS socket and the sweep timer.
  // A plugin reload would otherwise retain a whole SenseVoice model (hundreds
  // of MB) and an Edge TTS WebSocket per generation.
  ctx.effect(() => () => {
    clearInterval(sessionSweeper)
    recognizer?.free()
    recognizer = null
    void queue.close().catch(() => undefined)
  })
}

/**
 * Lossless passthrough tap: every chunk is yielded unchanged; text deltas
 * additionally feed the session's sentence segmenter and TTS queue.
 */
const MODEL_MIME: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.onnx': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
}

/**
 * Cache-through model server: local hit (with byte-range support) first,
 * otherwise fetch upstream, forward the body, and mirror complete
 * (non-range) 200 responses — or a verified resume — into the on-disk cache.
 */
async function serveModel(
  localPath: string,
  upstreamUrl: string,
  headers: IncomingHttpHeaders,
  res: ServerResponse,
  inflight: Map<string, Promise<void>>,
): Promise<void> {
  const st = await stat(localPath).catch(() => null)
  if (st?.isFile()) {
    serveLocal(localPath, st, headers, res)
    return
  }
  // Resume a partially cached download: ask the upstream for the tail of
  // the file and append it to the .part temp file.
  const partPath = `${localPath}.part`
  const partSt = await stat(partPath).catch(() => null)
  const upstreamHeaders: Record<string, string> = {}
  if (headers.range) upstreamHeaders.range = headers.range
  else if (partSt?.size) upstreamHeaders.range = `bytes=${partSt.size}-`
  let up: Response
  try {
    up = await fetch(upstreamUrl, { headers: upstreamHeaders })
  } catch (error) {
    res.statusCode = 502
    res.end(`upstream fetch failed: ${String(error)}`)
    return
  }
  if (up.status === 416 && partSt?.size) {
    // The .part file already holds the full object (a previous rename
    // failed): promote it and serve from disk.
    await rename(partPath, localPath).catch(() => undefined)
    const st2 = await stat(localPath).catch(() => null)
    if (st2?.isFile()) {
      serveLocal(localPath, st2, headers, res)
      return
    }
  }
  // Append to a partial file ONLY when the upstream honoured exactly the
  // resume offset we asked for. Some mirror edge nodes ignore Range and answer
  // 200 with the whole body; appending that to a .part file produces a corrupt
  // model whose failure only surfaces much later, at load time.
  const resumeFrom = partSt?.size ?? 0
  const contentRange = up.headers.get('content-range')
  const rangeStart = contentRange === null ? NaN : Number(/^bytes (\d+)-/.exec(contentRange)?.[1] ?? NaN)
  const appending = up.status === 206 && resumeFrom > 0 && rangeStart === resumeFrom

  res.statusCode = up.status
  const pass = (name: string): void => {
    const value = up.headers.get(name)
    if (value) res.setHeader(name, value)
  }
  pass('content-type')
  pass('content-range')
  pass('accept-ranges')
  pass('etag')
  // content-length is only trustworthy for non-encoded bodies; fetch()
  // transparently decodes gzip, which would desync the header from bytes.
  if (!up.headers.get('content-encoding')) pass('content-length')
  if (!up.body) {
    res.end()
    return
  }
  const body = Readable.fromWeb(up.body as never)
  // A 206 is only cacheable when it is a verified resume of our own .part
  // file; an unverifiable partial response is streamed but never written.
  const cacheable = (up.status === 200 || appending) && !headers.range && !inflight.has(localPath)
  if (!cacheable) {
    body.pipe(res)
    return
  }
  // Mirror the complete body to disk while streaming it to the client.
  // A PassThrough tee handles backpressure on both sinks; if the client
  // aborts mid-download, the pipe to `res` unpipes and the cache keeps
  // filling from upstream.
  try {
    await mkdir(dirname(localPath), { recursive: true })
  } catch {
    body.pipe(res)
    return
  }
  // Resume appends; anything else starts the temp file over so a mirror that
  // ignored Range cannot leave half of a duplicate object behind.
  const sink = createWriteStream(partPath, appending ? { flags: 'a' } : {})
  const tee = new PassThrough()
  tee.pipe(res)
  tee.pipe(sink)
  body.pipe(tee)
  body.on('error', (error) => tee.destroy(error))
  tee.on('error', () => sink.destroy())
  const done = new Promise<void>((resolve) => {
    sink.on('finish', () => {
      void rename(partPath, localPath)
        .catch(() => unlink(partPath).catch(() => undefined))
        .finally(resolve)
    })
    sink.on('error', () => {
      void unlink(partPath).catch(() => undefined)
      resolve()
    })
  })
  inflight.set(localPath, done)
  await done
  inflight.delete(localPath)
}

/** Serve a cached file, honoring HTTP byte ranges for onnxruntime-web. */
function serveLocal(
  filePath: string,
  st: { size: number },
  headers: IncomingHttpHeaders,
  res: ServerResponse,
): void {
  const type = MODEL_MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
  res.setHeader('content-type', type)
  res.setHeader('accept-ranges', 'bytes')
  const range = /^bytes=(\d*)-(\d*)$/.exec(headers.range ?? '')
  if (range) {
    const start = range[1] ? parseInt(range[1], 10) : 0
    const end = range[2] ? Math.min(parseInt(range[2], 10), st.size - 1) : st.size - 1
    if (start > end || start >= st.size) {
      res.statusCode = 416
      res.setHeader('content-range', `bytes */${st.size}`)
      res.end()
      return
    }
    res.statusCode = 206
    res.setHeader('content-length', String(end - start + 1))
    res.setHeader('content-range', `bytes ${start}-${end}/${st.size}`)
    createReadStream(filePath, { start, end }).pipe(res)
    return
  }
  res.statusCode = 200
  res.setHeader('content-length', String(st.size))
  createReadStream(filePath).pipe(res)
}

/**
 * Wrapper routes (modlens' vision route, for one) re-dispatch the same request
 * with the wrapper's id in `via`. The field is not part of GenerateOptions
 * yet, so it is read structurally.
 */
function forwardedVia(options: GenerateOptions): string | undefined {
  const via = (options as { via?: unknown }).via
  return typeof via === 'string' && via.length > 0 ? via : undefined
}

/**
 * Identity of one agent request, independent of the options object instance.
 *
 * DSH can dispatch the same turn twice (checkpoint retry / mirror stream),
 * producing two options objects with identical `messages`. The last message
 * id distinguishes that duplicate from a genuinely new user turn, whose last
 * message is a fresh id. Only ids are compared: hashing the whole history on
 * every stream would cost more than the duplicate audio it saves.
 */
function requestTapKey(options: GenerateOptions): string | undefined {
  const messages = (options as { messages?: Array<{ id?: unknown; role?: unknown }> }).messages
  if (!Array.isArray(messages) || messages.length === 0) return undefined
  const last = messages[messages.length - 1]
  const id = last?.id
  if (typeof id !== 'string' || id.length === 0) return undefined
  return `${messages.length}:${id}:${typeof last?.role === 'string' ? last.role : ''}`
}

/**
 * Turn one completed reply into the text to speak, without ever re-summarizing
 * an external VoiceBrief. In brief mode the content decision belongs to
 * dsh-brief; this function only transports and normalizes it.
 */
export async function resolveBriefSpeech({
  sessionId,
  rawSource,
  captionSource,
  speech,
  brief,
}: {
  sessionId: string
  rawSource: string
  captionSource: string
  speech: Required<SpeechOptions>
  brief?: BriefRuntimeConfig
}): Promise<string> {
  if ((speech.mode ?? 'read') !== 'brief') {
    return speechForReply(captionSource, speech).trim()
  }
  const runtime = brief ?? {
    source: 'embedded' as const,
    dir: join(os.homedir(), '.dsh', 'voice-briefs'),
    timeoutMs: 0,
    onMissing: 'read' as const,
  }
  if (runtime.source === 'embedded') {
    return buildVoiceBrief(captionSource).trim()
  }
  const found = await readBriefWhenReady({
    sessionId,
    sourceHash: sourceHash(rawSource),
    root: runtime.dir,
    timeoutMs: runtime.timeoutMs,
    intervalMs: 20,
  })
  if (found?.say) {
    const say = speech.clean === false ? found.say : cleanForSpeech(found.say)
    return say.trim()
  }
  // A missing brief must not silently swallow the turn. Reading the cleaned
  // reply is the honest fallback; `skip` is available for callers that prefer
  // silence over a long read.
  if (runtime.onMissing === 'skip') return ''
  return speechForReply(captionSource, { ...speech, mode: 'read' }).trim()
}

export async function* tapStream(
  sessionId: string,
  inner: AsyncIterable<StreamChunk>,
  queue: TtsQueue,
  speech: SpeechOptions,
  brief?: BriefRuntimeConfig,
): AsyncIterable<StreamChunk> {
  // Two reply modes share one tap:
  // - brief: hold the full reply, then speak one short human summary;
  // - read: stream the cleaned reply sentence by sentence.
  const briefMode = (speech.mode ?? 'read') === 'brief'
  const segmenter = new SentenceSegmenter()
  const shaper = new SpeechStreamShaper()
  let briefSource = ''
  let rawSource = ''
  let completed = false
  let finishReason: unknown = null
  // Deltas still go through the speech cleaner: reading raw text aloud would
  // pronounce Markdown markers, URLs and code fences literally.
  const speakPiece = (piece: string): void => {
    const t = speechForReply(piece, speech).trim()
    if (t) queue.enqueue(sessionId, t)
  }
  /** Finish the current line/sentence at a block boundary, in order. */
  const flushText = (): void => {
    const tail = shaper.flush()
    if (tail) for (const s of segmenter.feed(tail)) speakPiece(s)
    for (const s of segmenter.flush()) speakPiece(s)
  }
  try {
    for await (const chunk of inner) {
      if (chunk.type === 'text-delta' && chunk.text) {
        if (briefMode) {
          briefSource += chunk.text
          rawSource += chunk.text
        } else {
          for (const s of segmenter.feed(shaper.feed(chunk.text))) speakPiece(s)
        }
      }
      if (chunk.type === 'block-end') {
        const blockType = (chunk.block as { type?: string; kind?: string }).type
          ?? (chunk.block as { kind?: string }).kind
        if (briefMode) {
          // Keep the authored caption in the brief source; the screen still
          // renders the visual block itself.
          const caption = visualCaption(chunk.block)
          if (caption) briefSource += `\n${caption}\n`
        } else if (blockType === 'text') {
          flushText()
        } else {
          // A visual block is never read itself; its authored caption is the
          // only speech. Flush preceding text first so auto playback and a
          // manual replay speak the same sequence.
          const caption = visualCaption(chunk.block)
          if (caption) {
            flushText()
            speakPiece(caption)
            // The visual already supplied its caption. If DSH follows it with
            // a visible “图片说明：…” / “表格说明：…” text block, drop that duplicate.
            shaper.suppressNextCaption()
          }
        }
      }
      if (chunk.type === 'finish') finishReason = chunk.reason
      yield chunk
    }
    completed = true
  } finally {
    // Only a turn that actually completed may flush its trailing buffer.
    // A barge-in aborts the turn (the half-sentence is what the user
    // interrupted), and a stream that throws has no known ending either —
    // speaking the fragment would invent the rest of the sentence.
    const aborted =
      finishReason !== null &&
      typeof finishReason === 'object' &&
      (finishReason as { kind?: unknown }).kind === 'aborted'
    if (completed && !aborted) {
      if (briefMode) {
        const briefText = await resolveBriefSpeech({
          sessionId,
          rawSource,
          captionSource: briefSource,
          speech: { clean: true, english: 'read', mode: 'brief', ...speech },
          brief,
        })
        if (briefText) queue.enqueue(sessionId, briefText, `brief:${sourceHash(rawSource)}`)
      } else {
        flushText()
      }
    }
  }
}
