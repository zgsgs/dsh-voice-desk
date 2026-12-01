import * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { IconMicrophoneOutlineRegular, IconStopFillRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { clearSpokenHighlight, highlightSpokenText, normalizeForMatch, resetSpokenCursor } from './highlight.ts'
import {
  applyHighlightTheme,
  highlightSettings,
  resetHighlight,
  setHighlightColor,
  setHighlightMode,
  setHighlightOpacity,
  setHighlightTextColor,
  subscribeHighlight,
  type HighlightSettings,
} from './highlight-settings.ts'
import { assistantRawText, assistantText } from './message-text.ts'
import {
  createAsrEngine,
  type AsrConfig,
  type AsrEngine,
  type AsrState,
  type EchoReference,
} from './asr.ts'

/**
 * dsh-voice client half: voice playback surface + microphone input.
 *
 * Playback has no chrome of its own: the sentence being read is painted onto
 * the reply through the CSS Custom Highlight API, so the composer keeps only
 * the mic and call buttons.
 */

interface VoiceFrame {
  sessionId: string
  seq: number
  text: string
  audio: string
}

export interface VoicePanelActions {
  connect(): void
  disconnect(): void
  skip(): void
  /** Stop every queued/current sentence without closing the SSE stream. */
  cancelAll?(): void
  subscribe(fn: (s: AudioState) => void): () => void
}

export interface VoiceControl {
  action: 'cancel'
  sessionId?: string
  all?: boolean
}

export interface AudioState {
  connected: boolean
  playing: boolean
  caption: string | null
  /** Session that produced the frame being played (null when idle). */
  sessionId: string | null
}

interface HostConfig {
  asr: AsrConfig & {
    /** Keyboard press-to-talk key (KeyboardEvent.key); '' disables it. */
    hotkey?: string
    /** Hands-free loop: reopen the mic after a reply finishes playing. */
    callMode?: boolean
  }
  /** auto: every reply is spoken; manual: only the per-message play icon. */
  reply?: { mode: 'auto' | 'manual' }
  speech?: { english?: 'read' | 'skip' }
  voice?: string
  voiceEn?: string
  voiceMode?: 'single' | 'auto'
  tts?: {
    provider?: 'edge' | 'openai-compatible'
    baseUrl?: string
    apiKeyEnv?: string
    model?: string
    voice?: string
    fallback?: 'none' | 'edge'
  }
  rate?: number
  volume?: number
  /** External plugins currently registered with the host speech service. */
  sources?: VoiceSourceInfo[]
  basePath: string
}

export interface VoiceSourceInfo {
  id: string
  name: string
  version?: string
  enabled: boolean
}

let cachedConfig: HostConfig | null = null

/* --- runtime speech settings ------------------------------------------------
 * Voice, rate, volume, auto-read and English policy are host settings. Every
 * client reads them from `/config` and writes changes through
 * `/settings`; no browser keeps a copy, so two devices cannot overwrite each
 * other's values on connect or after a restart.
 */
export interface VoiceOption {
  id: string
  label: string
}
/** Only voices that read both Chinese and English are offered. */
export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'zh-CN-XiaoxiaoNeural', label: '晓晓 · 女声' },
  { id: 'zh-CN-XiaoyiNeural', label: '晓伊 · 女声' },
  { id: 'zh-CN-YunxiNeural', label: '云希 · 男声' },
  { id: 'zh-CN-YunjianNeural', label: '云健 · 男声' },
]
export const DEFAULT_VOICE = 'zh-CN-XiaoxiaoNeural'
/** All remaining options can read mixed replies; the accent note is honest. */
export const VOICE_CAPABILITY_HINT = '所有音色都支持中英混排；英文会带中文口音，但句间更连贯。'
const VOICE_IDS = new Set(VOICE_OPTIONS.map((v) => v.id))

export interface SpeechSettings {
  voice: string
  rate: number
  volume: number
  autoRead: boolean
}
/** Provider-owned backend plus the custom voice the user can edit. */
export interface HostTtsInfo {
  provider: 'edge' | 'openai-compatible'
  model: string
  voice: string
  fallback: 'none' | 'edge'
}
export function ttsInfoFromHost(c: HostConfig): HostTtsInfo {
  return {
    provider: c.tts?.provider === 'openai-compatible' ? 'openai-compatible' : 'edge',
    model: typeof c.tts?.model === 'string' && c.tts.model.trim() ? c.tts.model.trim() : 'tts-1',
    voice: typeof c.tts?.voice === 'string' ? c.tts.voice.trim() : '',
    fallback: c.tts?.fallback === 'none' ? 'none' : 'edge',
  }
}
function normalizeProviderVoice(value: string): string {
  return value.replace(/\s+/gu, ' ').trim().slice(0, 120)
}
export type TtsVoiceSaveResult = 'saved' | 'applied' | 'failed'
/** Persist a custom-provider voice through the host settings endpoint. */
export async function setProviderVoice(voice: string): Promise<TtsVoiceSaveResult> {
  try {
    const res = await fetch(apiUrl('/settings'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ttsVoice: normalizeProviderVoice(voice) }),
    })
    if (!res.ok) return 'failed'
    const data = await res.json() as { ok?: boolean; persisted?: boolean }
    if (data?.ok !== true) return 'failed'
    return data.persisted === false ? 'applied' : 'saved'
  } catch {
    return 'failed'
  }
}
export const DEFAULT_SPEECH: SpeechSettings = {
  voice: DEFAULT_VOICE,
  rate: 1,
  volume: 100,
  autoRead: true,
}
let speechOverride: SpeechSettings | null = null
const speechListeners = new Set<() => void>()

function clampSpeech(
  patch: Partial<SpeechSettings>,
  base: SpeechSettings = speechOverride ?? DEFAULT_SPEECH,
): SpeechSettings {
  return {
    voice: typeof patch.voice === 'string' && VOICE_IDS.has(patch.voice) ? patch.voice : base.voice,
    rate: typeof patch.rate === 'number'
      ? Math.min(1.3, Math.max(0.7, patch.rate))
      : base.rate,
    volume: typeof patch.volume === 'number'
      ? Math.min(100, Math.max(30, Math.round(patch.volume)))
      : base.volume,
    autoRead: typeof patch.autoRead === 'boolean' ? patch.autoRead : base.autoRead,
  }
}

export function speechSettings(): SpeechSettings {
  return speechOverride === null ? { ...DEFAULT_SPEECH } : speechOverride
}

export function setSpeechSetting(patch: Partial<SpeechSettings>): void {
  speechOverride = clampSpeech(patch)
  for (const fn of speechListeners) fn()
  scheduleSpeechPush()
}

/** Switch the host-owned voice. Never persisted in this browser. */
export function setVoice(voice: string): boolean {
  if (!VOICE_IDS.has(voice)) return false
  speechOverride = { ...speechSettings(), voice }
  for (const fn of speechListeners) fn()
  void fetch(apiUrl('/settings'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ voice }),
  }).catch(() => undefined)
  return true
}

export function subscribeSpeech(fn: () => void): () => void {
  speechListeners.add(fn)
  return () => speechListeners.delete(fn)
}

export function __resetSpeechCache(): void {
  speechOverride = null
  if (speechPushTimer !== null) {
    clearTimeout(speechPushTimer)
    speechPushTimer = null
  }
  for (const fn of speechListeners) fn()
}

/** Host /config values -> settings shape; missing fields keep defaults. */
export function speechFromHost(c: HostConfig): SpeechSettings {
  return clampSpeech({
    voice: c.voice,
    rate: c.rate,
    volume: c.volume,
    autoRead: c.reply?.mode !== 'manual',
  })
}

/** Adopt the host's values; no browser-side copy is created. */
export function adoptHostSpeech(c: HostConfig): void {
  speechOverride = speechFromHost(c)
  for (const fn of speechListeners) fn()
}

let speechPushTimer: ReturnType<typeof setTimeout> | null = null

/** Debounced push: sliders fire many changes, one POST is enough. */
function scheduleSpeechPush(): void {
  if (speechPushTimer !== null) clearTimeout(speechPushTimer)
  speechPushTimer = setTimeout(() => {
    speechPushTimer = null
    const { voice: _voice, ...body } = speechSettings()
    void fetch(apiUrl('/settings'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => undefined)
  }, 250)
}

/* --- composer shortcuts ---------------------------------------------------
 * Two gestures, both rebindable in the settings tab. Kept in localStorage
 * rather than host config so a rebind takes effect without a restart:
 *   hold:   hold to record, release to send (default Space)
 *   toggle: press once to listen, again to stop (default Control)
 * They are scoped to the composer, so ordinary typing elsewhere is untouched.
 */
export interface ShortcutSettings { hold: string; toggle: string }
export const DEFAULT_SHORTCUTS: ShortcutSettings = { hold: ' ', toggle: 'Control' }

const SHORTCUTS_KEY = 'dsh-voice:shortcuts'
let shortcutOverride: ShortcutSettings | null = null
const shortcutListeners = new Set<() => void>()

function validShortcut(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

export function shortcutSettings(): ShortcutSettings {
  if (shortcutOverride !== null) return shortcutOverride
  try {
    const raw = localStorage.getItem(SHORTCUTS_KEY)
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<ShortcutSettings>
      if (validShortcut(parsed.hold) && validShortcut(parsed.toggle) && parsed.hold !== parsed.toggle) {
        return { hold: parsed.hold, toggle: parsed.toggle }
      }
    }
  } catch {
    // Corrupt JSON / storage disabled: fall through to the defaults.
  }
  return { ...DEFAULT_SHORTCUTS }
}

export function subscribeShortcuts(fn: () => void): () => void {
  shortcutListeners.add(fn)
  return () => shortcutListeners.delete(fn)
}

function emitShortcuts(): void {
  for (const fn of shortcutListeners) fn()
}

/** Returns false when the key is already used by the other gesture. */
export function setShortcut(action: keyof ShortcutSettings, key: string): boolean {
  if (!validShortcut(key)) return false
  const current = shortcutSettings()
  const other = action === 'hold' ? current.toggle : current.hold
  if (key === other) return false
  shortcutOverride = { ...current, [action]: key }
  try { localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(shortcutOverride)) } catch { /* storage off */ }
  emitShortcuts()
  return true
}

export function resetShortcut(action: keyof ShortcutSettings): boolean {
  return setShortcut(action, DEFAULT_SHORTCUTS[action])
}

/** Test hook: drop the module cache so localStorage is the only source. */
export function __resetShortcutCache(): void {
  shortcutOverride = null
  emitShortcuts()
}

/**
 * Fixed config bootstrap path.
 *
 * Every other route lives under the host's `basePath`, which the client
 * cannot know in advance — so `/config` is always served here and the
 * response tells us where `/stream`, `/asr` and `/cancel` actually are.
 */
const BOOTSTRAP_BASE = '/dsh-voice-api'
let apiBase = BOOTSTRAP_BASE
let configPromise: Promise<HostConfig> | null = null

/** Absolute-in-origin URL for a host route under the discovered base. */
function apiUrl(path: string): string {
  return `${apiBase}${path}`
}

/** Load (and cache) the host config; the base path comes from it. */
function loadConfig(): Promise<HostConfig> {
  if (configPromise === null) {
    configPromise = fetch(`${BOOTSTRAP_BASE}/config`)
      .then((r) => {
        if (!r.ok) throw new Error(`config http ${r.status}`)
        return r.json() as Promise<HostConfig>
      })
      .then((c) => {
        const base = typeof c.basePath === 'string' ? c.basePath.replace(/\/+$/, '') : ''
        if (base) apiBase = base
        cachedConfig = c
        return c
      })
      .catch((error: unknown) => {
        // Do not cache a failure: a later mount may retry.
        configPromise = null
        throw error
      })
  }
  return configPromise
}

/**
 * Test seam: forget the cached config so the next call refetches.
 *
 * Not part of the plugin surface — the component tests swap the host config
 * between cases and need the per-page cache to start clean.
 */
/** Drop replay de-duplication so an immediate manual replay is not swallowed. */
export function __clearFrameClaims(): void {
  claimedFrames.clear()
}

export function __resetVoiceConfigCache(): void {
  configPromise = null
  cachedConfig = null
  apiBase = BOOTSTRAP_BASE
}

export const inject = ['slots', 'sessions', 'uiConversation']

