window.__ModuleLoader__.load({ id: "@zgsgs/dsh-voice", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client.tsx
var client_exports = {};
__export(client_exports, {
  DEFAULT_SHORTCUTS: () => DEFAULT_SHORTCUTS,
  MicButton: () => MicButton,
  ReplayButton: () => ReplayButton,
  ReplySummary: () => ReplySummary,
  VoiceSettings: () => VoiceSettings,
  __clearFrameClaims: () => __clearFrameClaims,
  __resetShortcutCache: () => __resetShortcutCache,
  __resetVoiceConfigCache: () => __resetVoiceConfigCache,
  apply: () => apply,
  inject: () => inject,
  readMode: () => readMode,
  resetShortcut: () => resetShortcut,
  setReadMode: () => setReadMode,
  setShortcut: () => setShortcut,
  setSummaryEnabled: () => setSummaryEnabled,
  setSummaryPosition: () => setSummaryPosition,
  shortcutSettings: () => shortcutSettings,
  subscribeReadMode: () => subscribeReadMode,
  subscribeShortcuts: () => subscribeShortcuts,
  subscribeSummarySettings: () => subscribeSummarySettings,
  summaryEnabled: () => summaryEnabled,
  summaryPosition: () => summaryPosition
});
module.exports = __toCommonJS(client_exports);
var import_react = require("react");
var import_react_dom = require("react-dom");
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");

// src/highlight.ts
var HIGHLIGHT_NAME = "dshv-speaking";
var IGNORED = /[\s\u200b\u200c\u200d\ufeff]/;
function normalizeForMatch(text) {
  let out = "";
  for (const ch of text) {
    if (IGNORED.test(ch)) continue;
    out += ch;
  }
  return out.toLowerCase();
}
var SKIP_TAGS = /* @__PURE__ */ new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT"]);
function isSkipped(node) {
  let el = node.parentNode;
  while (el !== null) {
    if (el.nodeType === 1) {
      const e = el;
      if (SKIP_TAGS.has(e.tagName)) return true;
      if (e.hasAttribute("data-dshv") || e.classList.contains("dshv-panel")) return true;
    }
    el = el.parentNode;
  }
  return false;
}
function buildTextIndex(root) {
  const doc = root.ownerDocument ?? root;
  const walker = doc.createTreeWalker(
    root,
    4
    /* NodeFilter.SHOW_TEXT */
  );
  const chars = [];
  const points = [];
  let node = walker.nextNode();
  while (node !== null) {
    if (!isSkipped(node)) {
      const data = node.data;
      for (let i = 0; i < data.length; i += 1) {
        const ch = data[i];
        if (IGNORED.test(ch)) continue;
        chars.push(ch);
        points.push({ node, offset: i });
      }
    }
    node = walker.nextNode();
  }
  return { chars: chars.join("").toLowerCase(), points };
}
function findSpokenRange(root, needle) {
  const target = normalizeForMatch(needle);
  if (target === "") return null;
  const { chars, points } = buildTextIndex(root);
  if (chars === "") return null;
  const at = chars.lastIndexOf(target);
  if (at < 0) return null;
  const start = points[at];
  const endPoint = points[at + target.length - 1];
  if (start === void 0 || endPoint === void 0) return null;
  const range = root.ownerDocument.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(endPoint.node, endPoint.offset + 1);
  return range;
}
function supportsHighlightApi() {
  if (typeof CSS === "undefined") return false;
  const css = CSS;
  return typeof css.Highlight === "function" && css.highlights instanceof Map;
}
function highlightSpokenText(root, text) {
  if (!supportsHighlightApi()) return false;
  const range = findSpokenRange(root, text);
  if (range === null) return false;
  const css = CSS;
  css.highlights.set(HIGHLIGHT_NAME, new css.Highlight(range));
  return true;
}
function clearSpokenHighlight() {
  if (!supportsHighlightApi()) return;
  CSS.highlights.delete(HIGHLIGHT_NAME);
}

// src/message-text.ts
function assistantText(blocks) {
  return blocks.filter((b) => b && (b.kind === "text" || b.type === "text") && typeof b.text === "string").map((b) => b.text).join("\n");
}

// src/speech.ts
var DEFAULTS = {
  maxChars: 180,
  maxSentences: 3,
  summarizeThreshold: 80,
  english: "read",
  read: "summary"
};
var EMOJI_WORDS = [
  [/✅/gu, "\u5B8C\u6210"],
  [/✔️?/gu, "\u5B8C\u6210"],
  [/❌/gu, "\u5931\u8D25"],
  [/⚠️?/gu, "\u6CE8\u610F"],
  [/🔴/gu, "\u9AD8\u4F18\u5148\u7EA7"],
  [/🟠/gu, "\u5F85\u786E\u8BA4"],
  [/🟡/gu, "\u5F85\u786E\u8BA4"],
  [/🟢/gu, "\u5DF2\u5B8C\u6210"],
  [/⚪/gu, "\u5DF2\u9A73\u56DE"],
  [/📌|📍/gu, ""],
  [/🚀/gu, ""]
];
var EMOJI_ALL = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;
var TABLE_ROW = /^\s*\|.*\|\s*$/;
var TABLE_SEP_CELL = /^:?-{2,}:?$/;
var NOISE = [
  // <https://...> autolinks
  [/<((?:https?|ftp):\/\/[^>]+)>/giu, ""],
  // schemes
  [/\b(?:https?|ftp|file|ssh):\/\/[^\s<>"'，。；、）]+/giu, ""],
  // www.
  [/\bwww\.[^\s<>"'，。；、）]+/giu, ""],
  // e-mail (before bare domains, so the whole address goes)
  [/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/gu, ""],
  // git@host:owner/repo
  [/\b[\w.-]+@[\w.-]+:[^\s<>"'，。；、）]+/gu, ""],
  // bare domains, optionally with a path
  [
    /\b(?:[a-z0-9-]+\.)+(?:com|cn|net|org|io|dev|app|ai|me|co|xyz|edu|gov|top|site|tech|link|run|sh)(?:\/[^\s<>"'，。；、）]*)?/giu,
    ""
  ],
  // POSIX absolute paths (~/..., /Users/..., /tmp/...)
  [/(?:^|\s)(?:~|\/(?:Users|home|var|tmp|opt|etc|Volumes|private))\/[^\s<>"'，。；、）]*/gu, " "],
  // Windows paths
  [/\b[A-Za-z]:\\[^\s<>"'，。；、）]*/gu, ""]
];
function stripInline(s) {
  let out = s.replace(/`([^`]*)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1").replace(/~~([^~]+)~~/g, "$1").replace(/\*([^*\n]+)\*/g, "$1").replace(/_([^_\n]+)_/g, "$1").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  for (const [re, replacement] of NOISE) out = out.replace(re, replacement);
  return out.replace(/<\/?[a-zA-Z][^>]*>/g, "").replace(/[（(]\s*[)）]/g, "").replace(/\s+([，。！？；：、,.!?;:])/g, "$1");
}
function cellText(cell) {
  return stripInline(cell.trim()).trim();
}
function parseTable(block) {
  return block.map(
    (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(cellText)
  );
}
function toNumber(cell) {
  const cleaned = cell.replace(/[,\s，]/g, "").replace(/[%％]$/, "");
  const m = /^(-?\d+(?:\.\d+)?)(万|亿|千)?$/.exec(cleaned);
  if (!m) return null;
  const base = Number(m[1]);
  const unit = m[3] === "\u4EBF" ? 1e8 : m[3] === "\u4E07" ? 1e4 : m[3] === "\u5343" ? 1e3 : 1;
  return base * unit;
}
function tableToSpeech(block) {
  const rows = parseTable(block);
  if (rows.length === 0) return "";
  const hasHeader = rows.length >= 2 && rows[1].every((c) => TABLE_SEP_CELL.test(c.replace(/\s/g, "")));
  const header = hasHeader ? rows[0] : null;
  const body = (hasHeader ? rows.slice(2) : rows).filter((r) => r.length > 1 && r.some((c) => c));
  if (body.length === 0) return header ? `\u8868\u683C\uFF0C\u5217\u4E3A${header.join("\u3001")}\u3002` : "";
  const cols = header ?? [];
  const colCount = Math.max(...body.map((r) => r.length));
  const names = Array.from({ length: colCount }, (_, i) => cols[i] ?? `\u7B2C${i + 1}\u5217`);
  let numericCol = -1;
  for (let c = 1; c < colCount; c++) {
    const hits = body.filter((r) => toNumber(r[c] ?? "") !== null).length;
    if (hits >= Math.max(2, Math.ceil(body.length / 2))) {
      numericCol = c;
      break;
    }
  }
  let speech = `\u8868\u683C\uFF0C\u6BD4\u8F83${names.slice(1).join("\u3001") || names[0]}\u3002`;
  if (numericCol > 0) {
    const values = body.map((r) => ({ label: r[0] || "\u7B2C\u4E00\u9879", raw: r[numericCol] ?? "", n: toNumber(r[numericCol] ?? "") })).filter((x) => x.n !== null);
    values.sort((a, b) => b.n - a.n);
    const top = values[0];
    if (top) {
      speech += `${names[numericCol]}\u6700\u9AD8\u7684\u662F${top.label}\uFF0C${top.raw}\u3002`;
      const low = values[values.length - 1];
      if (low && low.label !== top.label && values.length > 2) {
        speech += `\u6700\u4F4E\u7684\u662F${low.label}\uFF0C${low.raw}\u3002`;
      }
    }
  } else {
    const labels = body.map((r) => r[0]).filter(Boolean).slice(0, 5);
    if (labels.length) speech += `\u5305\u542B${labels.join("\u3001")}\u3002`;
  }
  return speech;
}
function cleanForSpeech(raw) {
  let text = String(raw ?? "").replace(/\r\n?/g, "\n");
  text = text.replace(/```[\s\S]*?```/g, "\n").replace(/~~~[\s\S]*?~~~/g, "\n");
  const lines = text.split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (TABLE_ROW.test(line)) {
      const block = [];
      let j = i;
      while (j < lines.length && TABLE_ROW.test(lines[j])) {
        block.push(lines[j]);
        j++;
      }
      const speech = tableToSpeech(block);
      if (speech) out.push(speech);
      i = j - 1;
      continue;
    }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) continue;
    let s = line.replace(/^\s*>\s?/, "").replace(/^\s*#{1,6}\s+/, "").replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, "").replace(/^\s*[-*+]\s+/, "").replace(/^\s*\d+[.)]\s+/, "");
    s = stripInline(s);
    s = s.replace(/\$\$[\s\S]*?\$\$/g, "").replace(/\$[^$\n]+\$/g, "");
    for (const [re, word] of EMOJI_WORDS) s = s.replace(re, word);
    s = s.replace(EMOJI_ALL, "");
    s = s.replace(/[\u200B-\u200D\uFE0F]/g, "");
    if (s.trim()) out.push(s.trimEnd());
  }
  return out.join("\n").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").replace(/ +([，。！？；：、,.!?;:])/g, "$1").replace(/^[\s，。！？；：、,.!?;:]+/, "").trim();
}
var FILLER_PREFIX = /^(好的?|好嘞|当然|没问题|收到|明白|了解|我来|我先|我帮你|以下|下面|首先|总的来说|综上|总结一下|简单来说|希望|如果需要|如有需要|另外|顺便|不过|当然可以|OK|Okay)[，,、：:\s]+/i;
var TRAILING_OFFER = /^(希望|如需|如果需要|如果还有|如果你|需要我|要不要|还有什么|随时|请问|你可以|建议你试试|以上)/;
var SIGNAL = /(已完成|完成了|做完|已修复|修复完成|已提交|已推送|已关闭|已创建|成功|失败|报错|错误|异常|结论|结果|建议|注意|必须|需要|共|总计|合计|最高|最低|通过|未通过|剩余|下一步)/;
function sentencesOf(text) {
  const parts = text.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) ?? [];
  return parts.map((s) => s.trim()).filter(Boolean);
}
function stripFiller(sentence) {
  let s = sentence;
  for (let i = 0; i < 3; i++) {
    const next = s.replace(FILLER_PREFIX, "");
    if (next === s) break;
    s = next;
  }
  return s.trim();
}
function scoreSentence(s, index, total) {
  let score = 0;
  if (SIGNAL.test(s)) score += 3;
  if (/\d/.test(s)) score += 2;
  if (/(因为|所以|因此|但是|不过|其中|第一|最后|如果|建议)/.test(s)) score += 1;
  if (index === 0) score += 1;
  if (index === total - 1) score += 1;
  if (s.length < 6) score -= 1;
  if (s.length > 100) score -= 1;
  return score;
}
function summarizeForSpeech(cleaned, options = {}) {
  const maxChars = options.maxChars ?? DEFAULTS.maxChars;
  const maxSentences = options.maxSentences ?? DEFAULTS.maxSentences;
  const threshold = options.summarizeThreshold ?? DEFAULTS.summarizeThreshold;
  if (!cleaned || cleaned.length <= threshold) return cleaned;
  const raw = sentencesOf(cleaned).map(stripFiller).filter((s) => s && !TRAILING_OFFER.test(s));
  if (raw.length <= 1) return raw.join("") || cleaned;
  const scored = raw.map((s, i) => ({ s, i, score: scoreSentence(s, i, raw.length) }));
  const picked = [];
  let chars = 0;
  for (const item of [...scored].sort((a, b) => b.score - a.score)) {
    if (picked.length >= maxSentences) break;
    if (chars + item.s.length > maxChars && picked.length > 0) continue;
    picked.push(item);
    chars += item.s.length;
  }
  if (picked.length === 0) picked.push(scored[0]);
  picked.sort((a, b) => a.i - b.i);
  let speech = picked.map((p) => p.s).join("");
  if (speech.length > maxChars) speech = `${speech.slice(0, maxChars - 1)}\u2026`;
  if (!/[。！？!?]$/.test(speech)) speech += "\u3002";
  return speech;
}

// src/reply-summary.ts
var SUMMARY_MIN_LENGTH = 180;
var SUMMARY_MAX_CHARS = 180;
function replySummary(raw, options = {}) {
  const cleaned = cleanForSpeech(String(raw ?? ""));
  if (cleaned.length < SUMMARY_MIN_LENGTH) return "";
  const summary = summarizeForSpeech(cleaned, {
    ...options,
    // The display card has its own budget; do not let a short speech cap
    // truncate it into a stub.
    maxChars: Math.max(SUMMARY_MAX_CHARS, options.maxChars ?? SUMMARY_MAX_CHARS),
    maxSentences: Math.min(3, Math.max(2, options.maxSentences ?? 3)),
    summarizeThreshold: 0
  });
  return summary.trim();
}

// src/aec.ts
var DEFAULT_FILTER_LENGTH = 256;
var DEFAULT_DELAY = 64;
var DEFAULT_STEP = 0.1;
var DEFAULT_EPSILON = 1e-6;
var NlmsAec = class {
  w;
  xBuf;
  filterLength;
  delay;
  mu;
  eps;
  /** Ring cursor into xBuf (reference history). */
  cursor = 0;
  /** How many reference samples we have buffered so far (for warm-up). */
  filled = 0;
  constructor(options = {}) {
    this.filterLength = options.filterLength ?? DEFAULT_FILTER_LENGTH;
    this.delay = options.delay ?? DEFAULT_DELAY;
    this.mu = options.step ?? DEFAULT_STEP;
    this.eps = options.epsilon ?? DEFAULT_EPSILON;
    this.w = new Float32Array(this.filterLength);
    this.xBuf = new Float32Array(this.delay + this.filterLength);
  }
  /**
   * Push the next mic/reference block; returns the echo-removed mic samples
   * (same length as the input). Reference may be shorter than the mic block
   * (e.g. silence pad) — it is zero-filled to the block length.
   */
  process(mic, ref) {
    const n = mic.length;
    const out = new Float32Array(n);
    if (n === 0) return out;
    const xBuf = this.xBuf;
    const bufLen = xBuf.length;
    let cursor = this.cursor;
    for (let i = 0; i < n; i++) {
      xBuf[cursor] = i < ref.length ? ref[i] : 0;
      cursor = (cursor + 1) % bufLen;
      this.filled = Math.min(this.filled + 1, bufLen);
      const d = mic[i];
      if (this.filled >= this.delay + this.filterLength) {
        let y = 0;
        let norm = 0;
        let idx = (cursor - this.delay + bufLen) % bufLen;
        for (let t = 0; t < this.filterLength; t++) {
          const x = xBuf[idx];
          y += this.w[t] * x;
          norm += x * x;
          idx = (idx - 1 + bufLen) % bufLen;
        }
        const e = d - y;
        out[i] = e;
        const denom = norm + this.eps;
        const gain = this.mu * e / denom;
        idx = (cursor - this.delay + bufLen) % bufLen;
        for (let t = 0; t < this.filterLength; t++) {
          this.w[t] += gain * xBuf[idx];
          idx = (idx - 1 + bufLen) % bufLen;
        }
      } else {
        out[i] = d;
      }
    }
    this.cursor = cursor;
    return out;
  }
  /** Reset adaptation (call on start/stop to avoid stale speaker->mic path). */
  reset() {
    this.w.fill(0);
    this.xBuf.fill(0);
    this.cursor = 0;
    this.filled = 0;
  }
};

// src/asr.ts
var SAMPLE_RATE = 16e3;
var ENERGY_THRESHOLD = 0.015;
var LEVEL_CEILING = 0.25;
var DEFAULT_SILENCE_TIMEOUT_MS = 3500;
var MAX_SEGMENT_MS = 3e4;
var PRE_PAD_MS = 250;
var POST_PAD_MS = 350;
var MIN_HOLD_SEGMENT_S = 0.25;
var PARTIAL_INTERVAL_MS = 900;
var PARTIAL_MIN_S = 0.5;
var PARTIAL_MAX_S = 12;
var BUFFER_SIZE = 1024;
function pcmToBase64(samples) {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = "";
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
function createAsrEngine(config, basePath, getEchoReference2) {
  let state = "idle";
  const stateListeners = /* @__PURE__ */ new Set();
  const transcriptListeners = /* @__PURE__ */ new Set();
  const speechStartListeners = /* @__PURE__ */ new Set();
  const levelListeners = /* @__PURE__ */ new Set();
  const partialListeners = /* @__PURE__ */ new Set();
  const asrUrl = `${location.protocol}//${location.host}${basePath.replace(/\/+$/, "")}/asr`;
  const silenceTimeoutMs = Math.max(
    500,
    Number(config.silenceMs) || DEFAULT_SILENCE_TIMEOUT_MS
  );
  const pendingSegments = [];
  let draining = false;
  let finalEpoch = 0;
  let audioCtx = null;
  let stream = null;
  let processor = null;
  let active = false;
  let holdMode = false;
  let speechActive = false;
  let segment = [];
  let prePad = [];
  let silenceMs = 0;
  let segmentMs = 0;
  let inFlush = false;
  let sincePartialMs = 0;
  let partialInFlight = false;
  let partialEpoch = 0;
  let partialAbort = null;
  let partialSentSamples = 0;
  let partialSessionId = "";
  const newPartialSession = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `p-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  };
  const setState = (s) => {
    state = s;
    for (const fn of stateListeners) {
      try {
        fn(s);
      } catch {
      }
    }
  };
  const emitTranscript = (text) => {
    const t = text.trim();
    if (!t) return;
    for (const fn of transcriptListeners) {
      try {
        fn(t);
      } catch {
      }
    }
  };
  const concatSegment = () => {
    const samples = new Float32Array(segment.reduce((n, c) => n + c.length, 0));
    let off = 0;
    for (const c of segment) {
      samples.set(c, off);
      off += c.length;
    }
    return samples;
  };
  const requestPartial = async () => {
    if (partialInFlight || partialListeners.size === 0 || segment.length === 0) return;
    const seconds = segment.reduce((n, c) => n + c.length, 0) / SAMPLE_RATE;
    if (seconds < PARTIAL_MIN_S || seconds > PARTIAL_MAX_S) return;
    const samples = concatSegment();
    if (samples.length <= partialSentSamples) return;
    const delta = samples.subarray(partialSentSamples);
    partialSentSamples = samples.length;
    const epoch = partialEpoch;
    partialInFlight = true;
    const ctrl = new AbortController();
    partialAbort = ctrl;
    try {
      const res = await fetch(asrUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-dsh-session": partialSessionId
        },
        // `pcmToBase64` reads the view's own offset/length, so the delta
        // travels alone rather than the whole capture's buffer.
        body: JSON.stringify({ pcm: pcmToBase64(delta) }),
        signal: ctrl.signal
      });
      if (!res.ok) return;
      const out = await res.json();
      if (epoch !== partialEpoch) return;
      const text = (out.text ?? "").trim();
      if (!text) return;
      for (const fn of partialListeners) {
        try {
          fn(text);
        } catch {
        }
      }
    } catch {
    } finally {
      partialInFlight = false;
      if (partialAbort === ctrl) partialAbort = null;
    }
  };
  const drainSegments = async () => {
    if (draining) return;
    draining = true;
    try {
      while (pendingSegments.length > 0) {
        const audio = pendingSegments.shift();
        const epoch = finalEpoch;
        setState("transcribing");
        try {
          const res = await fetch(asrUrl, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ pcm: pcmToBase64(audio) })
          });
          if (!res.ok) throw new Error(`asr http ${res.status}`);
          const out = await res.json();
          if (epoch === finalEpoch && out.text) emitTranscript(out.text);
        } catch (e) {
          console.warn(`[dsh-voice] transcription failed: ${String(e)}`);
        }
      }
    } finally {
      draining = false;
      setState(active ? speechActive ? "speech" : "recording" : "idle");
    }
  };
  const transcribeSegment = (audio) => {
    pendingSegments.push(audio);
    void drainSegments();
  };
  const finalizeSegment = () => {
    if (segment.length === 0) return;
    const samples = concatSegment();
    segment = [];
    speechActive = false;
    silenceMs = 0;
    segmentMs = 0;
    transcribeSegment(samples);
  };
  const flushWithPad = () => {
    const padSamples = Math.floor(POST_PAD_MS / 1e3 * SAMPLE_RATE);
    if (padSamples > 0) segment.push(new Float32Array(padSamples));
    finalizeSegment();
  };
  const handleAudio = (data) => {
    if (!active || inFlush) return;
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    const durationMs = data.length / SAMPLE_RATE * 1e3;
    const level = Math.min(1, rms / LEVEL_CEILING);
    for (const fn of levelListeners) {
      try {
        fn(level);
      } catch {
      }
    }
    if (holdMode) {
      if (!speechActive && rms > ENERGY_THRESHOLD) {
        speechActive = true;
        setState("speech");
        for (const fn of speechStartListeners) {
          try {
            fn();
          } catch {
          }
        }
      }
      segmentMs += durationMs;
      segment.push(data);
      if (segmentMs > MAX_SEGMENT_MS) {
        flushWithPad();
        return;
      }
      sincePartialMs += durationMs;
      if (sincePartialMs >= PARTIAL_INTERVAL_MS) {
        sincePartialMs = 0;
        void requestPartial();
      }
      return;
    }
    if (rms > ENERGY_THRESHOLD) {
      if (!speechActive) {
        speechActive = true;
        setState("speech");
        for (const fn of speechStartListeners) {
          try {
            fn();
          } catch {
          }
        }
        for (const p of prePad) segment.push(p);
        prePad = [];
      }
      segmentMs += durationMs;
      silenceMs = 0;
      segment.push(data);
      if (segmentMs > MAX_SEGMENT_MS) flushWithPad();
    } else if (speechActive) {
      segmentMs += durationMs;
      silenceMs += durationMs;
      segment.push(data);
      if (silenceMs > silenceTimeoutMs) flushWithPad();
    } else {
      prePad.push(data);
      const keepMs = PRE_PAD_MS;
      let total = 0;
      let cut = 0;
      for (let i = prePad.length - 1; i >= 0; i--) {
        total += prePad[i].length / SAMPLE_RATE * 1e3;
        if (total > keepMs) {
          cut = i + 1;
          break;
        }
      }
      if (cut > 0) prePad = prePad.slice(cut);
    }
  };
  const startRecorder = async () => {
    if (active) return;
    const echoRef = config.echoReference === true ? getEchoReference2?.()?.node ?? null : null;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: echoRef === null,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
    audioCtx = new AudioContext({ sampleRate: SAMPLE_RATE });
    const source = audioCtx.createMediaStreamSource(stream);
    if (echoRef === null) {
      processor = audioCtx.createScriptProcessor(BUFFER_SIZE, 1, 1);
      processor.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        handleAudio(new Float32Array(input));
      };
      source.connect(processor);
    } else {
      const aec = new NlmsAec({});
      processor = audioCtx.createScriptProcessor(BUFFER_SIZE, 2, 1);
      processor.onaudioprocess = (e) => {
        const mic = e.inputBuffer.getChannelData(0);
        const ref = e.inputBuffer.getChannelData(1);
        handleAudio(aec.process(mic, ref));
      };
      source.connect(processor, 0, 0);
      echoRef.connect(processor, 0, 1);
    }
    processor.connect(audioCtx.destination);
    active = true;
  };
  const stopRecorder = async (discard = false) => {
    if (!active) return;
    active = false;
    inFlush = true;
    partialEpoch++;
    sincePartialMs = 0;
    try {
      partialAbort?.abort();
    } catch {
    }
    partialAbort = null;
    const wasHold = holdMode;
    holdMode = false;
    try {
      const keep = discard ? false : wasHold ? segment.length > 0 : speechActive;
      if (keep) {
        const capturedS = segment.reduce((n, c) => n + c.length, 0) / SAMPLE_RATE;
        if (!wasHold || capturedS >= MIN_HOLD_SEGMENT_S) {
          const padSamples = Math.floor(POST_PAD_MS / 1e3 * SAMPLE_RATE);
          segment.push(new Float32Array(padSamples));
          finalizeSegment();
        } else {
          segment = [];
        }
      } else {
        segment = [];
      }
      speechActive = false;
      silenceMs = 0;
      segmentMs = 0;
      prePad = [];
    } finally {
      inFlush = false;
    }
    try {
      processor?.disconnect();
    } catch {
    }
    processor = null;
    partialSentSamples = 0;
    partialSessionId = "";
    try {
      void stream?.getTracks().forEach((t) => t.stop());
    } catch {
    }
    stream = null;
    try {
      await audioCtx?.close();
    } catch {
    }
    audioCtx = null;
  };
  return {
    get state() {
      return state;
    },
    async start(options) {
      if (active) return;
      holdMode = options?.hold === true;
      partialEpoch++;
      sincePartialMs = 0;
      partialSentSamples = 0;
      partialSessionId = newPartialSession();
      setState("recording");
      try {
        await startRecorder();
      } catch (error) {
        holdMode = false;
        setState("idle");
        throw error;
      }
    },
    async stop() {
      if (!active) {
        if (!draining) setState("idle");
        return;
      }
      await stopRecorder();
      if (!draining) setState("idle");
    },
    async cancel() {
      finalEpoch++;
      pendingSegments.length = 0;
      await stopRecorder(true);
      setState("idle");
    },
    onSegment(fn) {
      transcriptListeners.add(fn);
      return () => {
        transcriptListeners.delete(fn);
      };
    },
    onState(fn) {
      stateListeners.add(fn);
      fn(state);
      return () => {
        stateListeners.delete(fn);
      };
    },
    onSpeechStart(fn) {
      speechStartListeners.add(fn);
      return () => {
        speechStartListeners.delete(fn);
      };
    },
    onLevel(fn) {
      levelListeners.add(fn);
      return () => {
        levelListeners.delete(fn);
      };
    },
    onPartial(fn) {
      partialListeners.add(fn);
      return () => {
        partialListeners.delete(fn);
      };
    },
    setTranscriptHandler(fn) {
      transcriptListeners.clear();
      transcriptListeners.add(fn);
    }
  };
}

// src/client.tsx
var import_jsx_runtime = require("react/jsx-runtime");
var READ_MODE_KEY = "dsh-voice:read-mode";
var cachedConfig = null;
var readModeOverride = null;
var readModeListeners = /* @__PURE__ */ new Set();
function readStoredMode() {
  try {
    const value = localStorage.getItem(READ_MODE_KEY);
    return value === "summary" || value === "full" ? value : null;
  } catch {
    return null;
  }
}
function readMode() {
  if (readModeOverride !== null) return readModeOverride;
  const stored = readStoredMode();
  if (stored !== null) return stored;
  const fromConfig = cachedConfig?.speech?.read;
  if (fromConfig === "summary" || fromConfig === "full") return fromConfig;
  return "summary";
}
function subscribeReadMode(fn) {
  readModeListeners.add(fn);
  return () => readModeListeners.delete(fn);
}
function emitReadMode() {
  for (const fn of readModeListeners) fn();
}
function setReadMode(mode) {
  if (mode === readMode()) return;
  readModeOverride = mode;
  try {
    localStorage.setItem(READ_MODE_KEY, mode);
  } catch {
  }
  if (cachedConfig !== null) cachedConfig.speech = { ...cachedConfig.speech, read: mode };
  emitReadMode();
  void loadConfig().then(() => fetch(apiUrl("/read-mode"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode })
  })).catch(() => void 0);
}
var SUMMARY_POS_KEY = "dsh-voice:summary-position";
var SUMMARY_ON_KEY = "dsh-voice:summary-enabled";
var summaryPosOverride = null;
var summaryOnOverride = null;
var summaryListeners = /* @__PURE__ */ new Set();
function summaryPosition() {
  if (summaryPosOverride !== null) return summaryPosOverride;
  try {
    return localStorage.getItem(SUMMARY_POS_KEY) === "below" ? "below" : "above";
  } catch {
    return "above";
  }
}
function summaryEnabled() {
  if (summaryOnOverride !== null) return summaryOnOverride;
  try {
    return localStorage.getItem(SUMMARY_ON_KEY) !== "0";
  } catch {
    return true;
  }
}
function subscribeSummarySettings(fn) {
  summaryListeners.add(fn);
  return () => summaryListeners.delete(fn);
}
function emitSummarySettings() {
  for (const fn of summaryListeners) fn();
}
function setSummaryPosition(pos) {
  summaryPosOverride = pos;
  try {
    localStorage.setItem(SUMMARY_POS_KEY, pos);
  } catch {
  }
  emitSummarySettings();
}
function setSummaryEnabled(on) {
  summaryOnOverride = on;
  try {
    localStorage.setItem(SUMMARY_ON_KEY, on ? "1" : "0");
  } catch {
  }
  emitSummarySettings();
}
var DEFAULT_SHORTCUTS = { hold: " ", toggle: "Control" };
var SHORTCUTS_KEY = "dsh-voice:shortcuts";
var shortcutOverride = null;
var shortcutListeners = /* @__PURE__ */ new Set();
function validShortcut(value) {
  return typeof value === "string" && value.length > 0;
}
function shortcutSettings() {
  if (shortcutOverride !== null) return shortcutOverride;
  try {
    const raw = localStorage.getItem(SHORTCUTS_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (validShortcut(parsed.hold) && validShortcut(parsed.toggle) && parsed.hold !== parsed.toggle) {
        return { hold: parsed.hold, toggle: parsed.toggle };
      }
    }
  } catch {
  }
  return { ...DEFAULT_SHORTCUTS };
}
function subscribeShortcuts(fn) {
  shortcutListeners.add(fn);
  return () => shortcutListeners.delete(fn);
}
function emitShortcuts() {
  for (const fn of shortcutListeners) fn();
}
function setShortcut(action, key) {
  if (!validShortcut(key)) return false;
  const current = shortcutSettings();
  const other = action === "hold" ? current.toggle : current.hold;
  if (key === other) return false;
  shortcutOverride = { ...current, [action]: key };
  try {
    localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(shortcutOverride));
  } catch {
  }
  emitShortcuts();
  return true;
}
function resetShortcut(action) {
  return setShortcut(action, DEFAULT_SHORTCUTS[action]);
}
function __resetShortcutCache() {
  shortcutOverride = null;
  emitShortcuts();
}
var BOOTSTRAP_BASE = "/dsh-voice-api";
var apiBase = BOOTSTRAP_BASE;
var configPromise = null;
function apiUrl(path) {
  return `${apiBase}${path}`;
}
function loadConfig() {
  if (configPromise === null) {
    configPromise = fetch(`${BOOTSTRAP_BASE}/config`).then((r) => {
      if (!r.ok) throw new Error(`config http ${r.status}`);
      return r.json();
    }).then((c) => {
      const base = typeof c.basePath === "string" ? c.basePath.replace(/\/+$/, "") : "";
      if (base) apiBase = base;
      cachedConfig = c;
      return c;
    }).catch((error) => {
      configPromise = null;
      throw error;
    });
  }
  return configPromise;
}
function __clearFrameClaims() {
  claimedFrames.clear();
}
function __resetVoiceConfigCache() {
  configPromise = null;
  cachedConfig = null;
  readModeOverride = null;
  apiBase = BOOTSTRAP_BASE;
}
var inject = ["slots", "sessions", "uiConversation"];
function apply(ctx) {
  const engine = createAudioEngine();
  engine.connect();
  ctx.effect(() => () => engine.disconnect());
  let activeReply = null;
  const replayListeners = /* @__PURE__ */ new Set();
  const emitReplay = () => {
    for (const fn of replayListeners) fn();
  };
  const setActiveReply = (next) => {
    if (next === activeReply) return;
    if (next !== null && activeReply !== null && next.sessionId === activeReply.sessionId && next.messageId === activeReply.messageId) return;
    activeReply = next;
    emitReplay();
  };
  const subscribeReplay = (fn) => {
    replayListeners.add(fn);
    return () => replayListeners.delete(fn);
  };
  const isSpeaking = (sessionId, messageId) => activeReply !== null && activeReply.sessionId === sessionId && activeReply.messageId === messageId;
  const messageTexts = (sessionId) => {
    const out = [];
    try {
      const binding = ctx.sessions.binding(sessionId);
      if (!binding) return out;
      const snapshot = ctx.uiConversation.binding(binding).target("chat").getSnapshot();
      if (!snapshot || !snapshot.nodes || typeof snapshot.nodes.values !== "function") return out;
      for (const node of snapshot.nodes.values()) {
        const data = node?.data;
        const messageId = data?.finalNode?.messageId;
        if (typeof messageId !== "string") continue;
        const blocks = Array.isArray(data.blocks) ? data.blocks : [];
        const text = assistantText(blocks);
        if (text.trim()) out.push({ messageId, text });
      }
    } catch {
    }
    return out;
  };
  const messageText = (sessionId, messageId) => messageTexts(sessionId).find((m) => m.messageId === messageId)?.text ?? "";
  const summaryOf = (sessionId, messageId) => replySummary(messageText(sessionId, messageId), cachedConfig?.speech ?? {});
  const readableText = (sessionId, messageId) => {
    const full = messageText(sessionId, messageId);
    if (full === "") return "";
    if (readMode() === "full") return full;
    return summaryOf(sessionId, messageId) || full;
  };
  const matchMessage = (sessionId, caption) => {
    const needle = normalizeForMatch(caption);
    if (needle === "") return null;
    const items = messageTexts(sessionId);
    for (let i = items.length - 1; i >= 0; i -= 1) {
      if (normalizeForMatch(items[i].text).includes(needle)) return items[i].messageId;
    }
    return null;
  };
  let playingRefGlobal = false;
  let pinnedReply = null;
  const stopReplay = (sessionId) => {
    pinnedReply = null;
    engine.skip();
    void fetch(apiUrl("/cancel"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId })
    }).catch(() => void 0);
    setActiveReply(null);
  };
  const toggleReplay = (sessionId, messageId) => {
    if (pinnedReply !== null && pinnedReply.sessionId === sessionId && pinnedReply.messageId === messageId) {
      stopReplay(sessionId);
      return;
    }
    if (isSpeaking(sessionId, messageId)) {
      stopReplay(sessionId);
      return;
    }
    if (playingRefGlobal) engine.skip();
    const text = readableText(sessionId, messageId);
    if (text === "") return;
    __clearFrameClaims();
    pinnedReply = { sessionId, messageId };
    setActiveReply({ sessionId, messageId });
    window.setTimeout(() => {
      if (!playingRefGlobal && isSpeaking(sessionId, messageId)) setActiveReply(null);
    }, 6e3);
    void fetch(apiUrl("/speak"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId, text })
    }).catch(() => setActiveReply(null));
  };
  ctx.effect(() => engine.subscribe((s) => {
    playingRefGlobal = s.playing;
    if (!s.playing) {
      pinnedReply = null;
      setActiveReply(null);
      return;
    }
    if (pinnedReply !== null) return;
    if (s.caption === null || s.sessionId === null) return;
    const matched = matchMessage(s.sessionId, s.caption);
    if (matched !== null) setActiveReply({ sessionId: s.sessionId, messageId: matched });
  }));
  ctx.slots.inject(
    "conversation.chat.assistant-actions",
    () => ctx.slots.register(
      {
        name: "conversation.chat.assistant-actions",
        id: "voice-replay",
        order: 20,
        inject: (sessionId) => ({
          speak: (messageId) => toggleReplay(sessionId, messageId),
          isSpeaking: (messageId) => isSpeaking(sessionId, messageId),
          subscribeReplay,
          readMode,
          hasSummary: (messageId) => summaryOf(sessionId, messageId) !== "",
          subscribeReadMode
        })
      },
      ReplayButton
    )
  );
  ctx.slots.inject(
    "conversation.chat.assistant-actions",
    () => ctx.slots.register(
      {
        name: "conversation.chat.assistant-actions",
        id: "voice-summary",
        order: 10,
        inject: (sessionId) => ({
          summary: (messageId) => summaryOf(sessionId, messageId),
          text: (messageId) => messageText(sessionId, messageId),
          readMode,
          setReadMode,
          subscribeReadMode
        })
      },
      ReplySummary
    )
  );
  ctx.slots.inject(
    "settings.plugins.tab",
    () => ctx.slots.register(
      {
        name: "settings.plugins.tab",
        id: "voice-reply",
        order: 40,
        label: () => "\u8BED\u97F3\u56DE\u590D"
      },
      VoiceSettings
    )
  );
  ctx.slots.inject(
    "conversation.input.activity",
    () => ctx.slots.register(
      {
        name: "conversation.input.activity",
        // Barge-in primitives: skipPlayback is always safe (silence TTS +
        // drop the host synthesis queue); cancelTurn is the stop-button
        // route and is only fired while the session has a running turn.
        inject: (sessionId) => ({
          skipPlayback: () => {
            engine.skip();
            if (sessionId !== void 0) {
              void fetch(apiUrl("/cancel"), {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ sessionId })
              }).catch(() => {
              });
            }
          },
          cancelTurn: () => {
            if (sessionId === void 0) return;
            void ctx.sessions.binding(sessionId)?.session.cancel().catch(() => {
            });
          },
          subscribeAudio: (fn) => engine.subscribe(fn)
        })
      },
      MicButton
    )
  );
}
function base64ToAudioUrl(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
}
var audioElement = new Audio();
var sharedAudioCtx = null;
var echoRefNode = null;
function getEchoReference() {
  return echoRefNode ? { node: echoRefNode } : null;
}
function ensureAudioCtx() {
  if (sharedAudioCtx === null) {
    sharedAudioCtx = new AudioContext();
    const el = audioElement;
    if (el !== null && echoRefNode === null) {
      echoRefNode = sharedAudioCtx.createMediaElementSource(el);
      echoRefNode.connect(sharedAudioCtx.destination);
    }
  }
  return sharedAudioCtx;
}
var claimedFrames = /* @__PURE__ */ new Map();
var CLAIM_DUPLICATE_WINDOW_MS = 4e3;
var CLAIM_TTL_MS = 3e4;
var CALL_MODE_KEY = "dsh-voice-call-mode";
function readCallMode() {
  try {
    const raw = localStorage.getItem(CALL_MODE_KEY);
    return raw === null ? null : raw === "true";
  } catch {
    return null;
  }
}
function writeCallMode(on) {
  try {
    localStorage.setItem(CALL_MODE_KEY, on ? "true" : "false");
  } catch {
  }
}
function claimFrame(frame) {
  if (!frame || frame.end === true) return true;
  const key = `${frame.sessionId}|${frame.text}`;
  const now = Date.now();
  for (const [oldKey, at] of claimedFrames) {
    if (now - at > CLAIM_TTL_MS) claimedFrames.delete(oldKey);
  }
  const previous = claimedFrames.get(key);
  if (previous !== void 0 && now - previous < CLAIM_DUPLICATE_WINDOW_MS) return false;
  claimedFrames.set(key, now);
  return true;
}
var sharedEngine = null;
function createAudioEngine() {
  if (sharedEngine !== null) return sharedEngine;
  const listeners = /* @__PURE__ */ new Set();
  let state = { connected: false, playing: false, caption: null, sessionId: null };
  const queue = [];
  const audio = audioElement;
  let source = null;
  let connecting = false;
  let activeSessionId = null;
  let reconnectTimer = null;
  const notify = () => {
    for (const fn of listeners) fn(state);
  };
  const setState = (patch) => {
    state = { ...state, ...patch };
    notify();
  };
  const playNext = () => {
    const frame = queue.shift();
    if (!frame) {
      clearSpokenHighlight();
      setState({ playing: false, caption: null, sessionId: null });
      return;
    }
    ensureAudioCtx();
    const url = base64ToAudioUrl(frame.audio);
    audio.src = url;
    audio.onended = () => {
      URL.revokeObjectURL(url);
      clearSpokenHighlight();
      playNext();
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      clearSpokenHighlight();
      playNext();
    };
    try {
      if (!highlightSpokenText(document.body, frame.text)) clearSpokenHighlight();
    } catch {
    }
    setState({ playing: true, caption: frame.text, sessionId: frame.sessionId });
    void audio.play().catch(() => {
      setState({ playing: false });
    });
  };
  const connect = () => {
    if (source !== null || connecting) return;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    connecting = true;
    void loadConfig().then(() => {
      if (source !== null) return;
      source = new EventSource(apiUrl("/stream"));
      source.onopen = () => setState({ connected: true });
      source.onerror = () => setState({ connected: false });
      source.addEventListener("audio", (e) => {
        const frame = JSON.parse(e.data);
        if (!claimFrame(frame)) return;
        if (frame.sessionId) activeSessionId = frame.sessionId;
        queue.push(frame);
        if (audio.paused) playNext();
      });
    }).catch(() => {
      setState({ connected: false });
    }).finally(() => {
      connecting = false;
    });
  };
  const disconnect = () => {
    clearSpokenHighlight();
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    source?.close();
    source = null;
    setState({ connected: false, playing: false, caption: null });
  };
  const skip = () => {
    queue.length = 0;
    clearSpokenHighlight();
    audio.pause();
    try {
      audio.removeAttribute("src");
      audio.load();
    } catch {
    }
    audio.onended = null;
    audio.onerror = null;
    setState({ playing: false, caption: null, sessionId: null });
    if (activeSessionId !== null) {
      void fetch(apiUrl("/cancel"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: activeSessionId })
      }).catch(() => void 0);
    }
    source?.close();
    source = null;
    if (reconnectTimer !== null) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, 1200);
  };
  const subscribe = (fn) => {
    listeners.add(fn);
    fn(state);
    return () => {
      listeners.delete(fn);
    };
  };
  sharedEngine = { connect, disconnect, skip, subscribe };
  return sharedEngine;
}
function ReplySummary({ messageId, summary, text: fullText, readMode: readMode2, setReadMode: setReadMode2, subscribeReadMode: subscribeReadMode2 }) {
  const [enabled, setEnabled] = (0, import_react.useState)(() => summaryEnabled());
  const [position, setPosition] = (0, import_react.useState)(() => summaryPosition());
  (0, import_react.useEffect)(() => {
    const sync = () => {
      setEnabled(summaryEnabled());
      setPosition(summaryPosition());
    };
    sync();
    return subscribeSummarySettings(sync);
  }, []);
  const text = summary(messageId);
  if (!enabled || text === "") return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    SummaryCard,
    {
      messageId,
      text,
      fullText: fullText(messageId),
      position,
      readMode: readMode2,
      setReadMode: setReadMode2,
      subscribeReadMode: subscribeReadMode2
    }
  );
}
function SummaryCard({
  messageId,
  text,
  fullText,
  position,
  readMode: readMode2,
  setReadMode: setReadMode2,
  subscribeReadMode: subscribeReadMode2
}) {
  const anchorRef = (0, import_react.useRef)(null);
  const [host, setHost] = (0, import_react.useState)(null);
  const [mode, setMode] = (0, import_react.useState)(() => readMode2());
  (0, import_react.useEffect)(() => {
    const sync = () => setMode(readMode2());
    sync();
    return subscribeReadMode2(sync);
  }, [readMode2, subscribeReadMode2]);
  (0, import_react.useEffect)(() => {
    const anchor = anchorRef.current;
    if (anchor === null) return;
    const card2 = document.createElement("div");
    card2.className = "dshv-summary-host";
    card2.setAttribute("data-dshv-summary-for", messageId);
    let observer = null;
    const place = () => {
      const flow = anchor.closest('[data-slot="conversation.chat.flow"]') ?? document.querySelector('[data-slot="conversation.chat.flow"]');
      if (flow === null) return false;
      const needle = normalizeForMatch(fullText).slice(-48);
      const rows = Array.from(flow.querySelectorAll('[data-chat-flow-kind="assistant-step"]')).filter((row) => !row.hasAttribute("hidden") && row.offsetParent !== null);
      let content = null;
      if (needle !== "") {
        for (const row of rows) {
          if (normalizeForMatch(row.textContent ?? "").includes(needle)) {
            content = row;
            break;
          }
        }
      }
      if (content === null) {
        let previous = anchor.closest("[data-turn-tail]")?.previousElementSibling;
        while (previous !== null && !previous.hasAttribute("data-chat-flow-key")) {
          previous = previous.previousElementSibling;
        }
        if (previous !== null && needle !== "" && normalizeForMatch(previous.textContent ?? "").includes(needle)) content = previous;
      }
      if (content === null) return false;
      for (const existing of document.querySelectorAll(".dshv-summary-host")) {
        if (existing !== card2 && existing.getAttribute("data-dshv-summary-for") === messageId) existing.remove();
      }
      const nodeSlot = content.querySelector('[data-slot="conversation.chat.node"]');
      const body = nodeSlot?.firstElementChild?.firstElementChild;
      const target = body !== null && body !== void 0 && body.childElementCount > 0 ? body : content;
      if (position === "below") target.appendChild(card2);
      else target.insertBefore(card2, target.firstChild);
      if (observer === null) {
        observer = new MutationObserver(() => {
          if (!card2.isConnected) place();
        });
        observer.observe(target, { childList: true });
      }
      return true;
    };
    let retry = null;
    if (place()) {
      setHost(card2);
    } else {
      setHost(null);
      retry = new MutationObserver(() => {
        if (card2.isConnected) return;
        if (place()) {
          setHost(card2);
          retry?.disconnect();
          retry = null;
        }
      });
      retry.observe(document.body, { childList: true, subtree: true });
      window.setTimeout(() => {
        retry?.disconnect();
        retry = null;
      }, 5e3);
    }
    return () => {
      observer?.disconnect();
      retry?.disconnect();
      card2.remove();
    };
  }, [messageId, position]);
  const card = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-summary", "data-position": position, "data-read-mode": mode, "data-dshv-summary-for": messageId, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-summary-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-summary-kicker", children: "\u6458\u8981" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tooltip, { label: "\u9009\u62E9\u53EA\u8BFB\u6458\u8981\u8FD8\u662F\u5B8C\u6574\u56DE\u590D", side: "top", portal: true, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-tip-anchor", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-summary-modes", role: "group", "aria-label": "\u6717\u8BFB\u5185\u5BB9", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "button",
          {
            type: "button",
            className: "dshv-summary-mode",
            "data-active": mode === "summary" ? "true" : void 0,
            "aria-pressed": mode === "summary",
            onClick: () => setReadMode2("summary"),
            children: "\u8BFB\u6458\u8981"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "button",
          {
            type: "button",
            className: "dshv-summary-mode",
            "data-active": mode === "full" ? "true" : void 0,
            "aria-pressed": mode === "full",
            onClick: () => setReadMode2("full"),
            children: "\u8BFB\u5168\u6587"
          }
        )
      ] }) }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dshv-summary-text", children: text })
  ] });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { ref: anchorRef, className: "dshv-summary-anchor", "aria-hidden": "true" }),
    host === null ? null : (0, import_react_dom.createPortal)(card, host)
  ] });
}
function VoiceSettings() {
  const [enabled, setEnabledState] = (0, import_react.useState)(() => summaryEnabled());
  const [position, setPositionState] = (0, import_react.useState)(() => summaryPosition());
  const [mode, setModeState] = (0, import_react.useState)(() => readMode());
  const [keys, setKeysState] = (0, import_react.useState)(() => shortcutSettings());
  const [capturing, setCapturing] = (0, import_react.useState)(null);
  const [keyError, setKeyError] = (0, import_react.useState)(null);
  (0, import_react.useEffect)(() => {
    const sync = () => {
      setEnabledState(summaryEnabled());
      setPositionState(summaryPosition());
      setModeState(readMode());
      setKeysState(shortcutSettings());
    };
    sync();
    const offSummary = subscribeSummarySettings(sync);
    const offRead = subscribeReadMode(sync);
    const offKeys = subscribeShortcuts(sync);
    return () => {
      offSummary();
      offRead();
      offKeys();
    };
  }, []);
  (0, import_react.useEffect)(() => {
    if (capturing === null) return;
    const onKey = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        setCapturing(null);
        return;
      }
      if (e.key.length === 0) return;
      if (!setShortcut(capturing, e.key)) {
        setKeyError("\u8FD9\u4E2A\u952E\u5DF2\u7ECF\u88AB\u53E6\u4E00\u4E2A\u5FEB\u6377\u952E\u5360\u7528\uFF0C\u8BF7\u6362\u4E00\u4E2A");
        setCapturing(null);
        return;
      }
      setKeyError(null);
      setCapturing(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [capturing]);
  const bindDefault = (which) => {
    if (!resetShortcut(which)) {
      setKeyError("\u9ED8\u8BA4\u952E\u5F53\u524D\u88AB\u53E6\u4E00\u4E2A\u5FEB\u6377\u952E\u5360\u7528\uFF0C\u8BF7\u5148\u6539\u6389\u5B83");
      return;
    }
    setKeyError(null);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "dshv-settings", "aria-label": "\u8BED\u97F3\u56DE\u590D", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dshv-settings-desc", children: "\u6BCF\u6761\u957F\u56DE\u590D\u90FD\u53EF\u4EE5\u914D\u4E00\u6BB5\u9648\u8FF0\u6027\u6458\u8981\uFF1B\u6717\u8BFB\u65F6\u53EF\u9009\u62E9\u53EA\u8BFB\u6458\u8981\u6216\u8BFB\u5168\u6587\u3002\u4FEE\u6539\u7ACB\u5373\u751F\u6548\u3002" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-settings-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-label", children: "\u56DE\u590D\u6458\u8981" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-hint", children: "\u5728\u6BCF\u6761\u957F\u56DE\u590D\u6B63\u6587\u7684\u4E0A\u65B9\u6216\u4E0B\u65B9\u663E\u793A\u4E00\u6BB5\u6458\u8981\uFF0C\u77ED\u56DE\u590D\u4E0D\u663E\u793A\u3002" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-opts", role: "group", "aria-label": "\u663E\u793A\u56DE\u590D\u6458\u8981", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              className: "dshv-opt",
              "data-active": enabled ? "true" : void 0,
              "aria-pressed": enabled,
              onClick: () => setSummaryEnabled(true),
              children: "\u663E\u793A"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              className: "dshv-opt",
              "data-active": !enabled ? "true" : void 0,
              "aria-pressed": !enabled,
              onClick: () => setSummaryEnabled(false),
              children: "\u5173\u95ED"
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-label", children: "\u6458\u8981\u4F4D\u7F6E" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-hint", children: "\u6458\u8981\u9ED8\u8BA4\u8D34\u5728\u6B63\u6587\u4E0A\u65B9\uFF1B\u6539\u5230\u4E0B\u65B9\u65F6\u5206\u9694\u7EBF\u4F1A\u79FB\u5230\u6458\u8981\u9876\u90E8\u3002" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-opts", role: "group", "aria-label": "\u6458\u8981\u4F4D\u7F6E", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              className: "dshv-opt",
              "data-active": position === "above" ? "true" : void 0,
              "aria-pressed": position === "above",
              onClick: () => setSummaryPosition("above"),
              children: "\u6B63\u6587\u4E0A\u65B9"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              className: "dshv-opt",
              "data-active": position === "below" ? "true" : void 0,
              "aria-pressed": position === "below",
              onClick: () => setSummaryPosition("below"),
              children: "\u6B63\u6587\u4E0B\u65B9"
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-label", children: "\u9ED8\u8BA4\u6717\u8BFB\u5185\u5BB9" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-hint", children: "\u70B9\u51FB\u6717\u8BFB\u6309\u94AE\u4E0E\u81EA\u52A8\u6717\u8BFB\u90FD\u6309\u6B64\u6267\u884C\uFF0C\u5207\u6362\u540E\u7ACB\u5373\u751F\u6548\u3002" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-opts", role: "group", "aria-label": "\u9ED8\u8BA4\u6717\u8BFB\u5185\u5BB9", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              className: "dshv-opt",
              "data-active": mode === "summary" ? "true" : void 0,
              "aria-pressed": mode === "summary",
              onClick: () => setReadMode("summary"),
              children: "\u8BFB\u6458\u8981"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              className: "dshv-opt",
              "data-active": mode === "full" ? "true" : void 0,
              "aria-pressed": mode === "full",
              onClick: () => setReadMode("full"),
              children: "\u8BFB\u5168\u6587"
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting dshv-setting-keys", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting-copy", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-label", children: "\u5FEB\u6377\u952E" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting-hint", children: [
            "\u6309\u4F4F ",
            hotkeyLabel(keys.hold),
            " \u8BF4\u8BDD\uFF0C\u677E\u5F00\u7ACB\u5373\u53D1\u9001\uFF1B\u6309 ",
            hotkeyLabel(keys.toggle),
            " \u5F00\u59CB\u542C\u5199\uFF0C\u518D\u6309\u4E00\u6B21\u505C\u6B62\uFF0C\u6587\u5B57\u7559\u5728\u8F93\u5165\u6846\u3002\u53EA\u5728\u8F93\u5165\u6846\u5185\u751F\u6548\u3002"
          ] }),
          keyError === null ? null : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-error", role: "alert", children: keyError })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-key-list", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-key-row", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-key-name", children: "\u6309\u4F4F\u8BF4\u8BDD" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("kbd", { className: "dshv-keycap", children: capturing === "hold" ? "\u6309\u952E\u2026" : hotkeyLabel(keys.hold) }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "button",
              {
                type: "button",
                className: "dshv-opt",
                "data-active": capturing === "hold" ? "true" : void 0,
                "aria-pressed": capturing === "hold",
                onClick: () => {
                  setKeyError(null);
                  setCapturing((v) => v === "hold" ? null : "hold");
                },
                children: capturing === "hold" ? "\u6309\u4E0B\u65B0\u952E" : "\u4FEE\u6539"
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "dshv-opt", onClick: () => bindDefault("hold"), children: "\u9ED8\u8BA4" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-key-row", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-key-name", children: "\u5F00 / \u505C\u542C\u5199" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("kbd", { className: "dshv-keycap", children: capturing === "toggle" ? "\u6309\u952E\u2026" : hotkeyLabel(keys.toggle) }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "button",
              {
                type: "button",
                className: "dshv-opt",
                "data-active": capturing === "toggle" ? "true" : void 0,
                "aria-pressed": capturing === "toggle",
                onClick: () => {
                  setKeyError(null);
                  setCapturing((v) => v === "toggle" ? null : "toggle");
                },
                children: capturing === "toggle" ? "\u6309\u4E0B\u65B0\u952E" : "\u4FEE\u6539"
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "dshv-opt", onClick: () => bindDefault("toggle"), children: "\u9ED8\u8BA4" })
          ] })
        ] })
      ] })
    ] })
  ] });
}
function ReplayButton({
  messageId,
  speak,
  isSpeaking,
  subscribeReplay,
  readMode: readMode2,
  hasSummary,
  subscribeReadMode: subscribeReadMode2
}) {
  const [speaking, setSpeaking] = (0, import_react.useState)(() => isSpeaking(messageId));
  const [mode, setMode] = (0, import_react.useState)(() => readMode2());
  (0, import_react.useEffect)(() => {
    const sync = () => setSpeaking(isSpeaking(messageId));
    sync();
    return subscribeReplay(sync);
  }, [messageId, isSpeaking, subscribeReplay]);
  (0, import_react.useEffect)(() => {
    const sync = () => setMode(readMode2());
    sync();
    return subscribeReadMode2(sync);
  }, [readMode2, subscribeReadMode2]);
  const label = speaking ? "\u505C\u6B62\u6717\u8BFB" : hasSummary(messageId) ? mode === "summary" ? "\u6717\u8BFB\u6458\u8981" : "\u6717\u8BFB\u5168\u6587" : "\u6717\u8BFB\u8FD9\u6761\u56DE\u590D";
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tooltip, { label, side: "top", portal: true, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-tip-anchor", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "button",
    {
      type: "button",
      className: "dshv-icon-btn dshv-replay",
      "data-speaking": speaking ? "true" : void 0,
      "aria-label": label,
      onClick: () => speak(messageId),
      children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", { className: "dshv-line-icon", width: "18", height: "18", viewBox: "0 0 24 24", "aria-hidden": "true", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M11 5 6 9H2v6h4l5 4V5Z" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { className: "dshv-wave dshv-wave-1", d: "M15.5 8.5a5 5 0 0 1 0 7" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { className: "dshv-wave dshv-wave-2", d: "M19 5a10 10 0 0 1 0 14" })
      ] })
    }
  ) }) });
}
var STATE_LABEL = {
  idle: "voice: tap to speak",
  recording: "voice: listening\u2026",
  speech: "voice: speaking\u2026",
  transcribing: "voice: transcribing\u2026",
  "loading-model": "voice: loading model\u2026"
};
var STATE_TOOLTIP = {
  idle: "\u8BED\u97F3\u8F93\u5165\uFF1A\u70B9\u51FB\u5F00\u59CB\u542C\u5199\uFF0C\u957F\u6309\u8BF4\u8BDD\u3001\u677E\u624B\u53D1\u9001",
  recording: "\u6B63\u5728\u542C\u5199\uFF1A\u70B9\u51FB\u505C\u6B62\u5E76\u8F6C\u5199",
  speech: "\u6B63\u5728\u542C\u5199",
  transcribing: "\u6B63\u5728\u8F6C\u5199\uFF0C\u8BF7\u7A0D\u5019",
  "loading-model": "\u6B63\u5728\u52A0\u8F7D\u8BED\u97F3\u6A21\u578B\uFF0C\u8BF7\u7A0D\u5019"
};
function joinDraft(base, text) {
  const b = base.replace(/\s+$/, "");
  return b === "" ? text : `${b} ${text}`;
}
function hasSpeechText(text) {
  return /[\p{L}\p{N}]/u.test(text);
}
var UI_CSS = `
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
   two arcs breathe outward, so \u201Cwhich reply is speaking\u201D is visible at a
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
/* Painted through the CSS Custom Highlight API: the read-along marker mutates
   no text nodes, so the host's transcript stays untouched. */
::highlight(dshv-speaking) {
  background-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4d6bfe) 30%, transparent);
  color: inherit;
}
/* Summary sits in the reply's own text column, directly above the body:
   accent-coloured prose, one hairline divider, no panel chrome. */
.dshv-summary-anchor { display: none }
.dshv-summary-host { display: block; min-width: 0 }
.dshv-summary {
  box-sizing: border-box; width: 100%;
  margin: 0 0 2px;
  padding: 0 0 10px;
  border: 0;
  border-bottom: .5px solid var(--dsw-alias-border-l4, rgba(127,127,127,.3));
  background: transparent;
}
.dshv-summary-head {
  display: flex; align-items: baseline; justify-content: space-between;
  gap: 12px; margin-bottom: 3px;
}
.dshv-summary-kicker {
  font-size: 11px; line-height: 16px; font-weight: 600;
  letter-spacing: .08em;
  color: var(--dsw-alias-state-business-primary, #4d6bfe);
}
.dshv-summary-text {
  margin: 0;
  font-size: 13.5px; line-height: 21px;
  color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4d6bfe) 82%, var(--dsw-alias-label-primary, #24292f));
  white-space: pre-wrap;
}
.dshv-summary-modes { display: inline-flex; align-items: center; gap: 10px }
.dshv-summary-mode {
  height: 16px; padding: 0;
  border: 0; background: none; cursor: pointer;
  font: inherit; font-size: 11px; line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
}
.dshv-summary-mode:hover { color: var(--dsw-alias-label-primary, #24292f) }
.dshv-summary-mode[data-active='true'] {
  color: var(--dsw-alias-state-business-primary, #4d6bfe);
  font-weight: 600;
}
/* Below the reply: the divider moves to the top edge. */
.dshv-summary[data-position='below'] {
  margin: 4px 0 0;
  padding: 10px 0 0;
  border-bottom: 0;
  border-top: .5px solid var(--dsw-alias-border-l4, rgba(127,127,127,.3));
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
.dshv-opt[data-active='true'] {
  color: var(--dsw-alias-label-primary, #24292f);
  background: var(--dsw-alias-bg-layer-1, #fff);
  box-shadow: 0 1px 2px rgba(0,0,0,.12);
  font-weight: 500;
}
.dshv-setting-keys { display: block }
.dshv-setting-copy { min-width: 0; flex: none }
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
`;
var styleInjected = false;
function useStyle(css) {
  (0, import_react.useEffect)(() => {
    if (styleInjected) return;
    styleInjected = true;
    const el = document.createElement("style");
    el.textContent = css;
    document.head.appendChild(el);
  }, [css]);
}
var WAVE_BARS = 28;
var CANCEL_DRAG_PX = 80;
var HOLD_THRESHOLD_MS = 260;
var KEY_HOLD_THRESHOLD_MS = 600;
var SPACE_HOLD_THRESHOLD_MS = 300;
function hotkeyLabel(key) {
  const mac = typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform ?? "");
  switch (key) {
    case "Control":
      return mac ? "\u2303" : "Ctrl";
    case "Alt":
      return mac ? "\u2325" : "Alt";
    case "Meta":
      return mac ? "\u2318" : "Win";
    case "Shift":
      return "Shift";
    case " ":
      return "Space";
    default:
      return key;
  }
}
function PressToTalkOverlay({
  levels,
  armedCancel,
  pending,
  partial,
  source,
  hotkey
}) {
  const accent = armedCancel ? "#f85149" : "#2ea043";
  const bars = Array.from({ length: WAVE_BARS }, (_, i) => levels[i] ?? 0);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-ptt-backdrop", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: `dshv-ptt-card${armedCancel ? " cancel" : ""}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: `dshv-ptt-wave${pending ? " frozen" : ""}`, children: bars.map((v, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      "span",
      {
        className: "dshv-ptt-bar",
        style: {
          // 3px floor keeps the baseline visible during silence
          height: `${3 + v * 37}px`,
          background: accent,
          opacity: 0.45 + v * 0.55
        }
      },
      i
    )) }),
    partial && !armedCancel ? (
      // The interim text is a preview, not the transcript that will be
      // sent — dim it once the final pass is running to say so.
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: `dshv-ptt-live${pending ? " stale" : ""}`, children: [
        partial,
        pending ? null : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-ptt-caret" })
      ] })
    ) : null,
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-ptt-hint", style: { color: armedCancel ? "#f85149" : "#8b949e" }, children: pending ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-ptt-spinner" }),
      "\u8BC6\u522B\u4E2D\u2026"
    ] }) : armedCancel ? "\u677E\u5F00\u624B\u6307 \u53D6\u6D88\u53D1\u9001" : source === "key" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      "\u677E\u5F00 ",
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-kbd", children: hotkeyLabel(hotkey) }),
      " \u53D1\u9001 \xB7",
      " ",
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-kbd", children: "Esc" }),
      " \u53D6\u6D88"
    ] }) : "\u677E\u5F00\u53D1\u9001 \xB7 \u4E0A\u6ED1\u53D6\u6D88" })
  ] }) });
}
function micErrorMessage(err) {
  const name = err instanceof DOMException ? err.name : "";
  const raw = err instanceof Error ? err.message : String(err);
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "\u9EA6\u514B\u98CE\u88AB\u62D2\u7EDD\uFF1A\u8BF7\u5728\u6D4F\u89C8\u5668\u5730\u5740\u680F\u7684\u6743\u9650\u8BBE\u7F6E\u91CC\u5141\u8BB8\u9EA6\u514B\u98CE";
    case "NotFoundError":
    case "OverconstrainedError":
      return "\u627E\u4E0D\u5230\u9EA6\u514B\u98CE\u8BBE\u5907\uFF1A\u8BF7\u68C0\u67E5\u7CFB\u7EDF\u8F93\u5165\u8BBE\u5907";
    case "NotReadableError":
      return "\u9EA6\u514B\u98CE\u88AB\u5176\u4ED6\u7A0B\u5E8F\u5360\u7528";
    default:
      return raw ? `\u9EA6\u514B\u98CE\u4E0D\u53EF\u7528\uFF1A${raw}` : "\u9EA6\u514B\u98CE\u4E0D\u53EF\u7528";
  }
}
function SendKeyMicCover({
  rect,
  armedCancel,
  pending
}) {
  const size = Math.min(rect.width, rect.height);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "div",
    {
      className: `dshv-sendcover${armedCancel ? " cancel" : ""}`,
      style: {
        left: rect.left + (rect.width - size) / 2,
        top: rect.top + (rect.height - size) / 2,
        width: size,
        height: size
      },
      children: pending ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "span",
        {
          className: "dshv-cover-spin",
          style: {
            width: size * 0.46,
            height: size * 0.46,
            borderRadius: 999,
            border: "2px solid rgba(255, 255, 255, 0.35)",
            borderTopColor: "#fff",
            animation: "dshv-spin 0.7s linear infinite"
          }
        }
      ) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
        "svg",
        {
          viewBox: "0 0 24 24",
          width: size * 0.52,
          height: size * 0.52,
          "aria-hidden": "true",
          fill: "none",
          stroke: "#fff",
          strokeWidth: 1.5,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M19 10v2a7 7 0 0 1-14 0v-2" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M12 19v3" })
          ]
        }
      )
    }
  );
}
function MicButton({ useSession, useInput, inputActions, skipPlayback, cancelTurn, subscribeAudio }) {
  const [asrState, setAsrState] = (0, import_react.useState)("idle");
  const [error, setError] = (0, import_react.useState)(null);
  const [notice, setNotice] = (0, import_react.useState)(null);
  const noticeTimerRef = (0, import_react.useRef)(null);
  const expectTranscriptRef = (0, import_react.useRef)(false);
  const engineRef = (0, import_react.useRef)(null);
  const configRef = (0, import_react.useRef)(null);
  const actionsRef = (0, import_react.useRef)(inputActions);
  const draftRef = (0, import_react.useRef)("");
  const runningRef = (0, import_react.useRef)(false);
  const [holding, setHolding] = (0, import_react.useState)(false);
  const [armedCancel, setArmedCancel] = (0, import_react.useState)(false);
  const [levels, setLevels] = (0, import_react.useState)([]);
  const [partial, setPartial] = (0, import_react.useState)("");
  const [pending, setPending] = (0, import_react.useState)(false);
  const baseDraftRef = (0, import_react.useRef)("");
  const paintedRef = (0, import_react.useRef)(null);
  const [playing, setPlaying] = (0, import_react.useState)(false);
  const [callMode, setCallMode] = (0, import_react.useState)(false);
  const callActiveRef = (0, import_react.useRef)(false);
  const callModeRef = (0, import_react.useRef)(false);
  const playingRef = (0, import_react.useRef)(false);
  const restartTimerRef = (0, import_react.useRef)(null);
  const [holdSource, setHoldSource] = (0, import_react.useState)("pointer");
  const holdSourceRef = (0, import_react.useRef)(null);
  const holdTimerRef = (0, import_react.useRef)(null);
  const startYRef = (0, import_react.useRef)(0);
  const armedCancelRef = (0, import_react.useRef)(false);
  const holdingRef = (0, import_react.useRef)(false);
  const shortcutsRef = (0, import_react.useRef)(shortcutSettings());
  const [shortcuts, setShortcutsState] = (0, import_react.useState)(() => shortcutSettings());
  const toggleCandidateRef = (0, import_react.useRef)(false);
  const toggleChordRef = (0, import_react.useRef)(false);
  const submitOnTranscriptRef = (0, import_react.useRef)(null);
  const suppressClickRef = (0, import_react.useRef)(false);
  const [sendRect, setSendRect] = (0, import_react.useState)(null);
  const draft = useInput ? useInput((s) => s === void 0 ? void 0 : s.draft) : void 0;
  const running = useSession ? useSession((s) => s === void 0 ? void 0 : s.running) : void 0;
  const bargeRef = (0, import_react.useRef)({ skipPlayback, cancelTurn });
  (0, import_react.useEffect)(() => {
    bargeRef.current = { skipPlayback, cancelTurn };
  }, [skipPlayback, cancelTurn]);
  (0, import_react.useEffect)(() => {
    actionsRef.current = inputActions;
  }, [inputActions]);
  (0, import_react.useEffect)(() => {
    const sync = () => {
      const next = shortcutSettings();
      shortcutsRef.current = next;
      setShortcutsState(next);
    };
    sync();
    return subscribeShortcuts(sync);
  }, []);
  const restorePaintedDraft = () => {
    if (paintedRef.current === null) return;
    paintedRef.current = null;
    draftRef.current = baseDraftRef.current;
    const actions = actionsRef.current;
    if (typeof actions?.setDraft === "function") actions.setDraft(baseDraftRef.current);
  };
  const showNotice = (text) => {
    setNotice(text);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, 3200);
  };
  (0, import_react.useEffect)(() => () => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
  }, []);
  (0, import_react.useEffect)(() => {
    if (draft !== void 0) draftRef.current = String(draft ?? "");
  }, [draft]);
  (0, import_react.useEffect)(() => {
    runningRef.current = running === true;
  }, [running]);
  (0, import_react.useEffect)(() => {
    if (typeof subscribeAudio !== "function") return;
    const stop = subscribeAudio((s) => {
      playingRef.current = s.playing;
      setPlaying(s.playing);
    });
    return stop;
  }, [subscribeAudio]);
  const maybeRestartCall = () => {
    if (!callActiveRef.current) return;
    if (!callModeRef.current) return;
    if (playingRef.current || holdingRef.current) return;
    if (engineRef.current === null || engineRef.current.state !== "idle") return;
    if (restartTimerRef.current !== null) clearTimeout(restartTimerRef.current);
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null;
      const engine = engineRef.current;
      if (!callActiveRef.current || engine === null || engine.state !== "idle") return;
      if (playingRef.current || holdingRef.current) return;
      void engine.start().catch((e) => {
        setError(micErrorMessage(e));
        callActiveRef.current = false;
      });
    }, 250);
  };
  (0, import_react.useEffect)(() => {
    if (!playing) maybeRestartCall();
  }, [playing]);
  (0, import_react.useEffect)(() => {
    if (running !== true) maybeRestartCall();
  }, [running]);
  (0, import_react.useEffect)(() => () => {
    callActiveRef.current = false;
    if (restartTimerRef.current !== null) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);
  (0, import_react.useEffect)(() => {
    let cancelled = false;
    const boot = (attempt) => {
      loadConfig().then((c) => {
        if (cancelled) return;
        setError(null);
        configRef.current = {
          ...c.asr,
          mode: c.asr.mode ?? "toggle",
          callMode: c.asr.callMode === true
        };
        const engine = createAsrEngine(c.asr, c.basePath, getEchoReference);
        engine.onState((next) => {
          if (next === "recording") {
            baseDraftRef.current = draftRef.current;
            paintedRef.current = null;
          }
          setAsrState(next);
        });
        engine.onSpeechStart(() => {
          const { skipPlayback: skip, cancelTurn: cancel } = bargeRef.current;
          skip();
          if (runningRef.current) cancel();
        });
        engine.onSegment((text) => {
          setPending(false);
          setPartial("");
          setSendRect(null);
          const actions = actionsRef.current;
          if (!actions || typeof actions.setDraft !== "function") return;
          const trimmed = text.trim();
          if (!hasSpeechText(trimmed)) {
            restorePaintedDraft();
            if (expectTranscriptRef.current) {
              expectTranscriptRef.current = false;
              showNotice("\u672A\u8BC6\u522B\u5230\u4EFB\u4F55\u8BED\u97F3\uFF0C\u8BF7\u518D\u8BF4\u4E00\u904D");
            }
            return;
          }
          expectTranscriptRef.current = false;
          const base = paintedRef.current === null ? draftRef.current : baseDraftRef.current;
          const next = joinDraft(base, trimmed);
          baseDraftRef.current = next;
          draftRef.current = next;
          paintedRef.current = null;
          actions.setDraft(next);
          const submitNow = submitOnTranscriptRef.current ?? c.asr.autoSend;
          submitOnTranscriptRef.current = null;
          if (submitNow && typeof actions.submit === "function") {
            setTimeout(() => {
              try {
                actions.submit?.();
              } catch {
              }
              if (c.asr.stopAfterSend) void engine.stop().catch(() => void 0);
            }, 60);
          }
        });
        engineRef.current = engine;
        const stored = readCallMode();
        const want = stored ?? c.asr.callMode === true;
        callModeRef.current = want;
        setCallMode(want);
        if (want) {
          callActiveRef.current = true;
          setTimeout(() => {
            const e = engineRef.current;
            if (e && e.state === "idle") {
              expectTranscriptRef.current = false;
              void e.start().catch((failure) => {
                setError(micErrorMessage(failure));
                callActiveRef.current = false;
              });
            }
          }, 0);
        }
      }).catch((e) => {
        if (cancelled) return;
        if (attempt === 0) setError(String(e));
        if (attempt < 10) {
          setTimeout(() => {
            if (!cancelled) boot(attempt + 1);
          }, 1e3);
          return;
        }
        setError(String(e));
      });
    };
    boot(0);
    return () => {
      cancelled = true;
      void engineRef.current?.stop();
      engineRef.current = null;
    };
  }, []);
  (0, import_react.useEffect)(() => {
    if (error === null) return;
    const t = setTimeout(() => setError(null), 4e3);
    return () => clearTimeout(t);
  }, [error]);
  const toggleDictation = async (onTranscript) => {
    const engine = engineRef.current;
    if (!engine) return;
    setError(null);
    setNotice(null);
    try {
      submitOnTranscriptRef.current = onTranscript;
      if (engine.state === "idle") {
        callActiveRef.current = false;
        expectTranscriptRef.current = true;
        if (playingRef.current) bargeRef.current.skipPlayback();
        await engine.start();
      } else {
        callActiveRef.current = false;
        await engine.stop();
        if (expectTranscriptRef.current) {
          expectTranscriptRef.current = false;
          showNotice("\u672A\u8BC6\u522B\u5230\u4EFB\u4F55\u8BED\u97F3\uFF0C\u8BF7\u518D\u8BF4\u4E00\u904D");
        }
      }
    } catch (e) {
      submitOnTranscriptRef.current = null;
      expectTranscriptRef.current = false;
      setError(String(e instanceof Error ? e.message : e));
    }
  };
  const toggle = async () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    await toggleDictation(null);
  };
  const toggleCall = () => {
    const next = !callModeRef.current;
    callModeRef.current = next;
    setCallMode(next);
    writeCallMode(next);
    const engine = engineRef.current;
    if (next) {
      callActiveRef.current = true;
      if (engine && engine.state === "idle" && !playingRef.current) {
        expectTranscriptRef.current = false;
        void engine.start().catch((failure) => {
          setError(micErrorMessage(failure));
          callActiveRef.current = false;
        });
      }
      return;
    }
    callActiveRef.current = false;
    if (engine && engine.state !== "idle") void engine.stop().catch(() => void 0);
  };
  (0, import_react.useEffect)(() => {
    const engine = engineRef.current;
    if (!holding || !engine) return;
    setLevels([]);
    return engine.onLevel((level) => {
      setLevels((prev) => {
        const next = prev.length < WAVE_BARS ? [...prev, level] : [...prev.slice(1), level];
        return next;
      });
    });
  }, [holding]);
  (0, import_react.useEffect)(() => {
    const engine = engineRef.current;
    const listening = holding || asrState === "recording";
    if (!listening || !engine || typeof engine.onPartial !== "function") return;
    setPartial("");
    return engine.onPartial((text) => {
      setPartial(hasSpeechText(text) ? text : "");
      const actions = actionsRef.current;
      if (typeof actions?.setDraft !== "function") return;
      const base = baseDraftRef.current;
      if (!hasSpeechText(text)) {
        if (paintedRef.current !== null) {
          paintedRef.current = null;
          draftRef.current = base;
          actions.setDraft(base);
        }
        return;
      }
      const next = joinDraft(base, text);
      paintedRef.current = next;
      actions.setDraft(next);
    });
  }, [holding, asrState]);
  (0, import_react.useEffect)(() => {
    if (!pending) return;
    if (asrState === "transcribing" || asrState === "loading-model") return;
    const grace = asrState === "idle" ? 220 : 12e3;
    const t = setTimeout(() => {
      setPending(false);
      setPartial("");
      restorePaintedDraft();
      setSendRect(null);
      submitOnTranscriptRef.current = null;
      if (expectTranscriptRef.current) {
        expectTranscriptRef.current = false;
        showNotice("\u672A\u8BC6\u522B\u5230\u4EFB\u4F55\u8BED\u97F3\uFF0C\u8BF7\u518D\u8BF4\u4E00\u904D");
      }
    }, grace);
    return () => clearTimeout(t);
  }, [pending, asrState]);
  const endHold = (cancel) => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (!holdingRef.current) {
      holdSourceRef.current = null;
      return;
    }
    const source = holdSourceRef.current;
    holdingRef.current = false;
    holdSourceRef.current = null;
    if (source === "pointer") suppressClickRef.current = true;
    setHolding(false);
    setArmedCancel(false);
    armedCancelRef.current = false;
    const engine = engineRef.current;
    if (cancel) {
      setSendRect(null);
      setPartial("");
      restorePaintedDraft();
      setPending(false);
      submitOnTranscriptRef.current = null;
      expectTranscriptRef.current = false;
      void engine?.cancel();
      return;
    }
    setPending(true);
    submitOnTranscriptRef.current = true;
    void engine?.stop();
  };
  const beginHold = (clientY, capture, overlayTarget, source = "pointer", thresholdMs = HOLD_THRESHOLD_MS) => {
    if (engineRef.current === null) return;
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    startYRef.current = clientY;
    holdSourceRef.current = source;
    capture?.();
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      holdingRef.current = true;
      setHoldSource(source);
      setHolding(true);
      setPending(false);
      setPartial("");
      setError(null);
      setNotice(null);
      expectTranscriptRef.current = true;
      const target = overlayTarget?.();
      if (target) {
        const r = target.getBoundingClientRect();
        setSendRect({ left: r.left, top: r.top, width: r.width, height: r.height });
      }
      void engineRef.current?.start({ hold: true }).catch((err) => {
        setError(micErrorMessage(err));
        expectTranscriptRef.current = false;
        holdingRef.current = false;
        holdSourceRef.current = null;
        setHolding(false);
        setSendRect(null);
      });
    }, thresholdMs);
  };
  const moveHold = (clientY) => {
    if (!holdingRef.current) return;
    if (holdSourceRef.current === "key") return;
    const armed = startYRef.current - clientY > CANCEL_DRAG_PX;
    if (armed !== armedCancelRef.current) {
      armedCancelRef.current = armed;
      setArmedCancel(armed);
    }
  };
  const holdProps = {
    onPointerDown: (e) => {
      beginHold(e.clientY, () => {
        try {
          ;
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
        }
      });
    },
    onPointerMove: (e) => moveHold(e.clientY),
    onPointerUp: () => {
      if (holdSourceRef.current === "key") return;
      endHold(armedCancelRef.current);
    },
    onPointerCancel: () => {
      if (holdSourceRef.current === "key") return;
      endHold(true);
    }
  };
  const anchorRef = (0, import_react.useRef)(null);
  const findSendKey = () => {
    const anchor = anchorRef.current;
    if (!anchor) return null;
    let node = anchor.parentElement;
    for (let depth = 0; node && depth < 4; depth++) {
      const buttons = Array.from(node.querySelectorAll("button")).filter(
        // Our own slot buttons sit in the same trailing cluster; the send key
        // is the last button that does not belong to the voice plugin.
        (b) => b !== anchor && !anchor.contains(b) && b.getAttribute("data-dshv") === null
      );
      if (buttons.length > 0) return buttons[buttons.length - 1];
      node = node.parentElement;
    }
    return null;
  };
  const findSendKeyRef = (0, import_react.useRef)(findSendKey);
  findSendKeyRef.current = findSendKey;
  const beginHoldRef = (0, import_react.useRef)(beginHold);
  beginHoldRef.current = beginHold;
  const moveHoldRef = (0, import_react.useRef)(moveHold);
  moveHoldRef.current = moveHold;
  const endHoldRef = (0, import_react.useRef)(endHold);
  endHoldRef.current = endHold;
  (0, import_react.useEffect)(() => {
    const onDown = (e) => {
      const key = findSendKeyRef.current();
      if (!key) return;
      const r = key.getBoundingClientRect();
      const hit = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!hit) return;
      beginHoldRef.current(e.clientY, void 0, () => findSendKeyRef.current());
    };
    const onMove = (e) => moveHoldRef.current(e.clientY);
    const onUp = () => {
      if (holdSourceRef.current === "key") return;
      endHoldRef.current(armedCancelRef.current);
    };
    const onCancel = () => {
      if (holdSourceRef.current === "key") return;
      endHoldRef.current(true);
    };
    const onClick = (e) => {
      if (!suppressClickRef.current) return;
      const key = findSendKeyRef.current();
      const target = e.target;
      if (!key || !target || !(key === target || key.contains(target))) return;
      suppressClickRef.current = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("click", onClick, true);
    };
  }, []);
  const composerFocused = () => {
    const card = anchorRef.current?.closest("[data-composer-card]");
    const active = document.activeElement;
    return card !== null && active instanceof Node && card.contains(active);
  };
  const insertShortcutCharacter = (key) => {
    if (key !== " " && key.length !== 1) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return;
    if (!active.isContentEditable && active.tagName !== "TEXTAREA") return;
    const text = key === " " ? " " : key;
    let inserted = false;
    try {
      inserted = document.execCommand("insertText", false, text);
    } catch {
    }
    if (inserted) return;
    const actions = actionsRef.current;
    if (typeof actions?.setDraft !== "function") return;
    const next = draftRef.current + text;
    draftRef.current = next;
    actions.setDraft(next);
  };
  const toggleDictationRef = (0, import_react.useRef)(toggleDictation);
  toggleDictationRef.current = toggleDictation;
  (0, import_react.useEffect)(() => {
    const onKeyDown = (e) => {
      if (e.isComposing) return;
      const keys = shortcutsRef.current;
      if (holdSourceRef.current === "key") {
        if (e.key === keys.hold) return;
        endHoldRef.current(true);
        return;
      }
      if (!composerFocused()) return;
      if (e.key === keys.toggle && !e.repeat) {
        toggleCandidateRef.current = true;
        toggleChordRef.current = false;
        if (keys.toggle.length === 1) e.preventDefault();
        return;
      }
      if (toggleCandidateRef.current) toggleChordRef.current = true;
      if (e.key !== keys.hold || e.repeat) return;
      if (toggleCandidateRef.current) return;
      if (keys.hold === " " && (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey)) return;
      if (keys.hold.length === 1) e.preventDefault();
      const engine = engineRef.current;
      if (engine === null || engine.state !== "idle") return;
      beginHoldRef.current(
        0,
        void 0,
        () => findSendKeyRef.current(),
        "key",
        keys.hold === " " ? SPACE_HOLD_THRESHOLD_MS : KEY_HOLD_THRESHOLD_MS
      );
    };
    const onKeyUp = (e) => {
      const keys = shortcutsRef.current;
      if (holdSourceRef.current === "key") {
        if (e.key !== keys.hold) return;
        const engaged = holdingRef.current;
        endHoldRef.current(false);
        if (!engaged) insertShortcutCharacter(keys.hold);
        return;
      }
      if (e.key === keys.toggle && toggleCandidateRef.current) {
        if (holdSourceRef.current !== null) {
          toggleCandidateRef.current = false;
          toggleChordRef.current = false;
          return;
        }
        const chord = toggleChordRef.current;
        toggleCandidateRef.current = false;
        toggleChordRef.current = false;
        if (!chord) void toggleDictationRef.current(false);
      }
    };
    const onBlur = () => {
      if (holdSourceRef.current === "key") endHoldRef.current(true);
      toggleCandidateRef.current = false;
      toggleChordRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
  useStyle(UI_CSS);
  const label = error ? "voice error" : asrState === "idle" ? "mic" : STATE_LABEL[asrState].replace("voice: ", "");
  const busy = asrState === "transcribing" || asrState === "loading-model";
  const micState = error ? "error" : busy ? "busy" : asrState === "recording" ? "recording" : "idle";
  const indicator = busy ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-spinner" }) : asrState === "recording" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.IconStopFillRegular, { size: 14 }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.IconMicrophoneOutlineRegular, { size: 18 });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
    holding || pending ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      PressToTalkOverlay,
      {
        levels,
        armedCancel,
        pending,
        partial,
        source: holdSource,
        hotkey: shortcuts.hold
      }
    ) : null,
    (holding || pending) && sendRect ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SendKeyMicCover, { rect: sendRect, armedCancel, pending }) : null,
    error ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-toast", children: error }) : notice ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-toast", "data-tone": "info", role: "status", children: notice }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dshv-composer-voice", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        import_dsh_client_ui_primitives.Tooltip,
        {
          label: callMode ? "\u901A\u8BDD\u6A21\u5F0F\u5DF2\u5F00\u542F\uFF1A\u56DE\u7B54\u7ED3\u675F\u540E\u81EA\u52A8\u7EE7\u7EED\u8046\u542C" : "\u901A\u8BDD\u6A21\u5F0F\uFF1A\u5F00\u542F\u540E\u514D\u6309\u4F4F\uFF0C\u81EA\u52A8\u63A5\u7740\u8046\u542C",
          side: "top",
          portal: true,
          children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-tip-anchor", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              className: "dshv-icon-btn",
              "data-dshv": "call",
              "data-active": callMode ? "true" : void 0,
              onClick: toggleCall,
              "aria-label": callMode ? "\u5173\u95ED\u901A\u8BDD\u6A21\u5F0F" : "\u5F00\u542F\u901A\u8BDD\u6A21\u5F0F",
              "aria-pressed": callMode,
              children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("svg", { className: "dshv-line-icon", width: "18", height: "18", viewBox: "0 0 24 24", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l2.02-2.02a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" }) })
            }
          ) })
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        import_dsh_client_ui_primitives.Tooltip,
        {
          label: error ?? `${STATE_TOOLTIP[asrState]}${asrState === "idle" ? `\uFF08\u6309\u4F4F ${hotkeyLabel(shortcuts.hold)} \u8BF4\u8BDD\uFF0C\u6309 ${hotkeyLabel(shortcuts.toggle)} \u5F00/\u505C\uFF09` : ""}`,
          side: "top",
          portal: true,
          children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-tip-anchor", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
            "button",
            {
              ref: anchorRef,
              className: "dshv-icon-btn dshv-mic",
              "data-state": micState,
              "data-dshv": "mic",
              onClick: toggle,
              ...holdProps,
              "aria-label": error ?? (asrState === "recording" ? "\u505C\u6B62\u542C\u5199" : STATE_LABEL[asrState]),
              children: [
                indicator,
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-visually-hidden", children: holding ? armedCancel ? "\u677E\u5F00\u53D6\u6D88" : "\u677E\u5F00\u53D1\u9001" : label })
              ]
            }
          ) })
        }
      )
    ] })
  ] });
}
return module.exports; } });
