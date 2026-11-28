import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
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
  engines = /* @__PURE__ */ new Map();
  prosody;
  /** LRU-ish cache of synthesized MP3s, keyed by language + text. */
  cache = /* @__PURE__ */ new Map();
  cacheBytes = 0;
  constructor(options = {}) {
    this.voices = {
      zh: options.voice ?? "zh-CN-XiaoxiaoNeural",
      en: options.voiceEn ?? "en-US-AriaNeural"
    };
    this.prosody = { rate: 1, volume: 100, ...options.prosody };
  }
  engineFor(lang) {
    let engine = this.engines.get(lang);
    if (!engine) {
      engine = { tts: new MsEdgeTTS(), ready: null };
      this.engines.set(lang, engine);
    }
    return engine;
  }
  /** Initialize one voice's Edge TTS WebSocket once (re-runnable after close). */
  async ensureReady(lang) {
    const engine = this.engineFor(lang);
    if (engine.ready) return engine.ready;
    engine.ready = engine.tts.setMetadata(this.voices[lang], OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
      wordBoundaryEnabled: false,
      sentenceBoundaryEnabled: false
    }).catch((e) => {
      engine.ready = null;
      throw e;
    });
    return engine.ready;
  }
  cacheKey(item) {
    const voice = this.voices[item.lang];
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
    if (voice === this.voices.zh && voiceEn === this.voices.en) return;
    this.voices = { zh: voice, en: voiceEn };
    for (const engine of this.engines.values()) {
      engine.ready = null;
      void engine.tts.close().catch(() => void 0);
    }
    this.engines.clear();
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
  /** Open the Edge TTS socket before the first sentence needs it. */
  prewarm(lang = "zh") {
    void this.ensureReady(lang).catch(() => void 0);
  }
  subscribe(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  /** Enqueue one sentence for a session; starts the pump if idle. */
  enqueue(sessionId, text, dedupeKey) {
    const runs = splitByLanguage(text);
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
        await this.ensureReady(item.lang);
        q.failures = 0;
        q.pending.shift();
        try {
          const { audioStream } = await this.engineFor(item.lang).tts.toStream(item.text, this.prosody);
          const chunks = [];
          for await (const chunk of audioStream) {
            chunks.push(chunk);
          }
          const buf = Buffer.concat(chunks);
          if (buf.length === 0 || buf[0] !== MP3_MAGIC) continue;
          this.remember(key, buf);
          this.emitFrame(sessionId, q, item, buf);
        } catch (e) {
          console.warn(`[dsh-voice] synthesis failed: ${String(e)}`);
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
    for (const engine of this.engines.values()) {
      await engine.tts.close();
      engine.ready = null;
    }
  }
}
export {
  TtsQueue,
  splitByLanguage
};