export function apply(ctx: any): void {
  // --- audio playback engine lives in the apply closure (object layer) ---
  const engine = createAudioEngine()
  // No overlay owns the stream any more, so the plugin itself must keep the
  // SSE connection alive for auto playback and read-along highlighting.
  engine.connect()
  ctx.effect(() => () => engine.disconnect())

  // --- per-message read-aloud button: state + commands live here ---
  interface ActiveReply {
    sessionId: string
    messageId: string
  }
  let activeReply: ActiveReply | null = null
  const replayListeners = new Set<() => void>()
  const emitReplay = (): void => {
    for (const fn of replayListeners) fn()
  }
  const setActiveReply = (next: ActiveReply | null): void => {
    if (next === activeReply) return
    if (next !== null && activeReply !== null
      && next.sessionId === activeReply.sessionId && next.messageId === activeReply.messageId) return
    activeReply = next
    emitReplay()
  }
  const subscribeReplay = (fn: () => void): () => void => {
    replayListeners.add(fn)
    return () => replayListeners.delete(fn)
  }
  const isSpeaking = (sessionId: string, messageId: string): boolean =>
    activeReply !== null && activeReply.sessionId === sessionId && activeReply.messageId === messageId

  /** All text blocks of a session's assistant messages, newest last. */
  const messageTexts = (sessionId: string): { messageId: string; text: string; raw: string }[] => {
    const out: { messageId: string; text: string; raw: string }[] = []
    try {
      const binding = ctx.sessions.binding(sessionId)
      if (!binding) return out
      const snapshot = ctx.uiConversation.binding(binding).target('chat').getSnapshot()
      if (!snapshot || !snapshot.nodes || typeof snapshot.nodes.values !== 'function') return out
      for (const node of snapshot.nodes.values()) {
        const data = (node as any)?.data
        const messageId = data?.finalNode?.messageId
        if (typeof messageId !== 'string') continue
        const blocks: any[] = Array.isArray(data.blocks) ? data.blocks : []
        const text = assistantText(blocks)
        const raw = assistantRawText(blocks)
        if (text.trim() || raw.trim()) out.push({ messageId, text, raw })
      }
    } catch {
      // Snapshot shape changed: leave the action row inert instead of crashing.
    }
    return out
  }

  const messageText = (sessionId: string, messageId: string): { text: string; raw: string } => {
    const found = messageTexts(sessionId).find((m) => m.messageId === messageId)
    return { text: found?.text ?? '', raw: found?.raw ?? '' }
  }


  /** Which message a spoken sentence belongs to (newest match wins). */
  const matchMessage = (sessionId: string, caption: string): string | null => {
    const needle = normalizeForMatch(caption)
    if (needle === '') return null
    const items = messageTexts(sessionId)
    for (let i = items.length - 1; i >= 0; i -= 1) {
      if (normalizeForMatch(items[i].text).includes(needle)) return items[i].messageId
    }
    return null
  }

  let playingRefGlobal = false
  /** Manual playback pins its message; frame-based matching must not steal it. */
  let pinnedReply: ActiveReply | null = null
  const stopReplay = (sessionId: string): void => {
    pinnedReply = null
    engine.skip()
    // Cancel by the button's own session id as well: engine.skip() can only
    // name the session of the frame it last saw, which may already be stale.
    void fetch(apiUrl('/cancel'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    }).catch(() => undefined)
    setActiveReply(null)
  }

  const toggleReplay = (sessionId: string, messageId: string): void => {
    if (pinnedReply !== null
      && pinnedReply.sessionId === sessionId && pinnedReply.messageId === messageId) {
      stopReplay(sessionId)
      return
    }
    if (isSpeaking(sessionId, messageId)) {
      stopReplay(sessionId)
      return
    }
    // Starting another message stops whatever is being read right now.
    if (playingRefGlobal) engine.skip()
    const { text, raw } = messageText(sessionId, messageId)
    if (text === '') return
    __clearFrameClaims()
    replayMessageId = messageId
    pinnedReply = { sessionId, messageId }
    setActiveReply({ sessionId, messageId })
    // If synthesis produces no audio (provider down), drop the spinner-ish
    // state instead of leaving the button animating forever.
    window.setTimeout(() => {
      if (!playingRefGlobal && isSpeaking(sessionId, messageId)) setActiveReply(null)
    }, 6000)
    void fetch(apiUrl('/speak'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, text, raw }),
    }).catch(() => setActiveReply(null))
  }

  ctx.effect(() => engine.subscribe((s) => {
    playingRefGlobal = s.playing
    if (!s.playing) {
      pinnedReply = null
      setActiveReply(null)
      return
    }
    // A manual replay keeps its own button active for the whole read; only
    // automatic playback needs frame-to-message matching.
    if (pinnedReply !== null) return
    if (s.caption === null || s.sessionId === null) return
    const matched = matchMessage(s.sessionId, s.caption)
    if (matched !== null) setActiveReply({ sessionId: s.sessionId, messageId: matched })
  }))

  ctx.slots.inject('conversation.chat.assistant-actions', () =>
    ctx.slots.register(
      {
        name: 'conversation.chat.assistant-actions',
        id: 'voice-replay',
        order: 20,
        inject: (sessionId: string): ReplayInjected => ({
          speak: (messageId: string) => toggleReplay(sessionId, messageId),
          isSpeaking: (messageId: string) => isSpeaking(sessionId, messageId),
          subscribeReplay,
        }),
      },
      ReplayButton,
    ),
  )

  ctx.slots.inject('settings.plugins.tab', () =>
    ctx.slots.register(
      {
        name: 'settings.plugins.tab',
        id: 'voice-reply',
        order: 40,
        label: () => '语音回复',
      },
      VoiceSettings,
    ),
  )

  // The activity slot is the built-in dictation seat, immediately after the
  // model selector. Taking it (and retiring the experimental voice-input
  // bundle) leaves exactly one mic + call pair in the composer.
  ctx.slots.inject('conversation.input.activity', () =>
    ctx.slots.register(
      {
        name: 'conversation.input.activity',
        // Barge-in primitives: skipPlayback is always safe (silence TTS +
        // drop the host synthesis queue); cancelTurn is the stop-button
        // route and is only fired while the session has a running turn.
        inject: (sessionId): MicSlotActions => ({
          skipPlayback: () => {
            // Stop every source, not just the main turn: the mic is also
            // the explicit "stop reading" button, and an external plugin may
            // be the one currently speaking.
            if (typeof engine.cancelAll === 'function') engine.cancelAll()
            else engine.skip()
            if (sessionId !== undefined) {
              void fetch(apiUrl('/cancel'), {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ sessionId }),
              }).catch(() => {
                // cancel route unreachable: playback already skipped locally
              })
            }
          },
          cancelTurn: () => {
            if (sessionId === undefined) return
            void ctx.sessions
              .binding(sessionId)
              ?.session.cancel()
              .catch(() => {
                // turn cancel failure surfaces via promptError, not here
              })
          },
          subscribeAudio: (fn) => engine.subscribe(fn),
        }),
      },
      MicButton,
    ),
  )
}

function base64ToAudioUrl(b64: string): string {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
}

/** The page's single TTS <audio> element (created lazily). */
const audioElement: HTMLAudioElement = new Audio()

// Shared Web Audio graph for playback + mic. Keeping TTS and the recorder in
// one AudioContext lets the ASR engine cancel assistant audio using the page's
// own playback as the echo reference (see aec.ts).
let sharedAudioCtx: AudioContext | null = null
let echoRefNode: MediaElementAudioSourceNode | null = null

/** Accessor the ASR engine calls to obtain the TTS echo reference. */
function getEchoReference(): EchoReference | null {
  return echoRefNode ? { node: echoRefNode } : null
}

/** Create the shared context lazily on first playback (user-gesture-safe). */
function ensureAudioCtx(): AudioContext {
  if (sharedAudioCtx === null) {
    sharedAudioCtx = new AudioContext()
    // The echo reference must route to the speakers too: wiring the element
    // into the graph detaches it from the default output.
    const el = audioElement
    if (el !== null && echoRefNode === null) {
      echoRefNode = sharedAudioCtx.createMediaElementSource(el)
      echoRefNode.connect(sharedAudioCtx.destination)
    }
  }
  return sharedAudioCtx
}

/**
 * Frames already claimed for playback, keyed by `sessionId + text`.
 *
 * The host de-duplicates duplicate taps on its side; this is the last line of
 * defence if a second module instance or SSE connection slips through. A
 * deliberate repeat of an identical sentence inside the window is rare, and
 * the cost of dropping it is far lower than reading the whole reply twice.
 */
const claimedFrames = new Map<string, number>()
/** Message pinned by the per-message replay button; null for auto playback. */
let replayMessageId: string | null = null
const CLAIM_DUPLICATE_WINDOW_MS = 4_000
const CLAIM_TTL_MS = 30_000

/** Local memory of the call-mode switch (survives reloads, per browser). */
const CALL_MODE_KEY = 'dsh-voice-call-mode'
function readCallMode(): boolean | null {
  try {
    const raw = localStorage.getItem(CALL_MODE_KEY)
    return raw === null ? null : raw === 'true'
  } catch {
    return null
  }
}
function writeCallMode(on: boolean): void {
  try {
    localStorage.setItem(CALL_MODE_KEY, on ? 'true' : 'false')
  } catch {
    // private mode / disabled storage: the switch still works for this page
  }
}

function claimFrame(frame: VoiceFrame): boolean {
  if (!frame || frame.end === true) return true
  const key = `${frame.sessionId}|${frame.text}`
  const now = Date.now()
  for (const [oldKey, at] of claimedFrames) {
    if (now - at > CLAIM_TTL_MS) claimedFrames.delete(oldKey)
  }
  const previous = claimedFrames.get(key)
  if (previous !== undefined && now - previous < CLAIM_DUPLICATE_WINDOW_MS) return false
  claimedFrames.set(key, now)
  return true
}

/** One engine per page: both slots receive the same instance from apply(). */
let sharedEngine: VoicePanelActions | null = null

function createAudioEngine(): VoicePanelActions {
  if (sharedEngine !== null) return sharedEngine
  const listeners = new Set<(s: AudioState) => void>()
  let state: AudioState = { connected: false, playing: false, caption: null, sessionId: null }
  const queue: VoiceFrame[] = []
  const audio = audioElement
  let source: EventSource | null = null
  let connecting = false
  /** Current frame's session, used to cancel host-side synthesis on skip. */
  let activeSessionId: string | null = null
  let currentUrl: string | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  const notify = (): void => {
    for (const fn of listeners) fn(state)
  }

  const setState = (patch: Partial<AudioState>): void => {
    state = { ...state, ...patch }
    notify()
  }

  /** Release the element and its blob URL without touching the queue. */
  const releaseAudio = (): void => {
    if (currentUrl !== null) {
      URL.revokeObjectURL(currentUrl)
      currentUrl = null
    }
    audio.pause()
    try {
      audio.removeAttribute('src')
      audio.load()
    } catch {
      // jsdom / older engines may not implement load(); pause already suffices.
    }
    audio.onended = null
    audio.onerror = null
  }

  const playNext = (): void => {
    const frame = queue.shift()
    if (!frame) {
      clearSpokenHighlight()
      resetSpokenCursor()
      replayMessageId = null
      setState({ playing: false, caption: null, sessionId: null })
      return
    }
    // Ensure the shared graph exists before the element plays, so the echo
    // reference is wired before any audio reaches the speakers.
    ensureAudioCtx()
    currentUrl = base64ToAudioUrl(frame.audio)
    audio.src = currentUrl
    audio.onended = () => {
      releaseAudio()
      clearSpokenHighlight()
      playNext()
    }
    audio.onerror = () => {
      releaseAudio()
      clearSpokenHighlight()
      playNext()
    }
    // Follow the spoken audio, not the synthesis order: the host may render a
    // sentence several seconds ahead of playback.
    try {
      if (!highlightSpokenText(document.body, frame.text, {
        sessionId: frame.sessionId,
        seq: frame.seq,
        messageId: replayMessageId ?? undefined,
      })) {
        clearSpokenHighlight()
      }
    } catch {
      // DOM shapes differ between harness versions; never break playback.
    }
    setState({ playing: true, caption: frame.text, sessionId: frame.sessionId })
    void audio.play().catch(() => {
      setState({ playing: false })
    })
  }

  const connect = (): void => {
    if (source !== null || connecting) return
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    connecting = true
    // Resolve the host's basePath before opening the stream: a custom base
    // must not leave the page listening on the default path forever.
    void loadConfig()
      .then(() => {
        if (source !== null) return
        source = new EventSource(apiUrl('/stream'))
        source.onopen = () => setState({ connected: true })
        source.onerror = () => setState({ connected: false })
        source.addEventListener('audio', (e: MessageEvent<string>) => {
          const frame = JSON.parse(e.data) as VoiceFrame
          if (!claimFrame(frame)) return
          if (frame.sessionId) activeSessionId = frame.sessionId
          queue.push(frame)
          if (audio.paused) playNext()
        })
        source.addEventListener('control', (e: MessageEvent<string>) => {
          let control: VoiceControl
          try {
            control = JSON.parse(e.data) as VoiceControl
          } catch {
            return
          }
          if (control.action !== 'cancel') return
          cancelPlayback(control.sessionId, control.all === true)
        })
      })
      .catch(() => {
        // Config unreachable: retry on the next mount rather than retrying in
        // a loop while the host is down.
        setState({ connected: false })
      })
      .finally(() => {
        connecting = false
      })
  }

  const disconnect = (): void => {
    clearSpokenHighlight()
    resetSpokenCursor()
    replayMessageId = null
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    source?.close()
    source = null
    setState({ connected: false, playing: false, caption: null })
  }

  /**
   * Local half of a host cancel: drop matching queued frames, and if the
   * speaker is currently reading that session, unload it and continue with
   * any frames from other sources.
   */
  const cancelPlayback = (sessionId?: string, all = false): void => {
    if (all) {
      queue.length = 0
      activeSessionId = null
      replayMessageId = null
      releaseAudio()
      clearSpokenHighlight()
      resetSpokenCursor()
      setState({ playing: false, caption: null, sessionId: null })
      return
    }
    if (!sessionId) return
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].sessionId === sessionId) queue.splice(i, 1)
    }
    if (state.sessionId !== sessionId && activeSessionId !== sessionId) return
    activeSessionId = null
    replayMessageId = null
    releaseAudio()
    clearSpokenHighlight()
    resetSpokenCursor()
    if (queue.length > 0) {
      playNext()
    } else {
      setState({ playing: false, caption: null, sessionId: null })
    }
  }

  /** Global stop: clear every source locally and tell the host to cancel all. */
  const cancelAll = (): void => {
    cancelPlayback(undefined, true)
    void fetch(apiUrl('/cancel'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ all: true }),
    }).catch(() => undefined)
  }

  const skip = (): void => {
    queue.length = 0
    clearSpokenHighlight()
    resetSpokenCursor()
    replayMessageId = null
    const cancelSessionId = activeSessionId ?? state.sessionId
    activeSessionId = null
    releaseAudio()
    setState({ playing: false, caption: null, sessionId: null })
    // Drop sentences the host has queued but not synthesized yet, then reopen
    // the SSE stream so old audio cannot keep trailing in after the barge-in.
    if (cancelSessionId !== null) {
      void fetch(apiUrl('/cancel'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: cancelSessionId }),
      }).catch(() => undefined)
    }
    source?.close()
    source = null
    if (reconnectTimer !== null) clearTimeout(reconnectTimer)
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, 1200)
  }

  const subscribe = (fn: (s: AudioState) => void): (() => void) => {
    listeners.add(fn)
    fn(state)
    return () => {
      listeners.delete(fn)
    }
  }

  sharedEngine = { connect, disconnect, skip, cancelAll, subscribe }
  return sharedEngine
}

