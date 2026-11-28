import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
const MP3_MAGIC = 255;
function assertMp3(buf, provider) {
  if (buf.length === 0 || buf[0] !== MP3_MAGIC) {
    throw new Error(`${provider} returned a non-MP3 body`);
  }
  return buf;
}
class EdgeTtsProvider {
  id = "edge";
  tts = new MsEdgeTTS();
  ready = null;
  activeVoice = null;
  async synthesize(req) {
    await this.ensureReady(req.voice);
    const { audioStream } = await this.tts.toStream(req.text, req.prosody);
    const chunks = [];
    for await (const chunk of audioStream) chunks.push(chunk);
    return assertMp3(Buffer.concat(chunks), "edge");
  }
  prewarm(voice, prosody) {
    void this.ensureReady(voice).catch(() => void 0);
  }
  async ensureReady(voice) {
    if (this.ready !== null && voice === this.activeVoice) return this.ready;
    if (this.ready !== null) {
      this.ready = null;
      await this.tts.close().catch(() => void 0);
    }
    this.activeVoice = voice;
    this.ready = this.tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
      wordBoundaryEnabled: false,
      sentenceBoundaryEnabled: false
    }).catch((e) => {
      this.ready = null;
      throw e;
    });
    return this.ready;
  }
  async close() {
    this.ready = null;
    this.activeVoice = null;
    await this.tts.close();
  }
}
class OpenAiTtsProvider {
  id = "openai-compatible";
  baseUrl;
  apiKey;
  model;
  format;
  timeoutMs;
  constructor(options) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.format = options.responseFormat ?? "mp3";
    this.timeoutMs = options.timeoutMs ?? 3e4;
  }
  async synthesize(req) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/audio/speech`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}
        },
        body: JSON.stringify({
          model: this.model,
          input: req.text,
          voice: req.voice,
          response_format: this.format,
          speed: req.prosody.rate
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        const suffix = detail ? ": " + detail.slice(0, 180) : "";
        throw new Error(`${this.id} HTTP ${res.status}${suffix}`);
      }
      const bytes = Buffer.from(await res.arrayBuffer());
      if (this.format !== "mp3") return bytes;
      return assertMp3(bytes, this.id);
    } finally {
      clearTimeout(timer);
    }
  }
  async close() {
  }
}
export {
  EdgeTtsProvider,
  OpenAiTtsProvider
};
