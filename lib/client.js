window.__ModuleLoader__.load({ id: "@zgsgs/dsh-voice-desk", factory: (require) => {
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
  AI_INTEGRATION_PROMPT: () => AI_INTEGRATION_PROMPT,
  DEFAULT_SHORTCUTS: () => DEFAULT_SHORTCUTS,
  DEFAULT_SPEECH: () => DEFAULT_SPEECH,
  DEFAULT_VOICE: () => DEFAULT_VOICE,
  MicButton: () => MicButton,
  ReplayButton: () => ReplayButton,
  UI_CSS: () => UI_CSS,
  VOICE_CAPABILITY_HINT: () => VOICE_CAPABILITY_HINT,
  VOICE_OPTIONS: () => VOICE_OPTIONS,
  VoiceSettings: () => VoiceSettings,
  __clearFrameClaims: () => __clearFrameClaims,
  __resetShortcutCache: () => __resetShortcutCache,
  __resetSpeechCache: () => __resetSpeechCache,
  __resetVoiceConfigCache: () => __resetVoiceConfigCache,
  adoptHostSpeech: () => adoptHostSpeech,
  apply: () => apply,
  inject: () => inject,
  resetShortcut: () => resetShortcut,
  setProviderVoice: () => setProviderVoice,
  setShortcut: () => setShortcut,
  setSpeechSetting: () => setSpeechSetting,
  setVoice: () => setVoice,
  shortcutSettings: () => shortcutSettings,
  speechFromHost: () => speechFromHost,
  speechSettings: () => speechSettings,
  subscribeShortcuts: () => subscribeShortcuts,
  subscribeSpeech: () => subscribeSpeech,
  ttsInfoFromHost: () => ttsInfoFromHost
});
module.exports = __toCommonJS(client_exports);
var import_react = require("react");
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");

// src/highlight-settings.ts
var DEFAULT_HIGHLIGHT = {
  mode: "background",
  color: "#ffd400",
  opacity: 60,
  textColor: "#7ee787"
};
var HIGHLIGHT_KEY = "dsh-voice:highlight";
var highlightOverride = null;
var highlightListeners = /* @__PURE__ */ new Set();
function validColor(value) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}
function clampOpacity(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(90, Math.max(10, Math.round(value)));
}
function normalize(parsed) {
  if (!validColor(parsed.color)) return null;
  const opacity = clampOpacity(parsed.opacity);
  if (opacity === null) return null;
  return {
    mode: parsed.mode === "text" ? "text" : "background",
    color: parsed.color.toLowerCase(),
    opacity,
    textColor: validColor(parsed.textColor) ? parsed.textColor.toLowerCase() : DEFAULT_HIGHLIGHT.textColor
  };
}
function highlightSettings() {
  if (highlightOverride !== null) return highlightOverride;
  try {
    const raw = localStorage.getItem(HIGHLIGHT_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      const settings = normalize(parsed);
      if (settings !== null) return settings;
    }
  } catch {
  }
  return { ...DEFAULT_HIGHLIGHT };
}
function subscribeHighlight(fn) {
  highlightListeners.add(fn);
  return () => highlightListeners.delete(fn);
}
function emitHighlight() {
  applyHighlightTheme();
  for (const fn of highlightListeners) fn();
}
function save(next) {
  highlightOverride = next;
  try {
    localStorage.setItem(HIGHLIGHT_KEY, JSON.stringify(next));
  } catch {
  }
  emitHighlight();
}
function setHighlightColor(color) {
  if (!validColor(color)) return false;
  save({ ...highlightSettings(), color: color.toLowerCase() });
  return true;
}
function setHighlightTextColor(color) {
  if (!validColor(color)) return false;
  save({ ...highlightSettings(), textColor: color.toLowerCase() });
  return true;
}
function setHighlightMode(mode) {
  if (mode !== "background" && mode !== "text") return false;
  save({ ...highlightSettings(), mode });
  return true;
}
function setHighlightOpacity(opacity) {
  const clamped = clampOpacity(opacity);
  if (clamped === null) return false;
  save({ ...highlightSettings(), opacity: clamped });
  return true;
}
function resetHighlight() {
  save({ ...DEFAULT_HIGHLIGHT });
}
function applyHighlightTheme(settings = highlightSettings()) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.dshvHighlightMode = settings.mode;
  root.style.setProperty("--dshv-highlight-color", settings.color);
  root.style.setProperty("--dshv-highlight-opacity", `${settings.opacity}%`);
  root.style.setProperty("--dshv-highlight-text-color", settings.textColor);
}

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
      if (e.hasAttribute("data-message-bubble")) return true;
    }
    el = el.parentNode;
  }
  return false;
}
function buildTextIndex(root) {
  const roots = Array.isArray(root) ? root : [root];
  const first = roots[0];
  const doc = first?.ownerDocument ?? first;
  const chars = [];
  const points = [];
  for (const item of roots) {
    if (doc === null || item === null) continue;
    const walker = doc.createTreeWalker(
      item,
      4
      /* NodeFilter.SHOW_TEXT */
    );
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
  }
  return { chars: chars.join("").toLowerCase(), points };
}
function findSpokenMatch(root, needle, after) {
  const target = normalizeForMatch(needle);
  if (target === "") return null;
  const { chars, points } = buildTextIndex(root);
  if (chars === "") return null;
  const from = after === void 0 ? -1 : Math.max(0, after);
  const at = from < 0 ? chars.lastIndexOf(target) : chars.indexOf(target, from);
  if (at < 0) return null;
  const start = points[at];
  const endPoint = points[at + target.length - 1];
  if (start === void 0 || endPoint === void 0) return null;
  const range = start.node.ownerDocument.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(endPoint.node, endPoint.offset + 1);
  return { range, start: at, length: target.length };
}
function supportsHighlightApi() {
  if (typeof CSS === "undefined") return false;
  const css = CSS;
  return typeof css.Highlight === "function" && css.highlights instanceof Map;
}
var INLINE_SELECTOR = '[data-dshv="speaking-inline"]';
var inlineWraps = [];
function clearInlineHighlight() {
  for (const span of inlineWraps) {
    const parent = span.parentNode;
    if (parent === null) continue;
    while (span.firstChild !== null) parent.insertBefore(span.firstChild, span);
    parent.removeChild(span);
    if (typeof parent.normalize === "function") parent.normalize();
  }
  inlineWraps = [];
}
function paintInline(range) {
  const common = range.commonAncestorContainer;
  const doc = common.ownerDocument ?? common;
  if (doc === null) return false;
  const nodes = [];
  if (common.nodeType === 3) {
    nodes.push(common);
  } else {
    const walker = doc.createTreeWalker(
      common,
      4
      /* NodeFilter.SHOW_TEXT */
    );
    let node = walker.nextNode();
    while (node !== null) {
      try {
        if (range.intersectsNode(node)) nodes.push(node);
      } catch {
      }
      node = walker.nextNode();
    }
  }
  const spans = [];
  for (const text of nodes) {
    if (text.parentNode === null) continue;
    let start = 0;
    let end = text.data.length;
    if (text === range.startContainer) start = range.startOffset;
    if (text === range.endContainer) end = range.endOffset;
    if (start >= end) continue;
    let target = text;
    if (start > 0) target = text.splitText(start);
    if (target.data.length > end - start) target.splitText(end - start);
    if (target.data.length === 0) continue;
    const span = doc.createElement("span");
    span.className = "dshv-speaking-inline";
    span.setAttribute("data-dshv", "speaking-inline");
    target.parentNode.insertBefore(span, target);
    span.appendChild(target);
    spans.push(span);
  }
  inlineWraps = spans;
  return spans.length > 0;
}
var AUTO_FOLLOW_PAUSE_MS = 4e3;
var lastUserScrollAt = null;
var scrollIntentListening = false;
function markUserScroll() {
  lastUserScrollAt = Date.now();
}
function userScrolledRecently() {
  return lastUserScrollAt !== null && Date.now() - lastUserScrollAt < AUTO_FOLLOW_PAUSE_MS;
}
function listenForScrollIntent() {
  if (scrollIntentListening || typeof window === "undefined") return;
  window.addEventListener("wheel", markUserScroll, { passive: true, capture: true });
  window.addEventListener("touchmove", markUserScroll, { passive: true, capture: true });
  scrollIntentListening = true;
}
function stopListeningForScrollIntent() {
  if (!scrollIntentListening || typeof window === "undefined") return;
  window.removeEventListener("wheel", markUserScroll, true);
  window.removeEventListener("touchmove", markUserScroll, true);
  scrollIntentListening = false;
}
function rangeVisible(range) {
  if (typeof window === "undefined" || typeof range.getClientRects !== "function") return true;
  const rects = range.getClientRects();
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth) return true;
  }
  return false;
}
function revealRange(range) {
  if (rangeVisible(range)) return;
  if (userScrolledRecently()) return;
  const start = range.startContainer;
  const host = start.nodeType === 1 ? start : start.parentElement;
  const wrapped = host !== null && typeof host.closest === "function" ? host.closest(INLINE_SELECTOR) : null;
  const el = wrapped?.parentElement ?? host;
  if (el === null || typeof el.scrollIntoView !== "function") return;
  try {
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
  } catch {
    try {
      el.scrollIntoView();
    } catch {
    }
  }
}
var speechCursor = null;
function resetSpokenCursor() {
  speechCursor = null;
}
function findReplayAnchor(scope, messageId) {
  const buttons = Array.from(scope.querySelectorAll(".dshv-replay"));
  if (messageId !== void 0) {
    return buttons.find((button) => button.dataset.dshvReplayMessage === messageId) ?? null;
  }
  return buttons.length > 0 ? buttons[buttons.length - 1] : null;
}
function blockText(el) {
  const text = el.innerText ?? el.textContent ?? "";
  return text.replace(/\s+/g, " ").trim();
}
function isCostBlock(el) {
  return /^本轮费用\s*≈/.test(blockText(el));
}
function turnContentBlocks(anchor) {
  const footer = anchor.closest("[data-chat-turn]");
  if (footer === null) return null;
  const turn = footer.getAttribute("data-chat-turn");
  const parent = footer.parentElement;
  if (turn === null || parent === null) return null;
  const blocks = Array.from(parent.children).filter((el) => {
    if (el === footer) return false;
    if (el.getAttribute("data-chat-turn") !== turn) return false;
    if (el.querySelector(".dshv-replay") !== null) return false;
    if (el.hasAttribute("data-message-bubble") || el.querySelector("[data-message-bubble]") !== null) return false;
    if (isCostBlock(el)) return false;
    const kind = el.getAttribute("data-chat-flow-kind");
    if (kind !== null) return kind === "assistant-step" && blockText(el) !== "";
    return blockText(el) !== "";
  });
  if (blocks.length > 0) return blocks;
  const prev = footer.previousElementSibling;
  if (prev !== null && prev.querySelector(".dshv-replay") === null && prev.querySelector("[data-message-bubble]") === null && !isCostBlock(prev) && blockText(prev) !== "") {
    return [prev];
  }
  return null;
}
function resolveSpeechRoot(root, messageId) {
  if (typeof root.querySelectorAll !== "function") return root;
  const scope = root;
  const anchor = findReplayAnchor(scope, messageId);
  if (anchor !== null) return turnContentBlocks(anchor);
  if (messageId !== void 0) {
    const nodes = scope.querySelectorAll("[data-chat-node-key]");
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      const node = nodes[i];
      if (!(node instanceof Element) || !node.dataset.chatNodeKey?.includes(messageId)) continue;
      const turn = node.closest("[data-chat-turn]");
      return turn ?? node;
    }
    return null;
  }
  const turns = scope.querySelectorAll("[data-chat-turn]");
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (!(turn instanceof Element)) continue;
    if (turn.hasAttribute("hidden") || turn.closest("[hidden], [data-turn-process-hidden]") !== null) continue;
    return turn;
  }
  return root;
}
function locateSpokenText(root, text, frame) {
  if (frame === void 0) return findSpokenMatch(root, text);
  const scoped = resolveSpeechRoot(root, frame.messageId);
  if (scoped === null) return null;
  const previous = speechCursor;
  const scope = frame.messageId ?? "";
  const sessionChanged = previous === null || previous.sessionId !== frame.sessionId;
  const scopeChanged = previous !== null && previous.scope !== scope;
  const sequenceRestarted = previous !== null && frame.seq <= previous.seq;
  if (sessionChanged || scopeChanged || sequenceRestarted) {
    const match2 = findSpokenMatch(scoped, text);
    if (match2 !== null) speechCursor = {
      sessionId: frame.sessionId,
      seq: frame.seq,
      scope,
      end: match2.start + match2.length
    };
    return match2;
  }
  let match = findSpokenMatch(scoped, text, previous.end);
  if (match === null) {
    match = findSpokenMatch(scoped, text);
    if (match !== null) {
      speechCursor = {
        sessionId: frame.sessionId,
        seq: frame.seq,
        scope,
        end: match.start + match.length
      };
      return match;
    }
    return null;
  }
  speechCursor = {
    sessionId: frame.sessionId,
    seq: frame.seq,
    scope,
    end: match.start + match.length
  };
  return match;
}
function highlightSpokenText(root, text, frame) {
  clearInlineHighlight();
  const match = locateSpokenText(root, text, frame);
  if (match === null) return false;
  const range = match.range;
  applyHighlightTheme();
  if (supportsHighlightApi()) {
    const css = CSS;
    css.highlights.set(HIGHLIGHT_NAME, new css.Highlight(range));
    listenForScrollIntent();
    revealRange(range);
    return true;
  }
  const painted = paintInline(range);
  if (painted) {
    listenForScrollIntent();
    revealRange(range);
  }
  return painted;
}
function clearSpokenHighlight() {
  clearInlineHighlight();
  stopListeningForScrollIntent();
  lastUserScrollAt = null;
  if (!supportsHighlightApi()) return;
  CSS.highlights.delete(HIGHLIGHT_NAME);
}