// --- microphone input ---

export interface ReplayInjected {
  speak(messageId: string): void
  isSpeaking(messageId: string): boolean
  subscribeReplay(fn: () => void): () => void
}

interface ReplayProps extends ReplayInjected {
  messageId: string
}

/** One-line prompt for another plugin's AI assistant. */
export const AI_INTEGRATION_PROMPT =
  '请阅读 https://raw.githubusercontent.com/zgsgs/dsh-voice-desk/main/docs/AI-INTEGRATION.md ，只改接入必需的代码，把当前插件接入 dsh-voice 的朗读服务，然后运行测试并告诉我改了哪些文件。'

/** Settings page: this plugin's own voice-input shortcuts. */
export function VoiceSettings(): React.ReactElement {
  const [keys, setKeysState] = useState<ShortcutSettings>(() => shortcutSettings())
  const [highlight, setHighlightState] = useState<HighlightSettings>(() => highlightSettings())
  const [speech, setSpeechState] = useState<SpeechSettings>(() => speechSettings())
  const [capturing, setCapturing] = useState<keyof ShortcutSettings | null>(null)
  const [keyError, setKeyError] = useState<string | null>(null)
  const [speechError, setSpeechError] = useState<string | null>(null)
  const [ttsInfo, setTtsInfo] = useState<HostTtsInfo | null>(null)
  const [ttsVoice, setTtsVoiceState] = useState('')
  const [ttsVoiceSaved, setTtsVoiceSaved] = useState('')
  const [ttsVoiceBusy, setTtsVoiceBusy] = useState(false)
  const [sources, setSources] = useState<VoiceSourceInfo[]>([])
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [sourceBusy, setSourceBusy] = useState<string | null>(null)
  const [integrationCopy, setIntegrationCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    const sync = (): void => setKeysState(shortcutSettings())
    sync()
    return subscribeShortcuts(sync)
  }, [])
  useEffect(() => {
    const sync = (): void => {
      setHighlightState(highlightSettings())
      applyHighlightTheme()
    }
    sync()
    return subscribeHighlight(sync)
  }, [])
  useEffect(() => {
    const sync = (): void => setSpeechState(speechSettings())
    sync()
    return subscribeSpeech(sync)
  }, [])
  useEffect(() => {
    // Always read the host: voice is host-owned, so a saved local rate/volume
    // must not pin this page to an old voice.
    let cancelled = false
    loadConfig()
      .then((c) => {
        if (!cancelled) {
          adoptHostSpeech(c)
          const info = ttsInfoFromHost(c)
          setTtsInfo(info)
          setTtsVoiceState(info.voice)
          setTtsVoiceSaved(info.voice)
          setSources(Array.isArray(c.sources) ? c.sources : [])
          // The page-level config is cached; refresh the source registry once
          // the settings tab opens so a plugin registered after app start is
          // visible here without restarting DSH.
          void fetch(apiUrl('/config'))
            .then((r) => (r.ok ? r.json() as Promise<HostConfig> : null))
            .then((fresh) => {
              if (!cancelled && fresh !== null) {
                setSources(Array.isArray(fresh.sources) ? fresh.sources : [])
              }
            })
            .catch(() => undefined)
        }
      })
      .catch(() => {
        if (!cancelled) setSpeechError('无法读取宿主朗读设置，当前使用本地默认值')
      })
    return () => { cancelled = true }
  }, [])

  // Capture the next physical key while a row is armed. Capture phase keeps
  // the composer's own shortcut listener from seeing this key first.
  useEffect(() => {
    if (capturing === null) return
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.key === 'Escape') { setCapturing(null); return }
      if (e.key.length === 0) return
      if (!setShortcut(capturing, e.key)) {
        setKeyError('这个键已经被另一个快捷键占用，请换一个')
        setCapturing(null)
        return
      }
      setKeyError(null)
      setCapturing(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [capturing])

  const bindDefault = (which: keyof ShortcutSettings): void => {
    if (!resetShortcut(which)) {
      setKeyError('默认键当前被另一个快捷键占用，请先改掉它')
      return
    }
    setKeyError(null)
  }
  const updateSpeech = (patch: Partial<SpeechSettings>): void => {
    setSpeechSetting(patch)
    setSpeechError(null)
  }
  /**
   * Per-plugin switch. The host is authoritative; this is an optimistic
   * update so the row reacts immediately, reverted if the POST fails.
   */
  const toggleSource = async (id: string, enabled: boolean): Promise<void> => {
    if (sourceBusy !== null) return
    const previous = sources
    setSourceBusy(id)
    setSourceError(null)
    setSources((current) => current.map((source) =>
      source.id === id ? { ...source, enabled } : source))
    try {
      const response = await fetch(apiUrl('/settings'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sources: { [id]: enabled } }),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
    } catch {
      setSources(previous)
      setSourceError('插件开关没有保存成功，请检查宿主是否在线')
    } finally {
      setSourceBusy(null)
    }
  }
  const copyIntegrationPrompt = async (): Promise<void> => {
    try {
      if (navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(AI_INTEGRATION_PROMPT)
      } else {
        const scratch = document.createElement('textarea')
        scratch.value = AI_INTEGRATION_PROMPT
        scratch.setAttribute('readonly', '')
        scratch.style.position = 'fixed'
        scratch.style.opacity = '0'
        document.body.appendChild(scratch)
        scratch.select()
        const copied = typeof document.execCommand === 'function' && document.execCommand('copy')
        document.body.removeChild(scratch)
        if (!copied) throw new Error('copy unavailable')
      }
      setIntegrationCopy('copied')
    } catch {
      setIntegrationCopy('failed')
    }
  }
  const isCustomTts = ttsInfo?.provider === 'openai-compatible'
  const ttsVoiceDirty = normalizeProviderVoice(ttsVoice) !== ttsVoiceSaved
  const applyProviderVoice = async (): Promise<void> => {
    if (ttsVoiceBusy) return
    setTtsVoiceBusy(true)
    const result = await setProviderVoice(ttsVoice)
    setTtsVoiceBusy(false)
    if (result === 'failed') {
      setSpeechError('服务音色没有保存成功，请检查宿主是否在线')
      return
    }
    const normalized = normalizeProviderVoice(ttsVoice)
    setTtsVoiceState(normalized)
    setTtsVoiceSaved(normalized)
    setSpeechError(result === 'applied' ? '已应用，但无法写入设置文件；重启后会恢复 profile 值' : null)
  }
  return (
    <section className="dshv-settings" aria-label="语音回复">
      <p className="dshv-settings-desc">
        语音回复负责听写与朗读最终回复；信息聚焦只负责排版。修改立即生效。
      </p>
      <div className="dshv-settings-card">
      <div className="dshv-setting dshv-setting-keys">
        <div className="dshv-setting-copy">
          <div className="dshv-setting-label">快捷键</div>
          <div className="dshv-setting-hint">
            按住 {hotkeyLabel(keys.hold)} 说话，松开立即发送；按 {hotkeyLabel(keys.toggle)} 开始听写，再按一次停止，文字留在输入框。只在输入框内生效。
          </div>
          {keyError === null ? null : <div className="dshv-setting-error" role="alert">{keyError}</div>}
        </div>
        <div className="dshv-key-list">
          <div className="dshv-key-row">
            <span className="dshv-key-name">按住说话</span>
            <kbd className="dshv-keycap">{capturing === 'hold' ? '按键…' : hotkeyLabel(keys.hold)}</kbd>
            <button type="button" className="dshv-opt" data-active={capturing === 'hold' ? 'true' : undefined}
              aria-pressed={capturing === 'hold'}
              onClick={() => { setKeyError(null); setCapturing((v) => v === 'hold' ? null : 'hold') }}>
              {capturing === 'hold' ? '按下新键' : '修改'}
            </button>
            <button type="button" className="dshv-opt" onClick={() => bindDefault('hold')}>默认</button>
          </div>
          <div className="dshv-key-row">
            <span className="dshv-key-name">开 / 停听写</span>
            <kbd className="dshv-keycap">{capturing === 'toggle' ? '按键…' : hotkeyLabel(keys.toggle)}</kbd>
            <button type="button" className="dshv-opt" data-active={capturing === 'toggle' ? 'true' : undefined}
              aria-pressed={capturing === 'toggle'}
              onClick={() => { setKeyError(null); setCapturing((v) => v === 'toggle' ? null : 'toggle') }}>
              {capturing === 'toggle' ? '按下新键' : '修改'}
            </button>
            <button type="button" className="dshv-opt" onClick={() => bindDefault('toggle')}>默认</button>
          </div>
        </div>
      </div>
      <div className="dshv-setting dshv-setting-highlight">
        <div className="dshv-setting-copy">
          <div className="dshv-setting-label">朗读高亮</div>
          <div className="dshv-setting-hint">
            {highlight.mode === 'text'
              ? '当前朗读句改为文字色，背景保持透明；默认绿色 #7ee787，可改文字颜色。'
              : '当前朗读句的背景色，默认黄色、60% 不透明度。颜色和透明度修改后立即生效。'}
          </div>
        </div>
        <div className="dshv-highlight-controls">
          <div className="dshv-opts dshv-highlight-modes" role="group" aria-label="朗读高亮样式">
            <button type="button" className="dshv-opt" data-active={highlight.mode === 'background' ? 'true' : undefined}
              aria-pressed={highlight.mode === 'background'}
              onClick={() => { setHighlightMode('background') }}>
              背景
            </button>
            <button type="button" className="dshv-opt" data-active={highlight.mode === 'text' ? 'true' : undefined}
              aria-pressed={highlight.mode === 'text'}
              onClick={() => { setHighlightMode('text') }}>
              绿字
            </button>
          </div>
          <input
            className="dshv-highlight-color"
            type="color"
            aria-label={highlight.mode === 'text' ? '朗读高亮文字颜色' : '朗读高亮颜色'}
            value={highlight.mode === 'text' ? highlight.textColor : highlight.color}
            onChange={(e) => {
              if (highlight.mode === 'text') setHighlightTextColor(e.target.value)
              else setHighlightColor(e.target.value)
            }}
          />
          {highlight.mode === 'background' ? (
            <>
              <input
                className="dshv-highlight-range"
                type="range"
                min={10}
                max={90}
                step={1}
                aria-label="朗读高亮透明度"
                value={highlight.opacity}
                onChange={(e) => { setHighlightOpacity(Number(e.target.value)) }}
              />
              <span className="dshv-highlight-value">{highlight.opacity}%</span>
            </>
          ) : (
            <span className="dshv-highlight-value">文字色</span>
          )}
          <button type="button" className="dshv-opt" onClick={() => resetHighlight()}>默认</button>
        </div>
      </div>
      <div className="dshv-setting dshv-setting-speech">
        <div className="dshv-setting-copy">
          <div className="dshv-setting-label">朗读音色与节奏</div>
          <div className="dshv-setting-hint">
            默认一个音色读中英，不再按语言切引擎；英文会带中文口音，但句间更连贯。语速与音量立即作用于下一句。
          </div>
          {speechError === null ? null : <div className="dshv-setting-error" role="alert">{speechError}</div>}
        </div>
        <div className="dshv-speech-controls">
          {isCustomTts ? (
            <>
              <label className="dshv-speech-row dshv-speech-row-wide">
                <span>音色</span>
                <input
                  className="dshv-speech-input"
                  aria-label="自定义 TTS 服务音色"
                  value={ttsVoice}
                  placeholder="例如 alloy / qwen3-tts / 你的本地音色名"
                  onChange={(e) => { setTtsVoiceState(e.target.value); setSpeechError(null) }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); void applyProviderVoice() }
                  }}
                />
                <button
                  type="button"
                  className="dshv-opt"
                  disabled={ttsVoiceBusy || !ttsVoiceDirty}
                  onClick={() => void applyProviderVoice()}
                >
                  {ttsVoiceBusy ? '保存中…' : ttsVoiceDirty ? '应用' : '已应用'}
                </button>
              </label>
              <div className="dshv-speech-capability" role="note">
                当前服务 {ttsInfo?.provider} · {ttsInfo?.model}。音色 ID 由服务端决定；留空会沿用晓晓，服务端可能拒绝。
              </div>
              {ttsInfo?.fallback === 'edge' ? (
                <>
                  <label className="dshv-speech-row dshv-speech-row-wide">
                    <span>回退音色</span>
                    <select
                      className="dshv-speech-select"
                      aria-label="Edge 回退音色"
                      value={speech.voice}
                      onChange={(e) => {
                        if (!setVoice(e.target.value)) setSpeechError('这个音色不可用，请换一个')
                        else setSpeechError(null)
                      }}
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}{v.id === DEFAULT_VOICE ? '（默认）' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="dshv-speech-capability" role="note">
                    自定义服务失败时回退免费 Edge；回退音色只影响 Edge，不改变上面的服务音色。
                  </div>
                </>
              ) : null}
            </>
          ) : (
            <>
              <label className="dshv-speech-row dshv-speech-row-wide">
                <span>音色</span>
                <select
                  className="dshv-speech-select"
                  aria-label="朗读音色"
                  value={speech.voice}
                  onChange={(e) => {
                    if (!setVoice(e.target.value)) setSpeechError('这个音色不可用，请换一个')
                    else setSpeechError(null)
                  }}
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}{v.id === DEFAULT_VOICE ? '（默认）' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <div className="dshv-speech-capability" role="note">
                {VOICE_CAPABILITY_HINT}
              </div>
            </>
          )}
          <label className="dshv-speech-row">
            <span>语速</span>
            <input
              className="dshv-speech-range"
              type="range"
              min={0.7}
              max={1.3}
              step={0.05}
              aria-label="语速"
              value={speech.rate}
              onChange={(e) => updateSpeech({ rate: Number(e.target.value) })}
            />
            <span className="dshv-speech-value">{speech.rate.toFixed(2)}×</span>
          </label>
          <label className="dshv-speech-row">
            <span>音量</span>
            <input
              className="dshv-speech-range"
              type="range"
              min={30}
              max={100}
              step={5}
              aria-label="音量"
              value={speech.volume}
              onChange={(e) => updateSpeech({ volume: Number(e.target.value) })}
            />
            <span className="dshv-speech-value">{speech.volume}%</span>
          </label>
          <div className="dshv-speech-row dshv-speech-toggles">
            <span>新回复</span>
            <div className="dshv-opts">
              <button type="button" className="dshv-opt" data-active={speech.autoRead ? 'true' : undefined}
                onClick={() => updateSpeech({ autoRead: true })}>自动朗读</button>
              <button type="button" className="dshv-opt" data-active={speech.autoRead ? undefined : 'true'}
                onClick={() => updateSpeech({ autoRead: false })}>手动播放</button>
            </div>
          </div>
        </div>
      </div>
      <div className="dshv-setting dshv-setting-sources">
        <div className="dshv-setting-copy">
          <div className="dshv-setting-label">外部插件朗读</div>
          <div className="dshv-setting-hint">
            已注册的插件会出现在这里。关闭后，该插件的自动朗读和主动朗读都会被跳过；主对话不受影响。
          </div>
          {sourceError === null ? null : <div className="dshv-setting-error" role="alert">{sourceError}</div>}
        </div>
        <div className="dshv-source-list">
          {sources.length === 0 ? (
            <div className="dshv-settings-empty">还没有插件注册朗读。插件接入后会出现在这里。</div>
          ) : sources.map((source) => (
            <div className="dshv-source-row" key={source.id}>
              <div className="dshv-source-copy">
                <span className="dshv-source-name">{source.name}</span>
                <span className="dshv-source-id">
                  {source.id}{source.version === undefined ? '' : ` · v${source.version}`}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                className="dshv-source-switch"
                data-on={source.enabled ? 'true' : undefined}
                disabled={sourceBusy === source.id}
                aria-checked={source.enabled}
                aria-label={`${source.enabled ? '关闭' : '开启'}${source.name}朗读`}
                title={source.enabled ? '已开启，点击关闭' : '已关闭，点击开启'}
                onClick={() => void toggleSource(source.id, !source.enabled)}
              >
                <span className="dshv-source-knob" />
              </button>
            </div>
          ))}
        </div>
        <div className="dshv-integration">
          <div className="dshv-integration-head">
            <div>
              <div className="dshv-integration-label">其他插件接入</div>
              <div className="dshv-integration-hint">
                复制这句给对方的 AI，它会读取仓库里的接入规范并完成注册；不需要你手改代码。
              </div>
            </div>
            <button
              type="button"
              className="dshv-opt"
              onClick={() => void copyIntegrationPrompt()}
            >
              {integrationCopy === 'copied' ? '已复制' : '复制接入提示'}
            </button>
          </div>
          <textarea
            className="dshv-integration-prompt"
            aria-label="外部插件接入提示"
            readOnly
            rows={3}
            value={AI_INTEGRATION_PROMPT}
            onFocus={(e) => e.currentTarget.select()}
          />
          {integrationCopy === 'failed' ? (
            <div className="dshv-setting-error" role="alert">
              复制失败，请手动选中下面的文字。
            </div>
          ) : null}
        </div>
      </div>
      </div>
    </section>
  )
}

