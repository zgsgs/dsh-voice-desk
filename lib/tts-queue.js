import { EdgeTtsProvider } from "./tts-provider.js";
const MP3_MAGIC = 255;
const RETRY_BASE_MS = 1e3;
const RETRY_MAX_MS = 3e4;
const MAX_RETRIES = 5;
const CACHE_MAX_ENTRIES = 32;
const CACHE_MAX_BYTES = 12 * 1024 * 1024;
const CJK_CHAR = /[\u3400-\u4dbf\u4e00-\u9fff]/;
const LATIN_CHAR = /[A-Za-z]/;
const MIN_EN_LETTERS = 4;
const SPEECH_DEDUPE_MS = 5e3;
function splitByLanguage(text) {
  const chunks = [];
  let buf = "";
  let current = null;
  const flush = () => {
    if (buf) chunks.push(buf);
    buf = "";
  };
  for (const ch of text) {
    let script = null;
    if (CJK_CHAR.test(ch)) script = "zh";
    else if (LATIN_CHAR.test(ch)) script = "en";
    if (script === null) {
      buf += ch;
      continue;
    }
    if (current !== null && script !== current) flush();
    current = script;
    buf += ch;
  }
  flush();
  const runs = [];
  for (const chunk of chunks) {
    const letters = (chunk.match(/[A-Za-z]/g) ?? []).length;
    const cjk = (chunk.match(new RegExp(CJK_CHAR.source, "g")) ?? []).length;
    let lang;
    if (letters === 0 && cjk === 0) {
      lang = runs[runs.length - 1]?.lang ?? "zh";
    } else {
      lang = letters >= MIN_EN_LETTERS && cjk === 0 ? "en" : "zh";
    }
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    const prev = runs[runs.length - 1];
    if (prev && prev.lang === lang) prev.text += trimmed;
    else runs.push({ text: trimmed, lang });
  }
  return runs;
}
class TtsQueue {
  queues = /* @__PURE__ */ new Map();
  /** Last whole-reply key spoken per session, for duplicate-stream damping. */
  recentSpeech = /* @__PURE__ */ new Map();
  listeners = /* @__PURE__ */ new Set();
  voices;
  /** Primary first; later entries are fallbacks (Edge -> paid/local, etc.). */
  providers;
  /** One voice for both scripts: no per-run socket or voice switch. */
  singleVoice;
  /** Voice sent to a custom provider; empty falls back to the Edge voice. */
  providerVoice;
  prosody;
  /** LRU-ish cache of synthesized MP3s, keyed by language + text. */
  cache = /* @__PURE__ */ new Map();
  cacheBytes = 0;
  constructor(options = {}) {
    this.voices = {
      zh: options.voice ?? "zh-CN-XiaoxiaoNeural",
      en: options.voiceEn ?? "en-US-AriaNeural"
    };
    this.singleVoice = options.singleVoice !== false;
    this.prosody = { rate: 1, volume: 100, ...options.prosody };
    this.providerVoice = options.providerVoice?.trim() ?? "";
    this.providers = Array.isArray(options.provider) ? options.provider : options.provider ? [options.provider] : [new EdgeTtsProvider()];
  }
  voiceFor(item, provider) {
    const edgeVoice = this.singleVoice ? this.voices.zh : this.voices[item.lang];
    if (provider.id === "edge") return edgeVoice;
    return this.providerVoice || edgeVoice;
  }
  /** Runtime provider voice change; Edge voices keep their own slot. */
  updateProviderVoice(voice) {
    const next = voice.trim();
    if (next === this.providerVoice) return;
    this.providerVoice = next;
    this.clearCache();
  }
  /**
   * Try the primary provider, then each fallback. Edge is free but has no SLA;
   * one 429 must not silence the whole reply when a paid/local backend is set.
   */
  async synthesize(item) {
    let last = new Error("no TTS provider configured");
    for (const provider of this.providers) {
      try {
        return await provider.synthesize({
          text: item.text,
          voice: this.voiceFor(item, provider),
          prosody: this.prosody
        });
      } catch (e) {
        last = e;
        console.warn(`[dsh-voice] ${provider.id} synthesis failed: ${String(e)}`);
      }
    }
    throw last;
  }
  cacheKey(item) {
    const voice = this.providerVoice || this.voices[item.lang];
    return `${item.lang}\0${voice}\0${this.prosody.rate}\0${this.prosody.volume}\0${item.text}`;
  }
  remember(key, audio) {
    if (audio.length > CACHE_MAX_BYTES) return;
    const previous = this.cache.get(key);
    if (previous) this.cacheBytes -= previous.length;
    this.cache.delete(key);
    this.cache.set(key, audio);
    this.cacheBytes += audio.length;
    while (this.cache.size > CACHE_MAX_ENTRIES || this.cacheBytes > CACHE_MAX_BYTES) {
      const oldest = this.cache.keys().next().value;
      if (oldest === void 0) break;
      const dropped = this.cache.get(oldest);
      this.cache.delete(oldest);
      if (dropped) this.cacheBytes -= dropped.length;
    }
  }
  emitFrame(sessionId, q, item, audio) {
    if (item.epoch !== q.epoch) return;
    const frame = {
      sessionId,
      seq: q.seq++,
      text: item.text,
      audio: audio.toString("base64")
    };
    for (const fn of this.listeners) {
      try {
        fn(frame);
      } catch {
      }
    }
  }
  /** Switch voices; old sockets are closed and the audio cache is dropped. */
  updateVoices(voice, voiceEn) {
    const voiceChanged = voice !== this.voices.zh;
    if (!voiceChanged && voiceEn === this.voices.en) return;
    this.voices = { zh: voice, en: voiceEn };
    if (this.singleVoice && !voiceChanged) return;
    for (const provider of this.providers) {
      void provider.close().catch(() => void 0);
    }
    this.clearCache();
  }
  /** Swap the backend chain (Edge <-> paid/local) without restarting DSH. */
  updateProviders(providers) {
    const previous = this.providers.slice();
    this.providers.length = 0;
    this.providers.push(...providers);
    for (const provider of previous) void provider.close().catch(() => void 0);
    this.clearCache();
  }
  /** Change rate / volume; cached audio is no longer valid. */
  updateProsody(patch) {
    const next = { ...this.prosody, ...patch };
    if (next.rate === this.prosody.rate && next.volume === this.prosody.volume) return;
    this.prosody = next;
    this.clearCache();
  }
  clearCache() {
    this.cache.clear();
    this.cacheBytes = 0;
  }
  /** Open the primary provider before the first sentence needs it. */
  prewarm(lang = "zh") {
    const edgeVoice = this.singleVoice ? this.voices.zh : this.voices[lang];
    for (const provider of this.providers) {
      const voice = provider.id === "edge" ? edgeVoice : this.providerVoice || edgeVoice;
      try {
        provider.prewarm?.(voice, this.prosody);
      } catch {
      }
    }
  }
  subscribe(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  /** Enqueue one sentence for a session; starts the pump if idle. */
  enqueue(sessionId, text, dedupeKey) {
    const runs = this.singleVoice ? [{ text, lang: "zh" }] : splitByLanguage(text);
    if (runs.length === 0) return;
    if (dedupeKey !== void 0) {
      const now = Date.now();
      const previous = this.recentSpeech.get(sessionId);
      if (previous && previous.key === dedupeKey && now - previous.at < SPEECH_DEDUPE_MS) return;
      this.recentSpeech.set(sessionId, { key: dedupeKey, at: now });
    }
    let q = this.queues.get(sessionId);
    if (!q) {
      q = {
        pending: [],
        busy: false,
        seq: 0,
        epoch: 0,
        failures: 0,
        retry: null
      };
      this.queues.set(sessionId, q);
    }
    for (const run of runs) q.pending.push({ text: run.text, lang: run.lang, epoch: q.epoch });
    void this.pump(sessionId, q);
  }
  /**
   * Drop all pending sentences and invalidate the in-flight synthesis for
   * one session (barge-in). Sentences enqueued after this call get the new
   * epoch and play normally.
   */
  cancel(sessionId) {
    const q = this.queues.get(sessionId);
    if (q) {
      q.epoch++;
      q.pending.length = 0;
      this.clearRetry(q);
    }
  }
  /** Cancel every session: the global "stop reading" action. */
  cancelAll() {
    for (const q of this.queues.values()) {
      q.epoch++;
      q.pending.length = 0;
      this.clearRetry(q);
    }
  }
  /** Snapshot for the service status call. */
  stats() {
    let pending = 0;
    let activeSessions = 0;
    for (const q of this.queues.values()) {
      pending += q.pending.length;
      if (q.busy || q.pending.length > 0) activeSessions++;
    }
    return { pending, activeSessions };
  }
  /** Stop the backoff timer (if any) and let a fresh enqueue pump at once. */
  clearRetry(q) {
    if (q.retry !== null) {
      clearTimeout(q.retry);
      q.retry = null;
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
  scheduleRetry(sessionId, q) {
    if (q.pending.length === 0) return;
    q.failures++;
    if (q.failures > MAX_RETRIES) {
      console.warn(
        `[dsh-voice] TTS still unavailable, dropping ${q.pending.length} pending sentence(s)`
      );
      q.pending.length = 0;
      q.failures = 0;
      return;
    }
    const delay = Math.min(RETRY_BASE_MS * 2 ** (q.failures - 1), RETRY_MAX_MS);
    this.clearRetry(q);
    q.retry = setTimeout(() => {
      q.retry = null;
      void this.pump(sessionId, q);
    }, delay);
    q.retry.unref?.();
  }
  async pump(sessionId, q) {
    if (q.busy || q.retry !== null) return;
    q.busy = true;
    try {
      while (q.pending.length > 0) {
        const item = q.pending[0];
        if (item.epoch !== q.epoch) {
          q.pending.shift();
          continue;
        }
        const key = this.cacheKey(item);
        const cached = this.cache.get(key);
        if (cached) {
          q.pending.shift();
          q.failures = 0;
          this.remember(key, cached);
          this.emitFrame(sessionId, q, item, cached);
          continue;
        }
        try {
          const buf = await this.synthesize(item);
          q.failures = 0;
          q.pending.shift();
          if (buf.length === 0 || buf[0] !== MP3_MAGIC) continue;
          this.remember(key, buf);
          this.emitFrame(sessionId, q, item, buf);
        } catch (e) {
          console.warn(`[dsh-voice] TTS unavailable: ${String(e)}`);
          this.scheduleRetry(sessionId, q);
          return;
        }
      }
    } catch (e) {
      console.warn(`[dsh-voice] TTS unavailable: ${String(e)}`);
      this.scheduleRetry(sessionId, q);
    } finally {
      q.busy = false;
    }
  }
  async close() {
    for (const q of this.queues.values()) this.clearRetry(q);
    for (const provider of this.providers) await provider.close();
  }
}
export {
  TtsQueue,
  splitByLanguage
};