// src/speech-engine.ts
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
var VISUAL_FENCE_LANGS = /* @__PURE__ */ new Set([
  "mermaid",
  "chart",
  "charts",
  "graph",
  "flow",
  "flowchart",
  "plantuml",
  "vega",
  "vega-lite",
  "echarts",
  "diagram",
  "svg"
]);
var IMAGE_ONLY_LINE = /^\s*(?:!\[[^\]]*\]\([^)]*\)|!\[[^\]]*\]\[[^\]]*\]|<img\b[^>]*>)\s*$/iu;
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
var GENERIC_IMAGE_CAPTION = /^(?:image|img|photo|picture|chart|graph|diagram|screenshot|图片|图像|照片|图表|表格|示意图|流程图|截图|图\s*\d+|表\s*\d+)$/iu;
function plainCaption(value) {
  return value.replace(/[`*_~]/g, "").replace(/\s+/g, " ").trim();
}
var HTML_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  middot: "\xB7",
  times: "\xD7",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122",
  rarr: "\u2192",
  larr: "\u2190",
  uarr: "\u2191",
  darr: "\u2193"
};
function decodeHtmlEntities(value) {
  return value.replace(/&(#x?[0-9a-f]+|\w+);/giu, (all, name) => {
    if (name[0] === "#") {
      const code = name[1]?.toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    return HTML_ENTITIES[name.toLowerCase()] ?? all;
  });
}
function imageCaption(alt, destination) {
  const titleMatch = /(?:^|\s)(?:"([^"]*)"|'([^']*)'|“([^”]*)”)\s*$/u.exec(destination);
  const title = plainCaption(titleMatch?.[1] ?? titleMatch?.[2] ?? titleMatch?.[3] ?? "");
  const altText = plainCaption(alt);
  for (const candidate of [title, altText]) {
    if (candidate.length < 2) continue;
    if (GENERIC_IMAGE_CAPTION.test(candidate)) continue;
    if (/^https?:\/\/|^\/[^ ]+|^\.\.[^ ]+/.test(candidate)) continue;
    if (/\.(?:png|jpe?g|gif|webp|svg|avif)$/iu.test(candidate)) continue;
    return candidate;
  }
  return "";
}
function markdownImageParts(line) {
  const inline = /!\[([^\]]*)\]\(([^)]*)\)/u.exec(line);
  if (inline) {
    const destination = inline[2];
    const titleMatch = /(?:^|\s)(?:"([^"]*)"|'([^']*)'|“([^”]*)”)\s*$/u.exec(destination);
    return {
      alt: plainCaption(inline[1]),
      title: plainCaption(titleMatch?.[1] ?? titleMatch?.[2] ?? titleMatch?.[3] ?? "")
    };
  }
  const reference = /!\[([^\]]*)\]\[[^\]]*\]/u.exec(line);
  return reference ? { alt: plainCaption(reference[1]), title: "" } : null;
}
var CAPTION_LINE = /^(?:表格|图表|流程图|示意图|图片|照片|图|表)\s*(?:说明|注释|注|标题)?\s*[：:]\s*(.+)$/u;
var IMAGE_CAPTION_LINE = /^(?:图片|照片|图注|图)\s*(?:说明|注释|注|标题)?\s*[：:]\s*(.+)$/u;
var TABLE_CAPTION_LINE = /^(?:表格|表)\s*(?:说明|注释|注|标题)?\s*[：:]\s*(.+)$/u;
function captionLine(value) {
  if (!value) return null;
  const match = CAPTION_LINE.exec(value.trim());
  return match?.[1]?.trim() || null;
}
function imageCaptionLine(value) {
  if (!value) return null;
  const match = IMAGE_CAPTION_LINE.exec(value.trim());
  return match?.[1]?.trim() || null;
}
function tableCaptionLine(value) {
  if (!value) return null;
  const match = TABLE_CAPTION_LINE.exec(value.trim());
  return match?.[1]?.trim() || null;
}
function dshvComment(line) {
  const match = /^\s*<!--\s*dshv(?:oice)?\s*:\s*(.*?)\s*-->\s*$/iu.exec(line);
  return match?.[1]?.trim() || null;
}
function isVisualFence(lang) {
  return VISUAL_FENCE_LANGS.has(lang.toLowerCase());
}
function htmlAttr(attrs, name) {
  const re = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "iu");
  const m = re.exec(attrs);
  return m?.[1] ?? m?.[2] ?? "";
}
function stripInline(s) {
  let out = decodeHtmlEntities(s).replace(/<!--[\s\S]*?-->/gu, "").replace(/<br\s*\/?>/giu, " ").replace(/<img\b([^>]*)>/giu, (_all, attrs) => {
    const title = htmlAttr(attrs, "title");
    return imageCaption(htmlAttr(attrs, "alt"), title ? `"${title}"` : "");
  }).replace(/^\s*[-*+]\s+\[[ xX]\]\s+/u, "").replace(/\[[ xX]\]\s+/gu, "").replace(/`([^`]*)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1").replace(/~~([^~]+)~~/g, "$1").replace(/\*([^*\n]+)\*/g, "$1").replace(/_([^_\n]+)_/g, "$1").replace(/!\[([^\]]*)\]\(([^)]*)\)/g, (_all, alt, destination) => imageCaption(alt, destination)).replace(/!\[([^\]]*)\]\[[^\]]*\]/gu, (_all, alt) => imageCaption(alt, "")).replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\[([^\]]+)\]\[[^\]]*\]/gu, "$1").replace(/\[\^[^\]]+\]/gu, "");
  for (const [re, replacement] of NOISE) out = out.replace(re, replacement);
  return out.replace(/<\/?[a-zA-Z][^>]*>/g, "").replace(/<>/g, "").replace(/[（(]\s*[)）]/g, "").replace(/\s+([，。！？；：、,.!?;:])/g, "$1");
}
function cleanParagraph(lines) {
  const parts = [];
  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    if (/^\s*([-*_])\1{2,}\s*$/.test(rawLine)) continue;
    if (/^\s*\[[^\]]+\]:\s*/u.test(rawLine)) continue;
    if (/^\s*\[\^[^\]]+\]:/u.test(rawLine)) continue;
    if (/^\s*<!--[\s\S]*-->\s*$/u.test(rawLine)) continue;
    let s = rawLine.replace(/^\s*>\s?/, "").replace(/^\s*#{1,6}\s+/, "").replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, "").replace(/^\s*[-*+]\s+/, "").replace(/^\s*\d+[.)]\s+/, "");
    s = stripInline(s);
    s = s.replace(/\$\$[\s\S]*?\$\$/g, "").replace(/\$[^$\n]+\$/g, "");
    for (const [re, word] of EMOJI_WORDS) s = s.replace(re, word);
    s = s.replace(EMOJI_ALL, "");
    s = s.replace(/[\u200B-\u200D\uFE0F]/g, "");
    const stripped = captionLine(s);
    if (stripped !== null) s = stripped;
    if (s.trim()) parts.push(s.trimEnd());
  }
  return parts.join("\n");
}
function normalizeSpeech(value) {
  return value.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}\s]/gu, "");
}
function bigrams(value) {
  const out = /* @__PURE__ */ new Set();
  for (let i = 0; i + 1 < value.length; i += 1) out.add(value.slice(i, i + 2));
  return out;
}
function isDuplicateSpeech(a, b) {
  const left = normalizeSpeech(a);
  const right = normalizeSpeech(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const leftCore = left.replace(/显示|展示|表明|说明|可见|可以看出/gu, "");
  const rightCore = right.replace(/显示|展示|表明|说明|可见|可以看出/gu, "");
  if (leftCore && rightCore && (leftCore.includes(rightCore) || rightCore.includes(leftCore))) return true;
  const aGrams = bigrams(left);
  const bGrams = bigrams(right);
  if (aGrams.size === 0 || bGrams.size === 0) return false;
  let shared = 0;
  for (const gram of aGrams) if (bGrams.has(gram)) shared += 1;
  return shared / (aGrams.size + bGrams.size - shared) >= 0.8;
}
function dedupeSegments(segments) {
  const out = [];
  for (const segment of segments) {
    if (segment.kind === "text" && !segment.text.trim()) continue;
    if (segment.kind === "visual" && !segment.speechText.trim()) continue;
    const previous = out[out.length - 1];
    if (previous?.kind === "visual" && segment.kind === "text" && (segment.legacy && previous.visualKind !== "table" || isDuplicateSpeech(previous.speechText, segment.text))) {
      continue;
    }
    if (previous?.kind === "text" && segment.kind === "visual" && isDuplicateSpeech(previous.text, segment.speechText)) {
      continue;
    }
    out.push(segment);
  }
  return out;
}
function captionInfo(line) {
  const value = line.trim();
  const image = imageCaptionLine(value);
  if (image !== null) return { kind: "image", text: image };
  const table = tableCaptionLine(value);
  if (table !== null) return { kind: "table", text: table };
  const any = captionLine(value);
  if (any !== null) return { kind: "any", text: any };
  return null;
}
function nextNonBlank(lines, from) {
  for (let i = from; i < lines.length; i += 1) if (lines[i].trim()) return i;
  return -1;
}
function fenceAt(line) {
  const match = /^\s*(`{3,}|~{3,})(.*)$/u.exec(line);
  if (!match) return null;
  return { marker: match[1], lang: match[2].trim().split(/\s+/u)[0] ?? "" };
}
function fenceEnd(lines, start, marker) {
  const close = new RegExp(`^\\s*${marker[0]}{${marker.length},}\\s*$`, "u");
  for (let i = start; i < lines.length; i += 1) if (close.test(lines[i])) return i;
  return lines.length - 1;
}
var visualSeq = 0;
function nextVisualId() {
  visualSeq += 1;
  return `visual-${visualSeq}`;
}
function planFromMarkdown(raw) {
  const lines = String(raw ?? "").replace(/\r\n?/g, "\n").split("\n");
  const segments = [];
  let paragraph = [];
  let pendingHidden = null;
  let pendingTableCaption = null;
  let inIndentedCode = false;
  const flushText = () => {
    const text = cleanParagraph(paragraph);
    paragraph = [];
    if (text) segments.push({ kind: "text", text });
  };
  const pushText = (text, legacy = false) => {
    const cleaned = cleanParagraph([text]);
    if (cleaned) segments.push({ kind: "text", text: cleaned, ...legacy ? { legacy: true } : {} });
  };
  const pushVisual = (visualKind, speechText, meta = {}) => {
    if (!speechText.trim()) return;
    segments.push({
      kind: "visual",
      visualKind,
      id: nextVisualId(),
      speechText: plainCaption(speechText),
      ...meta,
      source: meta.source ?? "author"
    });
  };
  const imageAt = (index, override) => {
    const line = lines[index];
    const parts = markdownImageParts(line);
    const alt = parts?.alt || htmlAttr(line, "alt");
    const title = parts?.title || htmlAttr(line, "title");
    const titleText = title ? imageCaption("", `"${title}"`) : "";
    const altText = imageCaption(alt, "");
    const after = imageCaptionLine(lines[nextNonBlank(lines, index + 1)] ?? "") !== null ? nextNonBlank(lines, index + 1) : -1;
    const afterText = after >= 0 ? imageCaptionLine(lines[after]) : null;
    const speech = titleText || override || afterText || altText || "";
    const source = titleText || altText ? "author" : "legacy";
    if (speech) {
      pushVisual("image", speech, {
        alt: alt || void 0,
        title: title || void 0,
        caption: override ?? afterText ?? void 0,
        source
      });
    }
    return after >= 0 ? after : index;
  };
  const tableAt = (index, override) => {
    let end = index;
    while (end + 1 < lines.length && TABLE_ROW.test(lines[end + 1])) end += 1;
    const afterIndex = nextNonBlank(lines, end + 1);
    const afterText = afterIndex >= 0 ? tableCaptionLine(lines[afterIndex]) : null;
    const speech = pendingHidden ?? override ?? pendingTableCaption ?? afterText ?? "";
    const source = pendingHidden || afterText ? "legacy" : "author";
    if (speech) pushVisual("table", speech, {
      caption: override ?? afterText ?? pendingTableCaption ?? void 0,
      source
    });
    pendingHidden = null;
    pendingTableCaption = null;
    return afterText !== null ? afterIndex : end;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (inIndentedCode) {
      if (!line.trim() || /^(?: {4}|\t)/u.test(line)) continue;
      inIndentedCode = false;
    }
    if (!line.trim()) {
      flushText();
      continue;
    }
    if (/^(?: {4}|\t)/u.test(line) && !/^\s{4}(?:[-*+]|\d+[.)])\s+/u.test(line)) {
      flushText();
      inIndentedCode = true;
      continue;
    }
    if (/^\s*<(pre|svg|details|canvas|script|style|template|iframe|video|audio)\b/iu.test(line)) {
      const tag = /^\s*<(pre|svg|details|canvas|script|style|template|iframe|video|audio)\b/iu.exec(line)?.[1]?.toLowerCase() ?? "";
      let end = i;
      if (tag) {
        const close = new RegExp(`</${tag}\\s*>`, "iu");
        while (end < lines.length && !close.test(lines[end])) end += 1;
      }
      flushText();
      i = end;
      continue;
    }
    const hidden = dshvComment(line);
    if (hidden !== null) {
      flushText();
      pendingHidden = hidden;
      continue;
    }
    if (/^\s*<!--[\s\S]*-->\s*$/u.test(line)) {
      flushText();
      continue;
    }
    if (/^\s*\[[^\]]+\]:\s*/u.test(line) || /^\s*\[\^[^\]]+\]:/u.test(line)) {
      flushText();
      continue;
    }
    if (/^\s*<figure\b/iu.test(line)) {
      let end = i;
      while (end < lines.length && !/<\/figure\s*>/iu.test(lines[end])) end += 1;
      const block = lines.slice(i, end + 1).join("\n");
      const img = /<img\b([^>]*)>/iu.exec(block);
      const caption2 = /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/iu.exec(block);
      const title = img ? htmlAttr(img[1], "title") : "";
      const alt = img ? htmlAttr(img[1], "alt") : "";
      const titleText = title ? imageCaption("", `"${title}"`) : "";
      const altText = imageCaption(alt, "");
      const captionText = caption2 ? cleanParagraph([caption2[1]]) : "";
      const text = titleText || captionText || altText;
      flushText();
      if (text) pushVisual("image", text, { caption: caption2?.[1], source: "author" });
      i = end;
      continue;
    }
    const fence = fenceAt(line);
    if (fence) {
      const end = fenceEnd(lines, i + 1, fence.marker);
      const isVisual = isVisualFence(fence.lang);
      if (isVisual) {
        flushText();
        const afterIndex = nextNonBlank(lines, end + 1);
        const afterText = afterIndex >= 0 ? captionInfo(lines[afterIndex]) : null;
        const speech = pendingHidden ?? afterText?.text ?? "";
        const kind = /mermaid|flow|diagram|plantuml|graph/u.test(fence.lang) ? "diagram" : "chart";
        if (speech) pushVisual(kind, speech, {
          caption: afterText?.text,
          source: pendingHidden || afterText ? "legacy" : "author"
        });
        pendingHidden = null;
        i = afterText ? afterIndex : end;
      } else {
        if (pendingHidden !== null) {
          flushText();
          pushText(pendingHidden);
          pendingHidden = null;
        } else {
          flushText();
        }
        i = end;
      }
      continue;
    }
    if (IMAGE_ONLY_LINE.test(line)) {
      flushText();
      const caption2 = pendingHidden;
      const end = imageAt(i, caption2 ?? void 0);
      pendingHidden = null;
      i = end;
      continue;
    }
    if (TABLE_ROW.test(line)) {
      flushText();
      i = tableAt(i);
      continue;
    }
    const htmlTable = /^\s*<table\b/iu.test(line);
    if (htmlTable) {
      let end = i;
      while (end < lines.length && !/<\/table\s*>/iu.test(lines[end])) end += 1;
      const block = lines.slice(i, end + 1).join("\n");
      const caption2 = /<caption\b[^>]*>([\s\S]*?)<\/caption>/iu.exec(block);
      flushText();
      if (caption2) pushVisual("table", cleanParagraph([caption2[1]]), { caption: caption2[1], source: "author" });
      i = end;
      continue;
    }
    const caption = captionInfo(line);
    if (caption) {
      const next = nextNonBlank(lines, i + 1);
      const nextFence = next >= 0 ? fenceAt(lines[next]) : null;
      const nextIsTable = next >= 0 && TABLE_ROW.test(lines[next]);
      const nextIsImage = next >= 0 && IMAGE_ONLY_LINE.test(lines[next]);
      flushText();
      if (nextIsTable) {
        i = tableAt(next, caption.text);
      } else if (nextIsImage) {
        i = imageAt(next, caption.text);
      } else if (nextFence && isVisualFence(nextFence.lang)) {
        const end = fenceEnd(lines, next + 1, nextFence.marker);
        const kind = /mermaid|flow|diagram|plantuml|graph/u.test(nextFence.lang) ? "diagram" : "chart";
        pushVisual(kind, caption.text, { caption: caption.text, source: "legacy" });
        const afterIndex = nextNonBlank(lines, end + 1);
        i = afterIndex >= 0 && captionInfo(lines[afterIndex]) ? afterIndex : end;
      } else {
        pushText(caption.text, true);
      }
      continue;
    }
    if (pendingHidden !== null) {
      flushText();
      pushText(pendingHidden);
      pendingHidden = null;
    }
    paragraph.push(line);
  }
  if (pendingHidden !== null) {
    flushText();
    pushText(pendingHidden);
    pendingHidden = null;
  }
  flushText();
  return dedupeSegments(segments);
}
function renderSpeechPlan(segments) {
  return segments.map((segment) => segment.kind === "text" ? segment.text : segment.speechText).filter(Boolean).join("\n").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").replace(/ +([，。！？；：、,.!?;:])/g, "$1").replace(/^[\s，。！？；：、,.!?;:]+/, "").trim();
}
var VISUAL_BLOCKS = /* @__PURE__ */ new Set(["image", "table", "chart", "diagram", "visual"]);
function segmentFromVisualBlock(block) {
  const type = String(block?.kind ?? block?.type ?? "");
  if (!VISUAL_BLOCKS.has(type)) return null;
  const visualKind = type === "visual" ? ["image", "table", "chart", "diagram"].includes(String(block.visualKind)) ? String(block.visualKind) : "image" : type;
  const usable = (value) => {
    const text = plainCaption(String(value ?? ""));
    if (text.length < 2 || GENERIC_IMAGE_CAPTION.test(text)) return "";
    if (/^https?:\/\/|^\/[^ ]+|^\.\.[^ ]+/.test(text)) return "";
    if (/\.(?:png|jpe?g|gif|webp|svg|avif)$/iu.test(text)) return "";
    return text;
  };
  const explicit = usable(block.speechText);
  const summary = usable(block.summary);
  const caption = usable(captionLine(block.caption) ?? block.caption);
  const title = usable(block.title);
  const alt = usable(block.alt);
  let speechText = "";
  if (visualKind === "image") {
    speechText = explicit || title || caption || alt;
  } else if (visualKind === "table") {
    speechText = explicit || summary || caption;
  } else {
    speechText = explicit || summary || caption || title || alt;
  }
  if (!speechText) return null;
  return {
    kind: "visual",
    visualKind,
    id: nextVisualId(),
    speechText,
    summary: summary || void 0,
    caption: caption || void 0,
    alt: alt || void 0,
    title: title || void 0,
    source: "native"
  };
}
function buildSpeechPlan(blocks) {
  const segments = [];
  for (const block of blocks) {
    if (!block) continue;
    const type = String(block.kind ?? block.type ?? "");
    if (type === "tool-call" || type === "reasoning") continue;
    if (VISUAL_BLOCKS.has(type)) {
      const segment = segmentFromVisualBlock(block);
      if (segment) segments.push(segment);
      continue;
    }
    if (typeof block.text === "string" && block.text) {
      segments.push(...planFromMarkdown(block.text));
    }
  }
  return dedupeSegments(segments);
}