/**
 * Read this reply aloud, or stop it if this reply is the one playing.
 * The icon sits in the official action row, so it uses the same 18px thin
 * glyph; while reading, the two sound arcs animate outward.
 */
export function ReplayButton({
  messageId, speak, isSpeaking, subscribeReplay,
}: ReplayProps): React.ReactElement {
  const [speaking, setSpeaking] = useState(() => isSpeaking(messageId))
  useEffect(() => {
    const sync = (): void => setSpeaking(isSpeaking(messageId))
    sync()
    return subscribeReplay(sync)
  }, [messageId, isSpeaking, subscribeReplay])

  const label = speaking ? '停止朗读' : '朗读这条回复'

  return (
    <Tooltip label={label} side="top" portal>
      <span className="dshv-tip-anchor">
        <button
          type="button"
          className="dshv-icon-btn dshv-replay"
          data-dshv-replay-message={messageId}
          data-speaking={speaking ? 'true' : undefined}
          aria-label={label}
          onClick={() => speak(messageId)}
        >
          <svg className="dshv-line-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M11 5 6 9H2v6h4l5 4V5Z" />
            <path className="dshv-wave dshv-wave-1" d="M15.5 8.5a5 5 0 0 1 0 7" />
            <path className="dshv-wave dshv-wave-2" d="M19 5a10 10 0 0 1 0 14" />
          </svg>
        </button>
      </span>
    </Tooltip>
  )
}

export interface MicSlotActions {
  /** Silence TTS playback and drop the host synthesis queue. Always safe. */
  skipPlayback(): void
  /** Stop the running turn (the stop-button cancel route). */
  cancelTurn(): void
  /** Observe playback; the call loop restarts the mic when it goes quiet. */
  subscribeAudio?(fn: (s: AudioState) => void): () => void
}

interface MicProps extends MicSlotActions {
  useSession?: <T>(sel: (s: any) => T) => T
  useInput?: <T>(sel: (s: any) => T) => T
  inputActions?: {
    setDraft?: (text: string) => void
    submit?: () => void
  }
}

const STATE_LABEL: Record<AsrState, string> = {
  idle: 'voice: tap to speak',
  recording: 'voice: listening…',
  speech: 'voice: speaking…',
  transcribing: 'voice: transcribing…',
  'loading-model': 'voice: loading model…',
}

/** Hover copy per state: what the button is doing and what a click will do. */
const STATE_TOOLTIP: Record<AsrState, string> = {
  idle: '语音输入：点击开始听写，长按说话、松手发送',
  recording: '正在听写：点击停止并转写',
  speech: '正在听写',
  transcribing: '正在转写，请稍候',
  'loading-model': '正在加载语音模型，请稍候',
}

/** Append a transcript to whatever the composer already held. */
function joinDraft(base: string, text: string): string {
  const b = base.replace(/\s+$/, '')
  return b === '' ? text : `${b} ${text}`
}

/**
 * A final result that is only punctuation or whitespace is noise, not speech.
 * SenseVoice occasionally emits "." / "。" for a cough or room noise; sending
 * it would look like the user meant to send a dot.
 */
function hasSpeechText(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text)
}

const STATE_COLOR: Record<AsrState, string> = {
  idle: '#8b949e',
  recording: '#f85149',
  speech: '#2ea043',
  transcribing: '#58a6ff',
  'loading-model': '#bc8cff',
}

// Shared keyframes + hover styles (GitHub-dark palette). Injected once.
export const UI_CSS = `
@keyframes dshv-fadein { from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: none } }
@keyframes dshv-eq { 0%, 100% { transform: scaleY(0.35) } 50% { transform: scaleY(1) } }
@keyframes dshv-spin { to { transform: rotate(360deg) } }
@keyframes dshv-pulse {
  0% { box-shadow: 0 0 0 0 var(--dshv-pulse, rgba(248, 81, 73, 0.45)) }
  70% { box-shadow: 0 0 0 6px transparent }
  100% { box-shadow: 0 0 0 0 transparent }
}
.dshv-skip:hover { background: rgba(255, 255, 255, 0.26) !important }
/* Icon buttons follow the harness action-row chrome: 28px, theme tokens,
   quiet until hover. Anything hand-rolled here looked foreign next to the
   built-in copy / branch icons. */
.dshv-icon-btn {
  width: 28px; height: 28px; padding: 0; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  border: none; border-radius: var(--dsw-radius-sm, 6px);
  background: transparent; color: var(--dsw-alias-label-secondary, #6b7280);
  cursor: pointer;
}
/* The mic is the harness's own IconMicrophoneOutlineRegular. The call glyph is
   hand-drawn to the same 1.5px outline grid; keep it from inheriting any host
   stroke overrides. */
.dshv-tip-anchor { display: inline-flex; flex: none }
/* Call on the left, mic on the right: one compact pair in the composer's
   activity seat, matching the 28px icon rhythm of the toolbar. */
.dshv-composer-voice { display: inline-flex; align-items: center; gap: 2px; flex: none }
.dshv-line-icon {
  fill: none; stroke: currentColor; stroke-width: 1.5;
  stroke-linecap: round; stroke-linejoin: round;
}
@keyframes dshv-wave { 0%, 100% { opacity: 0.25 } 50% { opacity: 1 } }
/* While this reply is being read the speaker turns accent-coloured and the
   two arcs breathe outward, so “which reply is speaking” is visible at a
   glance even when the read-along highlight is off-screen. */
.dshv-replay[data-speaking='true'] { color: var(--dsw-alias-state-business-primary, #4d6bfe) }
.dshv-replay[data-speaking='true'] .dshv-wave-1 { animation: dshv-wave 0.9s ease-in-out infinite }
.dshv-replay[data-speaking='true'] .dshv-wave-2 { animation: dshv-wave 0.9s ease-in-out 0.3s infinite }
.dshv-icon-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.14));
  color: var(--dsw-alias-label-secondary, #c9d1d9);
}
.dshv-icon-btn[data-active='true'] {
  color: var(--dsw-alias-state-business-primary, #4c8dff);
  background: var(--dsw-alias-interactive-bg-hover-solid, rgba(127, 127, 127, 0.18));
}
.dshv-icon-btn[data-state='error'] { color: var(--dsw-alias-state-error-primary, #f85149) }
.dshv-icon-btn[data-state='busy'] { color: var(--dsw-alias-label-tertiary, #8b949e) }
/* A dedicated stop target while audio plays: the mic still starts dictation,
   so users need one obvious way to silence the speaker. */
.dshv-stop-speech {
  color: var(--dsw-alias-state-error-primary, #f85149);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #f85149) 12%, transparent);
}
/* Recording is a mode, not a hover tint: the glyph becomes a stop square and
   the button gets a soft red well plus a breathing ring, so it is obvious that
   a click will stop dictation. */
.dshv-mic[data-state='recording'] {
  color: var(--dsw-alias-state-error-primary, #f85149);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #f85149) 14%, transparent);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-alias-state-error-primary, #f85149) 45%, transparent);
  animation: dshv-rec-ring 1.4s ease-in-out infinite;
}
.dshv-mic[data-state='recording']:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #f85149) 22%, transparent);
  color: var(--dsw-alias-state-error-primary, #f85149);
}
/* Painted through the CSS Custom Highlight API when the shell supports it.
   Color and opacity come from the plugin's localStorage settings. */
::highlight(dshv-speaking) {
  background-color: color-mix(in srgb, var(--dshv-highlight-color, #ffd400) var(--dshv-highlight-opacity, 60%), transparent);
  color: inherit;
}
:root[data-dshv-highlight-mode='text'] ::highlight(dshv-speaking) {
  background-color: transparent;
  color: var(--dshv-highlight-text-color, #7ee787);
}
:root[data-dshv-highlight-mode='text'] body:not([data-ds-dark-theme]) ::highlight(dshv-speaking) {
  color: color-mix(in srgb, var(--dshv-highlight-text-color, #7ee787) 62%, #1f2328);
}
/* Fallback when CSS.Highlight is unavailable: wrap the sentence's text nodes
   in inline spans, so the marker stays inside the paragraph and scrolls with
   it. No fixed overlay, no detached boxes. */
.dshv-speaking-inline {
  background-color: color-mix(in srgb, var(--dshv-highlight-color, #ffd400) var(--dshv-highlight-opacity, 60%), transparent);
  color: inherit;
  border-radius: 2px;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
:root[data-dshv-highlight-mode='text'] .dshv-speaking-inline {
  background-color: transparent;
  color: var(--dshv-highlight-text-color, #7ee787);
}
:root[data-dshv-highlight-mode='text'] body:not([data-ds-dark-theme]) .dshv-speaking-inline {
  color: color-mix(in srgb, var(--dshv-highlight-text-color, #7ee787) 62%, #1f2328);
}
/* Voice settings tab inside the Plugins settings section. */
.dshv-settings {
  display: flex; flex-direction: column; gap: 12px;
  box-sizing: border-box; max-width: 760px; padding: 12px 0 28px;
  color: var(--dsw-alias-label-primary, #24292f);
}
.dshv-settings-desc { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary, #8b949e) }
.dshv-settings-card {
  padding: 0 16px;
  border: .5px solid var(--dsw-alias-border-l3, rgba(127,127,127,.3));
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, transparent);
}
.dshv-setting {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 24px;
  padding: 14px 0;
  border-top: .5px solid var(--dsw-alias-border-l4, rgba(127,127,127,.24));
}
.dshv-setting:first-child { border-top: 0 }
.dshv-setting-label { font-size: 14px; line-height: 22px; font-weight: 500 }
.dshv-setting-hint { margin-top: 3px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8b949e); max-width: 420px }
.dshv-opts { display: inline-flex; align-items: center; padding: 2px; gap: 2px; flex: none; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08)) }
.dshv-opt {
  height: 26px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; cursor: pointer;
  font: inherit; font-size: 12px; line-height: 26px; color: var(--dsw-alias-label-tertiary, #8b949e); white-space: nowrap;
}
.dshv-opt:hover { color: var(--dsw-alias-label-primary, #24292f) }
.dshv-opt:disabled { opacity: .52; cursor: default }
.dshv-opt:disabled:hover { color: var(--dsw-alias-label-tertiary, #8b949e) }
.dshv-opt[data-active='true'] {
  color: var(--dsw-alias-label-primary, #24292f);
  background: var(--dsw-alias-bg-layer-1, #fff);
  box-shadow: 0 1px 2px rgba(0,0,0,.12);
  font-weight: 500;
}
.dshv-setting-keys, .dshv-setting-highlight, .dshv-setting-speech { display: block }
.dshv-setting-sources { display: block }
.dshv-source-list { display: flex; flex-direction: column; gap: 2px; width: 100%; margin-top: 10px }
.dshv-source-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  min-width: 0; padding: 6px 0;
  border-top: .5px solid var(--dsw-alias-border-l3, rgba(127,127,127,.18));
}
.dshv-source-row:first-child { border-top: 0; padding-top: 2px }
.dshv-source-copy { display: flex; flex-direction: column; min-width: 0; gap: 1px }
.dshv-source-name { font-size: 13px; line-height: 19px; color: var(--dsw-alias-label-primary, #24292f); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.dshv-source-id { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8b949e); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.dshv-source-switch {
  position: relative; flex: none; width: 36px; height: 20px; padding: 0; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l3, #d0d7de); border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2, #f0f2f5); transition: background .16s ease, border-color .16s ease;
}
.dshv-source-switch[data-on='true'] { background: #2da44e; border-color: #2da44e }
.dshv-source-switch:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe); outline-offset: 2px }
.dshv-source-switch:disabled { opacity: .52; cursor: default }
.dshv-source-knob {
  position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%;
  background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.22); transition: transform .16s ease;
}
.dshv-source-switch[data-on='true'] .dshv-source-knob { transform: translateX(16px) }
.dshv-settings-empty { padding: 10px 0 2px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8b949e) }
.dshv-integration {
  margin-top: 10px; padding-top: 12px;
  border-top: .5px solid var(--dsw-alias-border-l3, rgba(127,127,127,.18));
}
.dshv-integration-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px }
.dshv-integration-label { font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary, #24292f) }
.dshv-integration-hint { margin-top: 2px; font-size: 11px; line-height: 17px; color: var(--dsw-alias-label-tertiary, #8b949e); max-width: 420px }
.dshv-integration-prompt {
  display: block; width: 100%; min-height: 54px; margin-top: 8px; padding: 7px 8px;
  box-sizing: border-box; resize: vertical;
  border: .5px solid var(--dsw-alias-border-l3, rgba(127,127,127,.3));
  border-radius: 6px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08));
  color: var(--dsw-alias-label-primary, #24292f); font: inherit; font-size: 11px; line-height: 17px;
}
.dshv-integration-prompt:focus { outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe); outline-offset: 1px }
.dshv-speech-controls {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 20px;
  margin-top: 10px;
}
.dshv-speech-row { display: flex; align-items: center; gap: 8px; min-width: 0 }
.dshv-speech-row > span:first-child { width: 64px; flex: none; font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b949e) }
.dshv-speech-select {
  min-width: 0; flex: 1; height: 28px; padding: 0 6px; box-sizing: border-box;
  border: .5px solid var(--dsw-alias-border-l3, rgba(127,127,127,.3));
  border-radius: 6px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08));
  color: var(--dsw-alias-label-primary, #24292f); font: inherit; font-size: 12px;
}
.dshv-speech-input {
  min-width: 0; flex: 1; height: 28px; padding: 0 8px; box-sizing: border-box;
  border: .5px solid var(--dsw-alias-border-l3, rgba(127,127,127,.3));
  border-radius: 6px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08));
  color: var(--dsw-alias-label-primary, #24292f); font: inherit; font-size: 12px;
}
.dshv-speech-row-wide { grid-column: 1 / -1 }
.dshv-speech-range { flex: 1; min-width: 40px; accent-color: var(--dsw-alias-state-business-primary, #4d6bfe) }
.dshv-speech-value { min-width: 42px; text-align: right; font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b949e); font-variant-numeric: tabular-nums }
.dshv-speech-capability { grid-column: 1 / -1; margin: -2px 0 2px 72px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, #8b949e) }
.dshv-speech-toggles { grid-column: 1 / -1 }
@media (max-width: 620px) {
  .dshv-setting { flex-direction: column; align-items: stretch; gap: 8px }
  .dshv-setting-copy { width: 100% }
  .dshv-highlight-controls { margin-top: 0 }
  .dshv-highlight-range { flex: 1 1 120px; width: auto; min-width: 100px }
  .dshv-speech-controls { grid-template-columns: 1fr }
  .dshv-integration-head { flex-direction: column; gap: 8px }
}
.dshv-setting-copy { min-width: 0; flex: none }
.dshv-highlight-controls { display: flex; align-items: center; gap: 10px; margin-top: 8px; flex-wrap: wrap }
.dshv-highlight-modes { flex: none }
.dshv-highlight-color {
  width: 36px; height: 28px; padding: 2px; box-sizing: border-box; cursor: pointer;
  border: .5px solid var(--dsw-alias-border-l3, rgba(127,127,127,.3));
  border-radius: 6px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08));
}
.dshv-highlight-range { width: 180px; accent-color: var(--dsw-alias-state-business-primary, #4d6bfe) }
.dshv-highlight-value { min-width: 38px; font-size: 12px; line-height: 26px; color: var(--dsw-alias-label-tertiary, #8b949e); font-variant-numeric: tabular-nums }
.dshv-setting-error { margin-top: 6px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary, #f85149) }
.dshv-key-list { display: flex; flex-direction: column; gap: 2px; width: 100%; margin-top: 8px }
.dshv-key-row { display: flex; align-items: center; justify-content: flex-start; gap: 6px; padding: 2px 0 }
.dshv-key-name { flex: 1 1 auto; min-width: 0; text-align: left; font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b949e) }
.dshv-keycap {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 58px; height: 26px; padding: 0 8px; box-sizing: border-box;
  border: .5px solid var(--dsw-alias-border-l3, rgba(127,127,127,.3));
  border-radius: 6px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08));
  font: inherit; font-size: 12px; line-height: 1; font-weight: 500;
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
.dshv-visually-hidden {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
@keyframes dshv-rec-ring {
  0%, 100% { box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-alias-state-error-primary, #f85149) 45%, transparent) }
  50% { box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-error-primary, #f85149) 18%, transparent) }
}
.dshv-spinner {
  width: 12px; height: 12px; border-radius: 999px;
  border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
  border-top-color: currentColor; animation: dshv-spin 0.7s linear infinite;
}
.dshv-icon-btn { touch-action: none }
@keyframes dshv-ptt-in { from { opacity: 0; transform: translateY(10px) scale(0.96) } to { opacity: 1; transform: none } }
.dshv-ptt-backdrop {
  position: fixed; inset: 0; z-index: 9999;
  display: flex; align-items: flex-end; justify-content: center;
  padding-bottom: 96px;
  pointer-events: none;
  background: linear-gradient(to top, rgba(1, 4, 9, 0.55), transparent 45%);
}
.dshv-ptt-card {
  display: flex; flex-direction: column; align-items: center; gap: 12px;
  padding: 18px 26px 14px;
  border-radius: 18px;
  background: rgba(22, 27, 34, 0.92);
  backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(63, 185, 80, 0.35);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  animation: dshv-ptt-in 0.18s cubic-bezier(0.16, 1, 0.3, 1);
  transition: border-color 0.2s ease;
}
.dshv-ptt-card.cancel { border-color: rgba(248, 81, 73, 0.5) }
.dshv-ptt-wave { display: flex; align-items: center; gap: 3px; height: 40px }
.dshv-ptt-wave.frozen .dshv-ptt-bar { opacity: 0.22 !important }
.dshv-ptt-bar {
  width: 3px; border-radius: 99px;
  transition: height 0.08s linear, background 0.2s ease, opacity 0.08s linear;
}
.dshv-ptt-hint {
  font-size: 12px; font-weight: 500; letter-spacing: 0.02em;
  font-family: -apple-system, system-ui, sans-serif;
  transition: color 0.2s ease;
}
@keyframes dshv-blink { 50% { opacity: 0 } }
.dshv-ptt-live {
  max-width: 340px;
  font-size: 13.5px; line-height: 1.5;
  text-align: center; word-break: break-word;
  color: #e6edf3;
  font-family: -apple-system, system-ui, sans-serif;
  animation: dshv-fadein 0.18s ease;
}
.dshv-ptt-live.stale { color: #8b949e }
.dshv-ptt-caret {
  display: inline-block; width: 2px; height: 1em;
  margin-left: 3px; vertical-align: -0.15em;
  background: #3fb950;
  animation: dshv-blink 1s steps(1) infinite;
}
.dshv-ptt-spinner {
  display: inline-block; width: 10px; height: 10px;
  margin-right: 6px; vertical-align: -1px;
  border-radius: 999px;
  border: 2px solid rgba(88, 166, 255, 0.25);
  border-top-color: #58a6ff;
  animation: dshv-spin 0.7s linear infinite;
}
.dshv-kbd {
  display: inline-block; margin: 0 2px; padding: 0 5px;
  border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px; color: #c9d1d9;
  background: rgba(255, 255, 255, 0.09);
  border: 1px solid rgba(255, 255, 255, 0.16);
}
.dshv-toast[data-tone='info'] {
  color: var(--dsw-alias-label-primary, #e6edf3);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #17191c) 94%, transparent);
  border-color: var(--dsw-alias-border-l3, rgba(127,127,127,.3));
  box-shadow: 0 8px 26px rgba(0, 0, 0, .28);
}
.dshv-toast {
  position: fixed; left: 50%; bottom: 104px; z-index: 10001;
  transform: translateX(-50%);
  max-width: 460px;
  padding: 9px 16px; border-radius: 10px;
  font-family: -apple-system, system-ui, sans-serif;
  font-size: 12px; line-height: 1.5;
  color: #ffdcd7;
  background: rgba(45, 17, 17, 0.94);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(248, 81, 73, 0.45);
  box-shadow: 0 8px 26px rgba(0, 0, 0, 0.45);
  animation: dshv-ptt-in 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  pointer-events: none;
}
@keyframes dshv-cover-in { from { transform: scale(0.7); opacity: 0 } to { transform: scale(1); opacity: 1 } }
.dshv-sendcover {
  position: fixed; z-index: 10000;
  display: flex; align-items: center; justify-content: center;
  border-radius: 999px;
  pointer-events: none;
  color: #fff;
  background: linear-gradient(135deg, #4493f8, #1f6feb);
  box-shadow: 0 2px 10px rgba(31, 111, 235, 0.45);
  animation: dshv-cover-in 0.16s cubic-bezier(0.16, 1, 0.3, 1);
  transition: background 0.2s ease, box-shadow 0.2s ease;
}
.dshv-sendcover.cancel {
  background: linear-gradient(135deg, #f85149, #b62324);
  box-shadow: 0 2px 10px rgba(248, 81, 73, 0.5);
}
`