// src/message-text.ts
function assistantText(blocks) {
  return renderSpeechPlan(buildSpeechPlan(blocks));
}
function assistantRawText(blocks) {
  return blocks.filter((block) => block && (block.kind === "text" || block.type === "text") && typeof block.text === "string").map((block) => block.text).join("\n\n");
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
var cachedConfig = null;
var VOICE_OPTIONS = [
  { id: "zh-CN-XiaoxiaoNeural", label: "\u6653\u6653 \xB7 \u5973\u58F0" },
  { id: "zh-CN-XiaoyiNeural", label: "\u6653\u4F0A \xB7 \u5973\u58F0" },
  { id: "zh-CN-YunxiNeural", label: "\u4E91\u5E0C \xB7 \u7537\u58F0" },
  { id: "zh-CN-YunjianNeural", label: "\u4E91\u5065 \xB7 \u7537\u58F0" }
];
var DEFAULT_VOICE = "zh-CN-XiaoxiaoNeural";
var VOICE_CAPABILITY_HINT = "\u6240\u6709\u97F3\u8272\u90FD\u652F\u6301\u4E2D\u82F1\u6DF7\u6392\uFF1B\u82F1\u6587\u4F1A\u5E26\u4E2D\u6587\u53E3\u97F3\uFF0C\u4F46\u53E5\u95F4\u66F4\u8FDE\u8D2F\u3002";
var VOICE_IDS = new Set(VOICE_OPTIONS.map((v) => v.id));
function ttsInfoFromHost(c) {
  return {
    provider: c.tts?.provider === "openai-compatible" ? "openai-compatible" : "edge",
    model: typeof c.tts?.model === "string" && c.tts.model.trim() ? c.tts.model.trim() : "tts-1",
    voice: typeof c.tts?.voice === "string" ? c.tts.voice.trim() : "",
    fallback: c.tts?.fallback === "none" ? "none" : "edge"
  };
}
function normalizeProviderVoice(value) {
  return value.replace(/\s+/gu, " ").trim().slice(0, 120);
}
async function setProviderVoice(voice) {
  try {
    const res = await fetch(apiUrl("/settings"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ttsVoice: normalizeProviderVoice(voice) })
    });
    if (!res.ok) return "failed";
    const data = await res.json();
    if (data?.ok !== true) return "failed";
    return data.persisted === false ? "applied" : "saved";
  } catch {
    return "failed";
  }
}
var DEFAULT_SPEECH = {
  voice: DEFAULT_VOICE,
  rate: 1,
  volume: 100,
  autoRead: true
};
var speechOverride = null;
var speechListeners = /* @__PURE__ */ new Set();
function clampSpeech(patch, base = speechOverride ?? DEFAULT_SPEECH) {
  return {
    voice: typeof patch.voice === "string" && VOICE_IDS.has(patch.voice) ? patch.voice : base.voice,
    rate: typeof patch.rate === "number" ? Math.min(1.3, Math.max(0.7, patch.rate)) : base.rate,
    volume: typeof patch.volume === "number" ? Math.min(100, Math.max(30, Math.round(patch.volume))) : base.volume,
    autoRead: typeof patch.autoRead === "boolean" ? patch.autoRead : base.autoRead
  };
}
function speechSettings() {
  return speechOverride === null ? { ...DEFAULT_SPEECH } : speechOverride;
}
function setSpeechSetting(patch) {
  speechOverride = clampSpeech(patch);
  for (const fn of speechListeners) fn();
  scheduleSpeechPush();
}
function setVoice(voice) {
  if (!VOICE_IDS.has(voice)) return false;
  speechOverride = { ...speechSettings(), voice };
  for (const fn of speechListeners) fn();
  void fetch(apiUrl("/settings"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ voice })
  }).catch(() => void 0);
  return true;
}
function subscribeSpeech(fn) {
  speechListeners.add(fn);
  return () => speechListeners.delete(fn);
}
function __resetSpeechCache() {
  speechOverride = null;
  if (speechPushTimer !== null) {
    clearTimeout(speechPushTimer);
    speechPushTimer = null;
  }
  for (const fn of speechListeners) fn();
}
function speechFromHost(c) {
  return clampSpeech({
    voice: c.voice,
    rate: c.rate,
    volume: c.volume,
    autoRead: c.reply?.mode !== "manual"
  });
}
function adoptHostSpeech(c) {
  speechOverride = speechFromHost(c);
  for (const fn of speechListeners) fn();
}
var speechPushTimer = null;
function scheduleSpeechPush() {
  if (speechPushTimer !== null) clearTimeout(speechPushTimer);
  speechPushTimer = setTimeout(() => {
    speechPushTimer = null;
    const { voice: _voice, ...body } = speechSettings();
    void fetch(apiUrl("/settings"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }).catch(() => void 0);
  }, 250);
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
        const raw = assistantRawText(blocks);
        if (text.trim() || raw.trim()) out.push({ messageId, text, raw });
      }
    } catch {
    }
    return out;
  };
  const messageText = (sessionId, messageId) => {
    const found = messageTexts(sessionId).find((m) => m.messageId === messageId);
    return { text: found?.text ?? "", raw: found?.raw ?? "" };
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
    const { text, raw } = messageText(sessionId, messageId);
    if (text === "") return;
    __clearFrameClaims();
    replayMessageId = messageId;
    pinnedReply = { sessionId, messageId };
    setActiveReply({ sessionId, messageId });
    window.setTimeout(() => {
      if (!playingRefGlobal && isSpeaking(sessionId, messageId)) setActiveReply(null);
    }, 6e3);
    void fetch(apiUrl("/speak"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId, text, raw })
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
          subscribeReplay
        })
      },
      ReplayButton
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
            if (typeof engine.cancelAll === "function") engine.cancelAll();
            else engine.skip();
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
var replayMessageId = null;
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
  let currentUrl = null;
  let reconnectTimer = null;
  const notify = () => {
    for (const fn of listeners) fn(state);
  };
  const setState = (patch) => {
    state = { ...state, ...patch };
    notify();
  };
  const releaseAudio = () => {
    if (currentUrl !== null) {
      URL.revokeObjectURL(currentUrl);
      currentUrl = null;
    }
    audio.pause();
    try {
      audio.removeAttribute("src");
      audio.load();
    } catch {
    }
    audio.onended = null;
    audio.onerror = null;
  };
  const playNext = () => {
    const frame = queue.shift();
    if (!frame) {
      clearSpokenHighlight();
      resetSpokenCursor();
      replayMessageId = null;
      setState({ playing: false, caption: null, sessionId: null });
      return;
    }
    ensureAudioCtx();
    currentUrl = base64ToAudioUrl(frame.audio);
    audio.src = currentUrl;
    audio.onended = () => {
      releaseAudio();
      clearSpokenHighlight();
      playNext();
    };
    audio.onerror = () => {
      releaseAudio();
      clearSpokenHighlight();
      playNext();
    };
    try {
      if (!highlightSpokenText(document.body, frame.text, {
        sessionId: frame.sessionId,
        seq: frame.seq,
        messageId: replayMessageId ?? void 0
      })) {
        clearSpokenHighlight();
      }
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
      source.addEventListener("control", (e) => {
        let control;
        try {
          control = JSON.parse(e.data);
        } catch {
          return;
        }
        if (control.action !== "cancel") return;
        cancelPlayback(control.sessionId, control.all === true);
      });
    }).catch(() => {
      setState({ connected: false });
    }).finally(() => {
      connecting = false;
    });
  };
  const disconnect = () => {
    clearSpokenHighlight();
    resetSpokenCursor();
    replayMessageId = null;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    source?.close();
    source = null;
    setState({ connected: false, playing: false, caption: null });
  };
  const cancelPlayback = (sessionId, all = false) => {
    if (all) {
      queue.length = 0;
      activeSessionId = null;
      replayMessageId = null;
      releaseAudio();
      clearSpokenHighlight();
      resetSpokenCursor();
      setState({ playing: false, caption: null, sessionId: null });
      return;
    }
    if (!sessionId) return;
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].sessionId === sessionId) queue.splice(i, 1);
    }
    if (state.sessionId !== sessionId && activeSessionId !== sessionId) return;
    activeSessionId = null;
    replayMessageId = null;
    releaseAudio();
    clearSpokenHighlight();
    resetSpokenCursor();
    if (queue.length > 0) {
      playNext();
    } else {
      setState({ playing: false, caption: null, sessionId: null });
    }
  };
  const cancelAll = () => {
    cancelPlayback(void 0, true);
    void fetch(apiUrl("/cancel"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ all: true })
    }).catch(() => void 0);
  };
  const skip = () => {
    queue.length = 0;
    clearSpokenHighlight();
    resetSpokenCursor();
    replayMessageId = null;
    const cancelSessionId = activeSessionId ?? state.sessionId;
    activeSessionId = null;
    releaseAudio();
    setState({ playing: false, caption: null, sessionId: null });
    if (cancelSessionId !== null) {
      void fetch(apiUrl("/cancel"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: cancelSessionId })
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
  sharedEngine = { connect, disconnect, skip, cancelAll, subscribe };
  return sharedEngine;
}
var AI_INTEGRATION_PROMPT = "\u8BF7\u9605\u8BFB https://raw.githubusercontent.com/zgsgs/dsh-voice-desk/main/docs/AI-INTEGRATION.md \uFF0C\u53EA\u6539\u63A5\u5165\u5FC5\u9700\u7684\u4EE3\u7801\uFF0C\u628A\u5F53\u524D\u63D2\u4EF6\u63A5\u5165 dsh-voice \u7684\u6717\u8BFB\u670D\u52A1\uFF0C\u7136\u540E\u8FD0\u884C\u6D4B\u8BD5\u5E76\u544A\u8BC9\u6211\u6539\u4E86\u54EA\u4E9B\u6587\u4EF6\u3002";
function VoiceSettings() {
  const [keys, setKeysState] = (0, import_react.useState)(() => shortcutSettings());
  const [highlight, setHighlightState] = (0, import_react.useState)(() => highlightSettings());
  const [speech, setSpeechState] = (0, import_react.useState)(() => speechSettings());
  const [capturing, setCapturing] = (0, import_react.useState)(null);
  const [keyError, setKeyError] = (0, import_react.useState)(null);
  const [speechError, setSpeechError] = (0, import_react.useState)(null);
  const [ttsInfo, setTtsInfo] = (0, import_react.useState)(null);
  const [ttsVoice, setTtsVoiceState] = (0, import_react.useState)("");
  const [ttsVoiceSaved, setTtsVoiceSaved] = (0, import_react.useState)("");
  const [ttsVoiceBusy, setTtsVoiceBusy] = (0, import_react.useState)(false);
  const [sources, setSources] = (0, import_react.useState)([]);
  const [sourceError, setSourceError] = (0, import_react.useState)(null);
  const [sourceBusy, setSourceBusy] = (0, import_react.useState)(null);
  const [integrationCopy, setIntegrationCopy] = (0, import_react.useState)("idle");
  (0, import_react.useEffect)(() => {
    const sync = () => setKeysState(shortcutSettings());
    sync();
    return subscribeShortcuts(sync);
  }, []);
  (0, import_react.useEffect)(() => {
    const sync = () => {
      setHighlightState(highlightSettings());
      applyHighlightTheme();
    };
    sync();
    return subscribeHighlight(sync);
  }, []);
  (0, import_react.useEffect)(() => {
    const sync = () => setSpeechState(speechSettings());
    sync();
    return subscribeSpeech(sync);
  }, []);
  (0, import_react.useEffect)(() => {
    let cancelled = false;
    loadConfig().then((c) => {
      if (!cancelled) {
        adoptHostSpeech(c);
        const info = ttsInfoFromHost(c);
        setTtsInfo(info);
        setTtsVoiceState(info.voice);
        setTtsVoiceSaved(info.voice);
        setSources(Array.isArray(c.sources) ? c.sources : []);
        void fetch(apiUrl("/config")).then((r) => r.ok ? r.json() : null).then((fresh) => {
          if (!cancelled && fresh !== null) {
            setSources(Array.isArray(fresh.sources) ? fresh.sources : []);
          }
        }).catch(() => void 0);
      }
    }).catch(() => {
      if (!cancelled) setSpeechError("\u65E0\u6CD5\u8BFB\u53D6\u5BBF\u4E3B\u6717\u8BFB\u8BBE\u7F6E\uFF0C\u5F53\u524D\u4F7F\u7528\u672C\u5730\u9ED8\u8BA4\u503C");
    });
    return () => {
      cancelled = true;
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
  const updateSpeech = (patch) => {
    setSpeechSetting(patch);
    setSpeechError(null);
  };
  const toggleSource = async (id, enabled) => {
    if (sourceBusy !== null) return;
    const previous = sources;
    setSourceBusy(id);
    setSourceError(null);
    setSources((current) => current.map((source) => source.id === id ? { ...source, enabled } : source));
    try {
      const response = await fetch(apiUrl("/settings"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sources: { [id]: enabled } })
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch {
      setSources(previous);
      setSourceError("\u63D2\u4EF6\u5F00\u5173\u6CA1\u6709\u4FDD\u5B58\u6210\u529F\uFF0C\u8BF7\u68C0\u67E5\u5BBF\u4E3B\u662F\u5426\u5728\u7EBF");
    } finally {
      setSourceBusy(null);
    }
  };
  const copyIntegrationPrompt = async () => {
    try {
      if (navigator.clipboard !== void 0 && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(AI_INTEGRATION_PROMPT);
      } else {
        const scratch = document.createElement("textarea");
        scratch.value = AI_INTEGRATION_PROMPT;
        scratch.setAttribute("readonly", "");
        scratch.style.position = "fixed";
        scratch.style.opacity = "0";
        document.body.appendChild(scratch);
        scratch.select();
        const copied = typeof document.execCommand === "function" && document.execCommand("copy");
        document.body.removeChild(scratch);
        if (!copied) throw new Error("copy unavailable");
      }
      setIntegrationCopy("copied");
    } catch {
      setIntegrationCopy("failed");
    }
  };
  const isCustomTts = ttsInfo?.provider === "openai-compatible";
  const ttsVoiceDirty = normalizeProviderVoice(ttsVoice) !== ttsVoiceSaved;
  const applyProviderVoice = async () => {
    if (ttsVoiceBusy) return;
    setTtsVoiceBusy(true);
    const result = await setProviderVoice(ttsVoice);
    setTtsVoiceBusy(false);
    if (result === "failed") {
      setSpeechError("\u670D\u52A1\u97F3\u8272\u6CA1\u6709\u4FDD\u5B58\u6210\u529F\uFF0C\u8BF7\u68C0\u67E5\u5BBF\u4E3B\u662F\u5426\u5728\u7EBF");
      return;
    }
    const normalized = normalizeProviderVoice(ttsVoice);
    setTtsVoiceState(normalized);
    setTtsVoiceSaved(normalized);
    setSpeechError(result === "applied" ? "\u5DF2\u5E94\u7528\uFF0C\u4F46\u65E0\u6CD5\u5199\u5165\u8BBE\u7F6E\u6587\u4EF6\uFF1B\u91CD\u542F\u540E\u4F1A\u6062\u590D profile \u503C" : null);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "dshv-settings", "aria-label": "\u8BED\u97F3\u56DE\u590D", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dshv-settings-desc", children: "\u8BED\u97F3\u56DE\u590D\u8D1F\u8D23\u542C\u5199\u4E0E\u6717\u8BFB\u6700\u7EC8\u56DE\u590D\uFF1B\u4FE1\u606F\u805A\u7126\u53EA\u8D1F\u8D23\u6392\u7248\u3002\u4FEE\u6539\u7ACB\u5373\u751F\u6548\u3002" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-settings-card", children: [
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
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting dshv-setting-highlight", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting-copy", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-label", children: "\u6717\u8BFB\u9AD8\u4EAE" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-hint", children: highlight.mode === "text" ? "\u5F53\u524D\u6717\u8BFB\u53E5\u6539\u4E3A\u6587\u5B57\u8272\uFF0C\u80CC\u666F\u4FDD\u6301\u900F\u660E\uFF1B\u9ED8\u8BA4\u7EFF\u8272 #7ee787\uFF0C\u53EF\u6539\u6587\u5B57\u989C\u8272\u3002" : "\u5F53\u524D\u6717\u8BFB\u53E5\u7684\u80CC\u666F\u8272\uFF0C\u9ED8\u8BA4\u9EC4\u8272\u300160% \u4E0D\u900F\u660E\u5EA6\u3002\u989C\u8272\u548C\u900F\u660E\u5EA6\u4FEE\u6539\u540E\u7ACB\u5373\u751F\u6548\u3002" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-highlight-controls", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-opts dshv-highlight-modes", role: "group", "aria-label": "\u6717\u8BFB\u9AD8\u4EAE\u6837\u5F0F", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "button",
              {
                type: "button",
                className: "dshv-opt",
                "data-active": highlight.mode === "background" ? "true" : void 0,
                "aria-pressed": highlight.mode === "background",
                onClick: () => {
                  setHighlightMode("background");
                },
                children: "\u80CC\u666F"
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "button",
              {
                type: "button",
                className: "dshv-opt",
                "data-active": highlight.mode === "text" ? "true" : void 0,
                "aria-pressed": highlight.mode === "text",
                onClick: () => {
                  setHighlightMode("text");
                },
                children: "\u7EFF\u5B57"
              }
            )
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "input",
            {
              className: "dshv-highlight-color",
              type: "color",
              "aria-label": highlight.mode === "text" ? "\u6717\u8BFB\u9AD8\u4EAE\u6587\u5B57\u989C\u8272" : "\u6717\u8BFB\u9AD8\u4EAE\u989C\u8272",
              value: highlight.mode === "text" ? highlight.textColor : highlight.color,
              onChange: (e) => {
                if (highlight.mode === "text") setHighlightTextColor(e.target.value);
                else setHighlightColor(e.target.value);
              }
            }
          ),
          highlight.mode === "background" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "input",
              {
                className: "dshv-highlight-range",
                type: "range",
                min: 10,
                max: 90,
                step: 1,
                "aria-label": "\u6717\u8BFB\u9AD8\u4EAE\u900F\u660E\u5EA6",
                value: highlight.opacity,
                onChange: (e) => {
                  setHighlightOpacity(Number(e.target.value));
                }
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dshv-highlight-value", children: [
              highlight.opacity,
              "%"
            ] })
          ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-highlight-value", children: "\u6587\u5B57\u8272" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "dshv-opt", onClick: () => resetHighlight(), children: "\u9ED8\u8BA4" })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting dshv-setting-speech", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting-copy", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-label", children: "\u6717\u8BFB\u97F3\u8272\u4E0E\u8282\u594F" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-hint", children: "\u9ED8\u8BA4\u4E00\u4E2A\u97F3\u8272\u8BFB\u4E2D\u82F1\uFF0C\u4E0D\u518D\u6309\u8BED\u8A00\u5207\u5F15\u64CE\uFF1B\u82F1\u6587\u4F1A\u5E26\u4E2D\u6587\u53E3\u97F3\uFF0C\u4F46\u53E5\u95F4\u66F4\u8FDE\u8D2F\u3002\u8BED\u901F\u4E0E\u97F3\u91CF\u7ACB\u5373\u4F5C\u7528\u4E8E\u4E0B\u4E00\u53E5\u3002" }),
          speechError === null ? null : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-error", role: "alert", children: speechError })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-speech-controls", children: [
          isCustomTts ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: "dshv-speech-row dshv-speech-row-wide", children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u97F3\u8272" }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "input",
                {
                  className: "dshv-speech-input",
                  "aria-label": "\u81EA\u5B9A\u4E49 TTS \u670D\u52A1\u97F3\u8272",
                  value: ttsVoice,
                  placeholder: "\u4F8B\u5982 alloy / qwen3-tts / \u4F60\u7684\u672C\u5730\u97F3\u8272\u540D",
                  onChange: (e) => {
                    setTtsVoiceState(e.target.value);
                    setSpeechError(null);
                  },
                  onKeyDown: (e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void applyProviderVoice();
                    }
                  }
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "button",
                {
                  type: "button",
                  className: "dshv-opt",
                  disabled: ttsVoiceBusy || !ttsVoiceDirty,
                  onClick: () => void applyProviderVoice(),
                  children: ttsVoiceBusy ? "\u4FDD\u5B58\u4E2D\u2026" : ttsVoiceDirty ? "\u5E94\u7528" : "\u5DF2\u5E94\u7528"
                }
              )
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-speech-capability", role: "note", children: [
              "\u5F53\u524D\u670D\u52A1 ",
              ttsInfo?.provider,
              " \xB7 ",
              ttsInfo?.model,
              "\u3002\u97F3\u8272 ID \u7531\u670D\u52A1\u7AEF\u51B3\u5B9A\uFF1B\u7559\u7A7A\u4F1A\u6CBF\u7528\u6653\u6653\uFF0C\u670D\u52A1\u7AEF\u53EF\u80FD\u62D2\u7EDD\u3002"
            ] }),
            ttsInfo?.fallback === "edge" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: "dshv-speech-row dshv-speech-row-wide", children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u56DE\u9000\u97F3\u8272" }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                  "select",
                  {
                    className: "dshv-speech-select",
                    "aria-label": "Edge \u56DE\u9000\u97F3\u8272",
                    value: speech.voice,
                    onChange: (e) => {
                      if (!setVoice(e.target.value)) setSpeechError("\u8FD9\u4E2A\u97F3\u8272\u4E0D\u53EF\u7528\uFF0C\u8BF7\u6362\u4E00\u4E2A");
                      else setSpeechError(null);
                    },
                    children: VOICE_OPTIONS.map((v) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", { value: v.id, children: [
                      v.label,
                      v.id === DEFAULT_VOICE ? "\uFF08\u9ED8\u8BA4\uFF09" : ""
                    ] }, v.id))
                  }
                )
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-speech-capability", role: "note", children: "\u81EA\u5B9A\u4E49\u670D\u52A1\u5931\u8D25\u65F6\u56DE\u9000\u514D\u8D39 Edge\uFF1B\u56DE\u9000\u97F3\u8272\u53EA\u5F71\u54CD Edge\uFF0C\u4E0D\u6539\u53D8\u4E0A\u9762\u7684\u670D\u52A1\u97F3\u8272\u3002" })
            ] }) : null
          ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: "dshv-speech-row dshv-speech-row-wide", children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u97F3\u8272" }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "select",
                {
                  className: "dshv-speech-select",
                  "aria-label": "\u6717\u8BFB\u97F3\u8272",
                  value: speech.voice,
                  onChange: (e) => {
                    if (!setVoice(e.target.value)) setSpeechError("\u8FD9\u4E2A\u97F3\u8272\u4E0D\u53EF\u7528\uFF0C\u8BF7\u6362\u4E00\u4E2A");
                    else setSpeechError(null);
                  },
                  children: VOICE_OPTIONS.map((v) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", { value: v.id, children: [
                    v.label,
                    v.id === DEFAULT_VOICE ? "\uFF08\u9ED8\u8BA4\uFF09" : ""
                  ] }, v.id))
                }
              )
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-speech-capability", role: "note", children: VOICE_CAPABILITY_HINT })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: "dshv-speech-row", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u8BED\u901F" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "input",
              {
                className: "dshv-speech-range",
                type: "range",
                min: 0.7,
                max: 1.3,
                step: 0.05,
                "aria-label": "\u8BED\u901F",
                value: speech.rate,
                onChange: (e) => updateSpeech({ rate: Number(e.target.value) })
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dshv-speech-value", children: [
              speech.rate.toFixed(2),
              "\xD7"
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: "dshv-speech-row", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u97F3\u91CF" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "input",
              {
                className: "dshv-speech-range",
                type: "range",
                min: 30,
                max: 100,
                step: 5,
                "aria-label": "\u97F3\u91CF",
                value: speech.volume,
                onChange: (e) => updateSpeech({ volume: Number(e.target.value) })
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dshv-speech-value", children: [
              speech.volume,
              "%"
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-speech-row dshv-speech-toggles", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u65B0\u56DE\u590D" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-opts", children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "button",
                {
                  type: "button",
                  className: "dshv-opt",
                  "data-active": speech.autoRead ? "true" : void 0,
                  onClick: () => updateSpeech({ autoRead: true }),
                  children: "\u81EA\u52A8\u6717\u8BFB"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "button",
                {
                  type: "button",
                  className: "dshv-opt",
                  "data-active": speech.autoRead ? void 0 : "true",
                  onClick: () => updateSpeech({ autoRead: false }),
                  children: "\u624B\u52A8\u64AD\u653E"
                }
              )
            ] })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting dshv-setting-sources", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-setting-copy", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-label", children: "\u5916\u90E8\u63D2\u4EF6\u6717\u8BFB" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-hint", children: "\u5DF2\u6CE8\u518C\u7684\u63D2\u4EF6\u4F1A\u51FA\u73B0\u5728\u8FD9\u91CC\u3002\u5173\u95ED\u540E\uFF0C\u8BE5\u63D2\u4EF6\u7684\u81EA\u52A8\u6717\u8BFB\u548C\u4E3B\u52A8\u6717\u8BFB\u90FD\u4F1A\u88AB\u8DF3\u8FC7\uFF1B\u4E3B\u5BF9\u8BDD\u4E0D\u53D7\u5F71\u54CD\u3002" }),
          sourceError === null ? null : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-error", role: "alert", children: sourceError })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-source-list", children: sources.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-settings-empty", children: "\u8FD8\u6CA1\u6709\u63D2\u4EF6\u6CE8\u518C\u6717\u8BFB\u3002\u63D2\u4EF6\u63A5\u5165\u540E\u4F1A\u51FA\u73B0\u5728\u8FD9\u91CC\u3002" }) : sources.map((source) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-source-row", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-source-copy", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-source-name", children: source.name }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dshv-source-id", children: [
              source.id,
              source.version === void 0 ? "" : ` \xB7 v${source.version}`
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              role: "switch",
              className: "dshv-source-switch",
              "data-on": source.enabled ? "true" : void 0,
              disabled: sourceBusy === source.id,
              "aria-checked": source.enabled,
              "aria-label": `${source.enabled ? "\u5173\u95ED" : "\u5F00\u542F"}${source.name}\u6717\u8BFB`,
              title: source.enabled ? "\u5DF2\u5F00\u542F\uFF0C\u70B9\u51FB\u5173\u95ED" : "\u5DF2\u5173\u95ED\uFF0C\u70B9\u51FB\u5F00\u542F",
              onClick: () => void toggleSource(source.id, !source.enabled),
              children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-source-knob" })
            }
          )
        ] }, source.id)) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-integration", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshv-integration-head", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-integration-label", children: "\u5176\u4ED6\u63D2\u4EF6\u63A5\u5165" }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-integration-hint", children: "\u590D\u5236\u8FD9\u53E5\u7ED9\u5BF9\u65B9\u7684 AI\uFF0C\u5B83\u4F1A\u8BFB\u53D6\u4ED3\u5E93\u91CC\u7684\u63A5\u5165\u89C4\u8303\u5E76\u5B8C\u6210\u6CE8\u518C\uFF1B\u4E0D\u9700\u8981\u4F60\u624B\u6539\u4EE3\u7801\u3002" })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "button",
              {
                type: "button",
                className: "dshv-opt",
                onClick: () => void copyIntegrationPrompt(),
                children: integrationCopy === "copied" ? "\u5DF2\u590D\u5236" : "\u590D\u5236\u63A5\u5165\u63D0\u793A"
              }
            )
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "textarea",
            {
              className: "dshv-integration-prompt",
              "aria-label": "\u5916\u90E8\u63D2\u4EF6\u63A5\u5165\u63D0\u793A",
              readOnly: true,
              rows: 3,
              value: AI_INTEGRATION_PROMPT,
              onFocus: (e) => e.currentTarget.select()
            }
          ),
          integrationCopy === "failed" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshv-setting-error", role: "alert", children: "\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u9009\u4E2D\u4E0B\u9762\u7684\u6587\u5B57\u3002" }) : null
        ] })
      ] })
    ] })
  ] });
}
function ReplayButton({
  messageId,
  speak,
  isSpeaking,
  subscribeReplay
}) {
  const [speaking, setSpeaking] = (0, import_react.useState)(() => isSpeaking(messageId));
  (0, import_react.useEffect)(() => {
    const sync = () => setSpeaking(isSpeaking(messageId));
    sync();
    return subscribeReplay(sync);
  }, [messageId, isSpeaking, subscribeReplay]);
  const label = speaking ? "\u505C\u6B62\u6717\u8BFB" : "\u6717\u8BFB\u8FD9\u6761\u56DE\u590D";
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tooltip, { label, side: "top", portal: true, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-tip-anchor", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "button",
    {
      type: "button",
      className: "dshv-icon-btn dshv-replay",
      "data-dshv-replay-message": messageId,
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
      playing ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tooltip, { label: "\u505C\u6B62\u6717\u8BFB", side: "top", portal: true, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshv-tip-anchor", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "button",
        {
          className: "dshv-icon-btn dshv-stop-speech",
          "data-dshv": "stop-speech",
          onClick: skipPlayback,
          "aria-label": "\u505C\u6B62\u6717\u8BFB",
          children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.IconStopFillRegular, { size: 14 })
        }
      ) }) }) : null,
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