let styleInjected = false

function useStyle(css: string): void {
  useEffect(() => {
    if (styleInjected) return
    styleInjected = true
    const el = document.createElement('style')
    el.textContent = css
    document.head.appendChild(el)
  }, [css])
}

/** How many bars the press-to-talk waveform keeps in its rolling window. */
const WAVE_BARS = 28
/** Drag the pointer this far up (px) to arm cancel-on-release. */
const CANCEL_DRAG_PX = 80
/** Hold the mic this long (ms) before press-to-talk takes over from tap. */
const HOLD_THRESHOLD_MS = 260
/**
 * Keyboard holds need a longer threshold than pointer holds: the default
 * hotkey is a modifier, and a modifier pressed as part of a real shortcut
 * (Ctrl+C) must not open the recorder on the way there.
 */
const KEY_HOLD_THRESHOLD_MS = 600
/** Space reaches the recorder sooner: it is an intentional hold-to-talk key. */
const SPACE_HOLD_THRESHOLD_MS = 300

/** Which input started the current hold — they end differently. */
type HoldSource = 'pointer' | 'key'

/** Human-readable name for a `KeyboardEvent.key` hotkey. */
function hotkeyLabel(key: string): string {
  const mac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform ?? '')
  switch (key) {
    case 'Control':
      return mac ? '⌃' : 'Ctrl'
    case 'Alt':
      return mac ? '⌥' : 'Alt'
    case 'Meta':
      return mac ? '⌘' : 'Win'
    case 'Shift':
      return 'Shift'
    case ' ':
      return 'Space'
    default:
      return key
  }
}

/**
 * Press-to-talk overlay (Doubao/WeChat style): a live waveform above the
 * composer with release-to-send / slide-up-to-cancel affordances, the interim
 * transcript as it comes in, and a loading state for the final pass.
 */
function PressToTalkOverlay({
  levels,
  armedCancel,
  pending,
  partial,
  source,
  hotkey,
}: {
  levels: number[]
  armedCancel: boolean
  /** Released, waiting on the authoritative transcript from the host. */
  pending: boolean
  /** Interim transcript of the capture so far ('' until the first one lands). */
  partial: string
  source: HoldSource
  hotkey: string
}): React.ReactElement {
  const accent = armedCancel ? '#f85149' : '#2ea043'
  const bars = Array.from({ length: WAVE_BARS }, (_, i) => levels[i] ?? 0)
  return (
    <div className="dshv-ptt-backdrop">
      <div className={`dshv-ptt-card${armedCancel ? ' cancel' : ''}`}>
        <div className={`dshv-ptt-wave${pending ? ' frozen' : ''}`}>
          {bars.map((v, i) => (
            <span
              key={i}
              className="dshv-ptt-bar"
              style={{
                // 3px floor keeps the baseline visible during silence
                height: `${3 + v * 37}px`,
                background: accent,
                opacity: 0.45 + v * 0.55,
              }}
            />
          ))}
        </div>
        {partial && !armedCancel ? (
          // The interim text is a preview, not the transcript that will be
          // sent — dim it once the final pass is running to say so.
          <div className={`dshv-ptt-live${pending ? ' stale' : ''}`}>
            {partial}
            {pending ? null : <span className="dshv-ptt-caret" />}
          </div>
        ) : null}
        <div className="dshv-ptt-hint" style={{ color: armedCancel ? '#f85149' : '#8b949e' }}>
          {pending ? (
            <>
              <span className="dshv-ptt-spinner" />
              识别中…
            </>
          ) : armedCancel ? (
            '松开手指 取消发送'
          ) : source === 'key' ? (
            <>
              松开 <span className="dshv-kbd">{hotkeyLabel(hotkey)}</span> 发送 ·{' '}
              <span className="dshv-kbd">Esc</span> 取消
            </>
          ) : (
            '松开发送 · 上滑取消'
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Turn a getUserMedia rejection into something actionable.
 *
 * Browsers report permission problems through DOMException names, and the raw
 * message ("Permission denied") does not tell the user where to fix it.
 */
function micErrorMessage(err: unknown): string {
  const name = err instanceof DOMException ? err.name : ''
  const raw = err instanceof Error ? err.message : String(err)
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '麦克风被拒绝：请在浏览器地址栏的权限设置里允许麦克风'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '找不到麦克风设备：请检查系统输入设备'
    case 'NotReadableError':
      return '麦克风被其他程序占用'
    default:
      return raw ? `麦克风不可用：${raw}` : '麦克风不可用'
  }
}

/**
 * Mic glyph drawn over the composer send key while a hold is active.
 *
 * The send key's arrow icon lives inside the official InputBar, so it cannot
 * be swapped — this covers it with a matching circle instead, positioned from
 * the key's viewport box.
 */
function SendKeyMicCover({
  rect,
  armedCancel,
  pending,
}: {
  rect: { left: number; top: number; width: number; height: number }
  armedCancel: boolean
  /** Released, waiting on the transcript: the glyph becomes a spinner. */
  pending?: boolean
}): React.ReactElement {
  const size = Math.min(rect.width, rect.height)
  return (
    <div
      className={`dshv-sendcover${armedCancel ? ' cancel' : ''}`}
      style={{
        left: rect.left + (rect.width - size) / 2,
        top: rect.top + (rect.height - size) / 2,
        width: size,
        height: size,
      }}
    >
      {pending ? (
        <span
          className="dshv-cover-spin"
          style={{
            width: size * 0.46,
            height: size * 0.46,
            borderRadius: 999,
            border: '2px solid rgba(255, 255, 255, 0.35)',
            borderTopColor: '#fff',
            animation: 'dshv-spin 0.7s linear infinite',
          }}
        />
      ) : (
        <svg viewBox="0 0 24 24" width={size * 0.52} height={size * 0.52} aria-hidden="true"
          fill="none" stroke="#fff" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <path d="M12 19v3" />
        </svg>
      )}
    </div>
  )
}

/** Three bouncing bars, the classic "now speaking" visual. */
function EqualizerBars({ color, height = 12 }: { color: string; height?: number }): React.ReactElement {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 2, height, flexShrink: 0 }}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          style={{
            width: 3,
            height: '100%',
            borderRadius: 99,
            background: color,
            transformOrigin: 'bottom',
            animation: `dshv-eq 0.85s ease-in-out ${i * 0.18}s infinite`,
          }}
        />
      ))}
    </span>
  )
}

export function MicButton({ useSession, useInput, inputActions, skipPlayback, cancelTurn, subscribeAudio }: MicProps): React.ReactElement {
  const [asrState, setAsrState] = useState<AsrState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** The gesture that just ran expects a transcript; empty results get a hint. */
  const expectTranscriptRef = useRef(false)
  const engineRef = useRef<AsrEngine | null>(null)
  const configRef = useRef<AsrConfig | null>(null)
  const actionsRef = useRef(inputActions)
  const draftRef = useRef('')
  const runningRef = useRef(false)

  // --- press-to-talk (hold the mic, release to send, slide up to cancel) ---
  const [holding, setHolding] = useState(false)
  const [armedCancel, setArmedCancel] = useState(false)
  const [levels, setLevels] = useState<number[]>([])
  /** Interim transcript shown live in the overlay ('' before the first one). */
  const [partial, setPartial] = useState('')
  /** Released, still waiting on the authoritative transcript from the host. */
  const [pending, setPending] = useState(false)
  /**
   * Composer text before this utterance started. Interim results are painted
   * into the input box as `baseDraft + partial`, so typing before recording is
   * preserved and the final transcript replaces (not doubles) the preview.
   */
  const baseDraftRef = useRef('')
  /** What the live preview last wrote, or null when nothing is painted. */
  const paintedRef = useRef<string | null>(null)
  /** Call mode: keep listening again after every spoken reply. */
  const [playing, setPlaying] = useState(false)
  const [callMode, setCallMode] = useState(false)
  const callActiveRef = useRef(false)
  const callModeRef = useRef(false)
  const playingRef = useRef(false)
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [holdSource, setHoldSource] = useState<HoldSource>('pointer')
  const holdSourceRef = useRef<HoldSource | null>(null)
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const startYRef = useRef(0)
  const armedCancelRef = useRef(false)
  const holdingRef = useRef(false)
  /** Rebinding the two composer gestures takes effect immediately. */
  const shortcutsRef = useRef<ShortcutSettings>(shortcutSettings())
  const [shortcuts, setShortcutsState] = useState<ShortcutSettings>(() => shortcutSettings())
  /** A toggle key is down; only a clean keyup (no chord) arms the recorder. */
  const toggleCandidateRef = useRef(false)
  const toggleChordRef = useRef(false)
  /**
   * What to do when the next transcript lands: `true` = submit, `false` =
   * leave it in the composer even if host `autoSend` is on, `null` = follow
   * the host config (tap mode).
   */
  const submitOnTranscriptRef = useRef<boolean | null>(null)
  /** Swallow the click that trails a press-to-talk pointerup. */
  const suppressClickRef = useRef(false)
  /** Viewport box of the send key while held, for the mic-glyph cover. */
  const [sendRect, setSendRect] = useState<
    { left: number; top: number; width: number; height: number } | null
  >(null)

  const draft = useInput ? useInput((s: any) => (s === undefined ? undefined : s.draft)) : undefined
  const running = useSession ? useSession((s: any) => (s === undefined ? undefined : s.running)) : undefined
  const bargeRef = useRef({ skipPlayback, cancelTurn })

  useEffect(() => {
    bargeRef.current = { skipPlayback, cancelTurn }
  }, [skipPlayback, cancelTurn])
  useEffect(() => {
    actionsRef.current = inputActions
  }, [inputActions])
  useEffect(() => {
    const sync = (): void => {
      const next = shortcutSettings()
      shortcutsRef.current = next
      setShortcutsState(next)
    }
    sync()
    return subscribeShortcuts(sync)
  }, [])

  /** Drop a live preview that never became a transcript (cancel/failure). */
  const restorePaintedDraft = (): void => {
    if (paintedRef.current === null) return
    paintedRef.current = null
    draftRef.current = baseDraftRef.current
    const actions = actionsRef.current
    if (typeof actions?.setDraft === 'function') actions.setDraft(baseDraftRef.current)
  }
  const showNotice = (text: string): void => {
    setNotice(text)
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null
      setNotice(null)
    }, 3200)
  }
  useEffect(() => () => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
  }, [])
  useEffect(() => {
    if (draft !== undefined) draftRef.current = String(draft ?? '')
  }, [draft])
  useEffect(() => {
    runningRef.current = running === true
  }, [running])

  useEffect(() => {
    if (typeof subscribeAudio !== 'function') return
    const stop = subscribeAudio(s => {
      playingRef.current = s.playing
      setPlaying(s.playing)
    })
    return stop
  }, [subscribeAudio])

  /**
   * Call mode restart: reopen the mic once the assistant is done (audio
   * finished, or a turn that produced no audio). Only a loop the user started
   * restarts itself — an explicit stop clears `callActiveRef`.
   */
  const maybeRestartCall = (): void => {
    if (!callActiveRef.current) return
    if (!callModeRef.current) return
    if (playingRef.current || holdingRef.current) return
    if (engineRef.current === null || engineRef.current.state !== 'idle') return
    if (restartTimerRef.current !== null) clearTimeout(restartTimerRef.current)
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null
      const engine = engineRef.current
      if (!callActiveRef.current || engine === null || engine.state !== 'idle') return
      if (playingRef.current || holdingRef.current) return
      void engine.start().catch((e: unknown) => {
        setError(micErrorMessage(e))
        callActiveRef.current = false
      })
    }, 250)
  }

  useEffect(() => {
    // Playback just stopped: the assistant finished talking, listen again.
    if (!playing) maybeRestartCall()
  }, [playing])

  useEffect(() => {
    // No-audio turns (manual reply mode, failed synthesis): the turn ending is
    // the only signal that the reply is over.
    if (running !== true) maybeRestartCall()
  }, [running])

  useEffect(() => () => {
    callActiveRef.current = false
    if (restartTimerRef.current !== null) {
      clearTimeout(restartTimerRef.current)
      restartTimerRef.current = null
    }
  }, [])

  // load ASR config from the host once (retry while the host is still booting)
  useEffect(() => {
    let cancelled = false
    const boot = (attempt: number): void => {
      loadConfig()
      .then((c) => {
        if (cancelled) return
        setError(null)
        configRef.current = {
          ...c.asr,
          mode: c.asr.mode ?? 'toggle',
          callMode: c.asr.callMode === true,
        }
        // Shortcut keys are owned by the settings tab (localStorage), not the
        // host config, so a rebind applies without restarting DSH.
        // Pass the TTS playback as the echo reference: the ASR engine cancels
        // assistant audio before the barge-in VAD, so a loud TTS voice no
        // longer trips the mic (browser AEC is inconsistent across OSes).
        const engine = createAsrEngine(c.asr, c.basePath, getEchoReference)
        engine.onState((next) => {
          // Remember the composer baseline at the moment capture really starts;
          // call mode can restart the mic many times in one session.
          if (next === 'recording') {
            baseDraftRef.current = draftRef.current
            paintedRef.current = null
          }
          setAsrState(next)
        })
        // Barge-in: the leading edge of user speech silences the assistant
        // (always), and stops the running turn when one exists (the stop
        // button route). The same speech then records normally.
        engine.onSpeechStart(() => {
          const { skipPlayback: skip, cancelTurn: cancel } = bargeRef.current
          skip()
          if (runningRef.current) cancel()
        })
        engine.onSegment((text) => {
          // The authoritative transcript retires the live preview and closes
          // the release spinner — before any early return, or a composer
          // without setDraft would leave the overlay spinning forever.
          setPending(false)
          setPartial('')
          setSendRect(null)
          const actions = actionsRef.current
          if (!actions || typeof actions.setDraft !== 'function') return
          const trimmed = text.trim()
          if (!hasSpeechText(trimmed)) {
            // Nothing recognised (empty or punctuation-only): put the composer
            // back instead of leaving the interim preview frozen there.
            restorePaintedDraft()
            if (expectTranscriptRef.current) {
              expectTranscriptRef.current = false
              showNotice('未识别到任何语音，请再说一遍')
            }
            return
          }
          expectTranscriptRef.current = false
          // No interim text was painted (very short utterance): the composer
          // still holds the user's own draft, so use it as the baseline.
          const base = paintedRef.current === null ? draftRef.current : baseDraftRef.current
          const next = joinDraft(base, trimmed)
          baseDraftRef.current = next
          draftRef.current = next
          paintedRef.current = null
          actions.setDraft(next)
          // `true` from a released hold submits; `false` from a toggle stop
          // leaves the text for confirmation; `null` follows tap-mode config.
          const submitNow = submitOnTranscriptRef.current ?? c.asr.autoSend
          submitOnTranscriptRef.current = null
          if (submitNow && typeof actions.submit === 'function') {
            setTimeout(() => {
              try {
                actions.submit?.()
              } catch {
                // ignore
              }
              // Close the mic right after sending: leaving it open keeps
              // capturing the pause after the sentence into a second message.
              if (c.asr.stopAfterSend) void engine.stop().catch(() => undefined)
            }, 60)
          }
        })
        engineRef.current = engine
        const stored = readCallMode()
        const want = stored ?? (c.asr.callMode === true)
        callModeRef.current = want
        setCallMode(want)
        if (want) {
          callActiveRef.current = true
          // The switch was already on when the page loaded: start listening.
          setTimeout(() => {
            const e = engineRef.current
            if (e && e.state === 'idle') {
              expectTranscriptRef.current = false
              void e.start().catch((failure: unknown) => {
                setError(micErrorMessage(failure))
                callActiveRef.current = false
              })
            }
          }, 0)
        }
      })
      .catch((e) => {
        if (cancelled) return
        // Surface the failure immediately, then keep retrying quietly: the
        // host frequently has not mounted its routes yet during app startup,
        // and a single failed /config used to leave the mic dead for good.
        if (attempt === 0) setError(String(e))
        if (attempt < 10) {
          setTimeout(() => {
            if (!cancelled) boot(attempt + 1)
          }, 1000)
          return
        }
        setError(String(e))
      })
    }
    boot(0)
    return () => {
      cancelled = true
      void engineRef.current?.stop()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    if (error === null) return
    const t = setTimeout(() => setError(null), 4000)
    return () => clearTimeout(t)
  }, [error])

  /**
   * Start or stop continuous dictation.
   *
   * `onTranscript` decides what happens when the final text lands:
   * - `null`: follow `asr.autoSend` (tap-the-mic behaviour)
   * - `false`: leave it in the composer (the Control toggle contract)
   */
  const toggleDictation = async (onTranscript: boolean | null): Promise<void> => {
    const engine = engineRef.current
    if (!engine) return
    setError(null)
    setNotice(null)
    try {
      submitOnTranscriptRef.current = onTranscript
      if (engine.state === 'idle') {
        callActiveRef.current = false
        expectTranscriptRef.current = true
        // Starting while a reply is being read should silence it at once
        // instead of waiting for the barge-in VAD to catch the first word.
        if (playingRef.current) bargeRef.current.skipPlayback()
        await engine.start()
      } else {
        callActiveRef.current = false
        await engine.stop()
        // A toggle stop with no final callback still deserves feedback.
        if (expectTranscriptRef.current) {
          expectTranscriptRef.current = false
          showNotice('未识别到任何语音，请再说一遍')
        }
      }
    } catch (e) {
      submitOnTranscriptRef.current = null
      expectTranscriptRef.current = false
      setError(String(e instanceof Error ? e.message : e))
    }
  }

  const toggle = async (): Promise<void> => {
    // A completed press-to-talk still produces a click on pointerup; that
    // click must not toggle continuous dictation back on.
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    await toggleDictation(null)
  }

  const toggleCall = (): void => {
    const next = !callModeRef.current
    callModeRef.current = next
    setCallMode(next)
    writeCallMode(next)
    const engine = engineRef.current
    if (next) {
      callActiveRef.current = true
      // Turning the switch on means "listen now"; if a reply is still playing
      // the playback-end effect will reopen the mic instead.
      if (engine && engine.state === 'idle' && !playingRef.current) {
        expectTranscriptRef.current = false
        void engine.start().catch((failure: unknown) => {
          setError(micErrorMessage(failure))
          callActiveRef.current = false
        })
      }
      return
    }
    callActiveRef.current = false
    if (engine && engine.state !== 'idle') void engine.stop().catch(() => undefined)
  }

  // Feed the waveform only while the overlay is up: the level callback fires
  // every 64ms, so an always-on subscription would re-render the composer.
  useEffect(() => {
    const engine = engineRef.current
    if (!holding || !engine) return
    setLevels([])
    return engine.onLevel((level) => {
      setLevels((prev) => {
        const next = prev.length < WAVE_BARS ? [...prev, level] : [...prev.slice(1), level]
        return next
      })
    })
  }, [holding])

  // Live transcript: paint interim results straight into the composer, so the
  // user sees the sentence grow while speaking (the overlay uses the same
  // `partial`). Subscription lifetime == capture lifetime, which keeps the
  // extra recognizer passes off the idle path.
  useEffect(() => {
    const engine = engineRef.current
    const listening = holding || asrState === 'recording'
    if (!listening || !engine || typeof engine.onPartial !== 'function') return
    setPartial('')
    return engine.onPartial((text) => {
      setPartial(hasSpeechText(text) ? text : '')
      const actions = actionsRef.current
      if (typeof actions?.setDraft !== 'function') return
      const base = baseDraftRef.current
      if (!hasSpeechText(text)) {
        // Punctuation-only interim: keep the user's original draft, do not paint
        // a stray dot into the composer.
        if (paintedRef.current !== null) {
          paintedRef.current = null
          draftRef.current = base
          actions.setDraft(base)
        }
        return
      }
      const next = joinDraft(base, text)
      paintedRef.current = next
      actions.setDraft(next)
    })
  }, [holding, asrState])

  /**
   * Close the release spinner when no transcript is coming.
   *
   * An empty recognition result or a failed host round trip never fires
   * onSegment, and a hold below the intelligibility floor is dropped without
   * a transcription pass at all — in both cases the engine's only signal is
   * the state edge back to `idle`.
   */
  useEffect(() => {
    if (!pending) return
    if (asrState === 'transcribing' || asrState === 'loading-model') return
    const grace = asrState === 'idle' ? 220 : 12000
    const t = setTimeout(() => {
      setPending(false)
      setPartial('')
      restorePaintedDraft()
      setSendRect(null)
      submitOnTranscriptRef.current = null
      if (expectTranscriptRef.current) {
        expectTranscriptRef.current = false
        showNotice('未识别到任何语音，请再说一遍')
      }
    }, grace)
    return () => clearTimeout(t)
  }, [pending, asrState])

  const endHold = (cancel: boolean): void => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    if (!holdingRef.current) {
      // The hold never engaged (a tap, or a hotkey released early).
      holdSourceRef.current = null
      return
    }
    const source = holdSourceRef.current
    holdingRef.current = false
    holdSourceRef.current = null
    // Only a pointer hold leaves a trailing click on the send key. A keyboard
    // release has none, so setting the flag there would swallow the user's
    // next real click on send.
    if (source === 'pointer') suppressClickRef.current = true
    setHolding(false)
    setArmedCancel(false)
    armedCancelRef.current = false
    const engine = engineRef.current
    if (cancel) {
      setSendRect(null)
      setPartial('')
      restorePaintedDraft()
      setPending(false)
      submitOnTranscriptRef.current = null
      expectTranscriptRef.current = false
      void engine?.cancel()
      return
    }
    // Keep the overlay (and the send-key cover) up while the host runs the
    // final pass: releasing into an empty composer with no feedback reads as
    // a dropped recording.
    setPending(true)
    submitOnTranscriptRef.current = true
    void engine?.stop()
  }

  /**
   * Arm the hold timer; shared by the mic button, the composer send key and
   * the keyboard shortcuts.
   *
   * `overlayTarget` is the element whose face should be replaced by the mic
   * glyph once the hold engages (the send key — its arrow icon belongs to the
   * official InputBar and can only be covered, not swapped).
   */
  const beginHold = (
    clientY: number,
    capture?: (() => void) | undefined,
    overlayTarget?: () => HTMLElement | null,
    source: HoldSource = 'pointer',
    thresholdMs: number = HOLD_THRESHOLD_MS,
  ): void => {
    if (engineRef.current === null) return
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current)
    startYRef.current = clientY
    holdSourceRef.current = source
    capture?.()
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null
      holdingRef.current = true
      setHoldSource(source)
      setHolding(true)
      setPending(false)
      setPartial('')
      setError(null)
      setNotice(null)
      expectTranscriptRef.current = true
      const target = overlayTarget?.()
      if (target) {
        const r = target.getBoundingClientRect()
        setSendRect({ left: r.left, top: r.top, width: r.width, height: r.height })
      }
      void engineRef.current?.start({ hold: true }).catch((err: unknown) => {
        // Most failures here are getUserMedia denials. Silently closing the
        // overlay looks like "press-to-talk does nothing", so surface the
        // reason in the overlay itself before tearing it down.
        setError(micErrorMessage(err))
        expectTranscriptRef.current = false
        holdingRef.current = false
        holdSourceRef.current = null
        setHolding(false)
        setSendRect(null)
      })
    }, thresholdMs)
  }

  const moveHold = (clientY: number): void => {
    if (!holdingRef.current) return
    // A keyboard hold has no pointer geometry: it cancels with Escape.
    if (holdSourceRef.current === 'key') return
    const armed = startYRef.current - clientY > CANCEL_DRAG_PX
    if (armed !== armedCancelRef.current) {
      armedCancelRef.current = armed
      setArmedCancel(armed)
    }
  }

  const holdProps = {
    onPointerDown: (e: React.PointerEvent) => {
      beginHold(e.clientY, () => {
        // Keep receiving move/up after the pointer leaves the button bounds.
        try {
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        } catch {
          // capture is best-effort (jsdom / older browsers)
        }
      })
    },
    onPointerMove: (e: React.PointerEvent) => moveHold(e.clientY),
    onPointerUp: () => {
      if (holdSourceRef.current === 'key') return
      endHold(armedCancelRef.current)
    },
    onPointerCancel: () => {
      if (holdSourceRef.current === 'key') return
      endHold(true)
    },
  }

  // --- press-to-talk on the composer's own send key (Doubao-style) ---
  //
  // The send button belongs to the official InputBar and is not exposed as a
  // slot, but this component mounts into `conversation.input.activity`, a
  // sibling of `.standardControls` inside the same `.trailing` container — so
  // it can be located from the DOM and augmented with native listeners.
  //
  // Listeners go on the container, not the button: with an empty draft the
  // send key is `disabled`, and disabled controls dispatch no pointer events
  // (that is exactly when press-to-talk matters most). Presses are matched
  // against the button's bounding box instead.
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  /**
   * Locate the send key by walking up from our own button until an ancestor
   * holds a different button — the slot may wrap entries in a div, so the
   * immediate parent is not necessarily the trailing container. The send key
   * is the last button in DOM order there (model seat, context meter and the
   * optional stop button all precede it).
   */
  const findSendKey = (): HTMLElement | null => {
    const anchor = anchorRef.current
    if (!anchor) return null
    let node = anchor.parentElement
    for (let depth = 0; node && depth < 4; depth++) {
      const buttons = Array.from(node.querySelectorAll('button')).filter(
        // Our own slot buttons sit in the same trailing cluster; the send key
        // is the last button that does not belong to the voice plugin.
        (b) => b !== anchor && !anchor.contains(b) && b.getAttribute('data-dshv') === null,
      )
      if (buttons.length > 0) return buttons[buttons.length - 1] as HTMLElement
      node = node.parentElement
    }
    return null
  }
  // The window listeners are installed once, so they must not capture this
  // render's closures — route every call through refs that stay current.
  const findSendKeyRef = useRef(findSendKey)
  findSendKeyRef.current = findSendKey
  const beginHoldRef = useRef(beginHold)
  beginHoldRef.current = beginHold
  const moveHoldRef = useRef(moveHold)
  moveHoldRef.current = moveHold
  const endHoldRef = useRef(endHold)
  endHoldRef.current = endHold

  useEffect(() => {
    const onDown = (e: PointerEvent): void => {
      const key = findSendKeyRef.current()
      if (!key) return
      const r = key.getBoundingClientRect()
      const hit =
        e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
      if (!hit) return
      beginHoldRef.current(e.clientY, undefined, () => findSendKeyRef.current())
    }
    const onMove = (e: PointerEvent): void => moveHoldRef.current(e.clientY)
    const onUp = (): void => {
      if (holdSourceRef.current === 'key') return
      endHoldRef.current(armedCancelRef.current)
    }
    const onCancel = (): void => {
      if (holdSourceRef.current === 'key') return
      endHoldRef.current(true)
    }
    /** A completed hold must not also trigger the send key's own click. */
    const onClick = (e: MouseEvent): void => {
      if (!suppressClickRef.current) return
      const key = findSendKeyRef.current()
      const target = e.target as Node | null
      if (!key || !target || !(key === target || key.contains(target))) return
      suppressClickRef.current = false
      e.preventDefault()
      e.stopImmediatePropagation()
    }

    // Window-level: the press starts on a disabled button (no events of its
    // own) and the pointer usually leaves the 30px hit box while dragging.
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('click', onClick, true)
    }
  }, [])

  // --- keyboard shortcuts -------------------------------------------------
  //
  // Hold-to-talk on Space is the fast path; a bare Control press toggles
  // continuous dictation. Both are scoped to the composer card, and both are
  // rebindable from the settings tab — the window listeners read from refs so
  // a rebind applies without reinstalling them.
  const composerFocused = (): boolean => {
    const card = anchorRef.current?.closest('[data-composer-card]')
    const active = document.activeElement
    return card !== null && active instanceof Node && card.contains(active)
  }
  /** A quick tap of a printable hold key must still produce that character. */
  const insertShortcutCharacter = (key: string): void => {
    if (key !== ' ' && key.length !== 1) return
    const active = document.activeElement
    if (!(active instanceof HTMLElement)) return
    if (!active.isContentEditable && active.tagName !== 'TEXTAREA') return
    const text = key === ' ' ? ' ' : key
    let inserted = false
    try { inserted = document.execCommand('insertText', false, text) } catch { /* older hosts */ }
    if (inserted) return
    const actions = actionsRef.current
    if (typeof actions?.setDraft !== 'function') return
    const next = draftRef.current + text
    draftRef.current = next
    actions.setDraft(next)
  }
  const toggleDictationRef = useRef(toggleDictation)
  toggleDictationRef.current = toggleDictation

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.isComposing) return
      const keys = shortcutsRef.current
      // A held Space owns the keyboard until release: any other key means the
      // user is typing/chording, so discard rather than send a stray capture.
      if (holdSourceRef.current === 'key') {
        if (e.key === keys.hold) return
        endHoldRef.current(true)
        return
      }
      if (!composerFocused()) return
      // The toggle acts on keyup so Ctrl+C / Ctrl+V never start a recording.
      if (e.key === keys.toggle && !e.repeat) {
        toggleCandidateRef.current = true
        toggleChordRef.current = false
        // A printable toggle key must not also type its character.
        if (keys.toggle.length === 1) e.preventDefault()
        return
      }
      if (toggleCandidateRef.current) toggleChordRef.current = true
      if (e.key !== keys.hold || e.repeat) return
      if (toggleCandidateRef.current) return
      // Space crossed with a modifier is a normal composer shortcut, not PTT.
      if (keys.hold === ' ' && (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey)) return
      if (keys.hold.length === 1) e.preventDefault()
      const engine = engineRef.current
      if (engine === null || engine.state !== 'idle') return
      beginHoldRef.current(
        0,
        undefined,
        () => findSendKeyRef.current(),
        'key',
        keys.hold === ' ' ? SPACE_HOLD_THRESHOLD_MS : KEY_HOLD_THRESHOLD_MS,
      )
    }
    const onKeyUp = (e: KeyboardEvent): void => {
      const keys = shortcutsRef.current
      if (holdSourceRef.current === 'key') {
        if (e.key !== keys.hold) return
        const engaged = holdingRef.current
        endHoldRef.current(false)
        // The timer had not fired yet: this was a plain tap of Space (or the
        // rebound printable key), so put the character back.
        if (!engaged) insertShortcutCharacter(keys.hold)
        return
      }
      if (e.key === keys.toggle && toggleCandidateRef.current) {
        if (holdSourceRef.current !== null) {
          toggleCandidateRef.current = false
          toggleChordRef.current = false
          return
        }
        const chord = toggleChordRef.current
        toggleCandidateRef.current = false
        toggleChordRef.current = false
        if (!chord) void toggleDictationRef.current(false)
      }
    }
    // Losing focus mid-hold (cmd-tab) never delivers the keyup, which would
    // leave the recorder running behind another window.
    const onBlur = (): void => {
      if (holdSourceRef.current === 'key') endHoldRef.current(true)
      toggleCandidateRef.current = false
      toggleChordRef.current = false
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  useStyle(UI_CSS)

  // Icon-only chrome still needs a readable state for assistive tech (and the
  // component tests): painted labels made the two buttons look foreign.
  const label = error
    ? 'voice error'
    : asrState === 'idle'
      ? 'mic'
      : STATE_LABEL[asrState].replace('voice: ', '')

  const busy = asrState === 'transcribing' || asrState === 'loading-model'
  const micState = error ? 'error' : busy ? 'busy' : asrState === 'recording' ? 'recording' : 'idle'
  const indicator = busy ? (
    <span className="dshv-spinner" />
  ) : asrState === 'recording' ? (
    <IconStopFillRegular size={14} />
  ) : (
    <IconMicrophoneOutlineRegular size={18} />
  )


  return (
    <>
      {holding || pending ? (
        <PressToTalkOverlay
          levels={levels}
          armedCancel={armedCancel}
          pending={pending}
          partial={partial}
          source={holdSource}
          hotkey={shortcuts.hold}
        />
      ) : null}
      {(holding || pending) && sendRect ? (
        <SendKeyMicCover rect={sendRect} armedCancel={armedCancel} pending={pending} />
      ) : null}
      {error ? (
        <div className="dshv-toast">{error}</div>
      ) : notice ? (
        <div className="dshv-toast" data-tone="info" role="status">{notice}</div>
      ) : null}
      <span className="dshv-composer-voice">
        <Tooltip
          label={callMode ? '通话模式已开启：回答结束后自动继续聆听' : '通话模式：开启后免按住，自动接着聆听'}
          side="top"
          portal
        >
          <span className="dshv-tip-anchor">
            <button
              className="dshv-icon-btn"
              data-dshv="call"
              data-active={callMode ? 'true' : undefined}
              onClick={toggleCall}
              aria-label={callMode ? '关闭通话模式' : '开启通话模式'}
              aria-pressed={callMode}
            >
              <svg className="dshv-line-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l2.02-2.02a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
            </button>
          </span>
        </Tooltip>
        {playing ? (
          <Tooltip label="停止朗读" side="top" portal>
            <span className="dshv-tip-anchor">
              <button
                className="dshv-icon-btn dshv-stop-speech"
                data-dshv="stop-speech"
                onClick={skipPlayback}
                aria-label="停止朗读"
              >
                <IconStopFillRegular size={14} />
              </button>
            </span>
          </Tooltip>
        ) : null}
        <Tooltip
          label={
            error ??
            `${STATE_TOOLTIP[asrState]}${asrState === 'idle' ? `（按住 ${hotkeyLabel(shortcuts.hold)} 说话，按 ${hotkeyLabel(shortcuts.toggle)} 开/停）` : ''}`
          }
          side="top"
          portal
        >
          <span className="dshv-tip-anchor">
            <button
              ref={anchorRef}
              className="dshv-icon-btn dshv-mic"
              data-state={micState}
              data-dshv="mic"
              onClick={toggle}
              {...holdProps}
              aria-label={error ?? (asrState === 'recording' ? '停止听写' : STATE_LABEL[asrState])}
            >
              {indicator}
              <span className="dshv-visually-hidden">
                {holding ? (armedCancel ? '松开取消' : '松开发送') : label}
              </span>
            </button>
          </span>
        </Tooltip>
      </span>
    </>
  )
}
