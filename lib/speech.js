const DEFAULTS = {
  english: "read"
};
const EMOJI_WORDS = [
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
const EMOJI_ALL = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_SEP_CELL = /^:?-{2,}:?$/;
const VISUAL_FENCE_LANGS = /* @__PURE__ */ new Set([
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
const IMAGE_ONLY_LINE = /^\s*(?:!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>)\s*$/iu;
const NOISE = [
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
const GENERIC_IMAGE_CAPTION = /^(?:image|img|photo|picture|chart|graph|diagram|screenshot|图片|图像|照片|图表|表格|示意图|流程图|截图|图\s*\d+|表\s*\d+)$/iu;
function plainCaption(value) {
  return value.replace(/[`*_~]/g, "").replace(/\s+/g, " ").trim();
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
const CAPTION_LINE = /^(?:表格|图表|流程图|示意图|图片|照片|图|表)\s*(?:说明|注释|注|标题)?\s*[：:]\s*(.+)$/u;
const IMAGE_CAPTION_LINE = /^(?:图片|照片|图注|图)\s*(?:说明|注释|注|标题)?\s*[：:]\s*(.+)$/u;
const TABLE_CAPTION_LINE = /^(?:表格|表)\s*(?:说明|注释|注|标题)?\s*[：:]\s*(.+)$/u;
const CAPTION_LABEL_ONLY = /^(?:图片|照片|图注|图表|流程图|示意图|表格|表|图)\s*(?:说明|注释|注|标题)?\s*[：:]?\s*$/u;
const CAPTION_PREFIX_START = /^(?:图片|照片|图注|图表|流程图|流程|流|示意图|示意|示|表格|表|图)/u;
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
function captionOnlyText(value) {
  const text = String(value ?? "").trim();
  if (!text || text.includes("\n")) return null;
  return captionLine(text);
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
  let out = s.replace(/<img\b([^>]*)>/giu, (_all, attrs) => {
    const title = htmlAttr(attrs, "title");
    return imageCaption(htmlAttr(attrs, "alt"), title ? `"${title}"` : "");
  }).replace(/`([^`]*)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1").replace(/~~([^~]+)~~/g, "$1").replace(/\*([^*\n]+)\*/g, "$1").replace(/_([^_\n]+)_/g, "$1").replace(/!\[([^\]]*)\]\(([^)]*)\)/g, (_all, alt, destination) => imageCaption(alt, destination)).replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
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
function cleanParagraph(lines) {
  const parts = [];
  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    if (/^\s*([-*_])\1{2,}\s*$/.test(rawLine)) continue;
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
let visualSeq = 0;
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
    const own = stripInline(line).trim();
    const after = imageCaptionLine(lines[nextNonBlank(lines, index + 1)] ?? "") !== null ? nextNonBlank(lines, index + 1) : -1;
    const afterText = after >= 0 ? imageCaptionLine(lines[after]) : null;
    const speech = own || override || afterText || "";
    const source = own || override ? "author" : "legacy";
    if (speech) {
      pushVisual("image", speech, {
        alt: htmlAttr(line, "alt") || void 0,
        title: htmlAttr(line, "title") || void 0,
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
    if (!line.trim()) {
      flushText();
      continue;
    }
    if (/^\s*<figure\b/iu.test(line)) {
      let end = i;
      while (end < lines.length && !/<\/figure\s*>/iu.test(lines[end])) end += 1;
      const block = lines.slice(i, end + 1).join("\n");
      const img = /<img\b([^>]*)>/iu.exec(block);
      const caption2 = /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/iu.exec(block);
      const own = img ? imageCaption(htmlAttr(img[1], "alt"), htmlAttr(img[1], "title") ? `"${htmlAttr(img[1], "title")}"` : "") : "";
      const text = own || (caption2 ? cleanParagraph([caption2[1]]) : "");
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
const VISUAL_BLOCKS = /* @__PURE__ */ new Set(["image", "table", "chart", "diagram", "visual"]);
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
    speechText = explicit || title || alt || caption;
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
function visualCaption(block) {
  return segmentFromVisualBlock(block)?.speechText ?? "";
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
function cleanForSpeech(raw) {
  return renderSpeechPlan(planFromMarkdown(raw));
}
class SpeechStreamShaper {
  buffer = "";
  inTable = false;
  inFence = false;
  afterTable = false;
  captionBeforeTable = false;
  lastLineWasImageCaption = false;
  lastLineWasTableCaption = false;
  skipNextCaption = false;
  expectImageCaption = false;
  /**
   * A visual block already spoke its own caption. The next text block may be
   * a human-written “图片说明：…” duplicate; drop that one caption line.
   */
  suppressNextCaption(kind = "any") {
    this.skipNextCaption = kind;
  }
  feed(chunk) {
    this.buffer += chunk;
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() ?? "";
    let out = "";
    for (const line of lines) out += `${this.shape(line)}
`;
    if (this.buffer && (this.expectImageCaption || this.afterTable || this.skipNextCaption)) {
      return out;
    }
    if (this.buffer && !this.hold(this.buffer)) {
      out += this.shape(this.buffer);
      this.buffer = "";
    }
    return out;
  }
  /** Is this partial line inside an unfinished image/table/comment? */
  hold(line) {
    if (this.inTable) return true;
    if (this.inFence) return true;
    if (/^\s*(?:`{1,3}|~{1,3})\s*$/u.test(line)) return true;
    if (/^\s*(?:`{3,}|~{3,})/u.test(line)) return true;
    if (/^\s*\|/u.test(line)) return true;
    if (/^\s*!$/u.test(line)) return true;
    if (/^\s*<$/u.test(line)) return true;
    if (/^\s*<(?:f|fi|fig|figu|figur|figure)/iu.test(line)) return true;
    const image = line.lastIndexOf("![");
    if (image >= 0 && !/^!\[[^\]]*\]\([^)]*\)/u.test(line.slice(image))) return true;
    if (/<img\b[^>]*$/iu.test(line)) return true;
    const comment = line.lastIndexOf("<!--");
    if (comment >= 0 && line.indexOf("-->", comment) < 0) return true;
    const open = line.lastIndexOf("[");
    if (open >= 0) {
      const close = line.indexOf("]", open);
      if (close < 0) return true;
      const after = line.slice(close + 1);
      if (!after) return true;
      if (after.startsWith("(") && after.indexOf(")") < 0) return true;
    }
    const trimmed = line.trim();
    if (!trimmed) return false;
    if (CAPTION_PREFIX_START.test(trimmed) && trimmed.length <= 8 && !/[：:]\s*\S/u.test(trimmed)) {
      return true;
    }
    return false;
  }
  flush() {
    if (!this.buffer) return "";
    const line = this.buffer;
    this.buffer = "";
    return this.shape(line);
  }
  shape(line) {
    if (this.inFence) {
      if (/^\s*(?:`{3,}|~{3,})\s*$/u.test(line)) this.inFence = false;
      return "";
    }
    if (/^\s*(?:`{3,}|~{3,})/u.test(line)) {
      this.inFence = true;
      return "";
    }
    if (CAPTION_LABEL_ONLY.test(line.trim())) return "";
    if (this.skipNextCaption && (this.skipNextCaption === "any" ? captionLine(line) !== null : imageCaptionLine(line) !== null)) {
      this.skipNextCaption = false;
      this.expectImageCaption = false;
      return "";
    }
    if (line.trim() !== "") {
      this.skipNextCaption = false;
    }
    if (this.expectImageCaption) {
      if (!line.trim()) return line;
      this.expectImageCaption = false;
      const imageCaption3 = imageCaptionLine(line);
      if (imageCaption3 !== null) {
        this.lastLineWasImageCaption = true;
        this.lastLineWasTableCaption = false;
        return imageCaption3;
      }
    }
    if (IMAGE_ONLY_LINE.test(line)) {
      const inline = stripInline(line).trim();
      this.skipNextCaption = inline !== "" || this.lastLineWasImageCaption ? "image" : false;
      this.expectImageCaption = inline === "" && !this.lastLineWasImageCaption;
      this.lastLineWasImageCaption = inline !== "";
      this.lastLineWasTableCaption = false;
      return inline;
    }
    if (TABLE_ROW.test(line)) {
      if (!this.inTable) {
        this.inTable = true;
        this.captionBeforeTable = this.lastLineWasTableCaption;
      }
      this.lastLineWasImageCaption = false;
      this.lastLineWasTableCaption = false;
      return "";
    }
    if (this.inTable) {
      this.inTable = false;
      this.afterTable = true;
    }
    if (this.afterTable) {
      if (!line.trim()) return line;
      this.afterTable = false;
      const tableCaption2 = tableCaptionLine(line);
      if (tableCaption2 !== null) {
        const skip = this.captionBeforeTable;
        this.captionBeforeTable = false;
        this.lastLineWasImageCaption = false;
        this.lastLineWasTableCaption = true;
        return skip ? "" : tableCaption2;
      }
      this.captionBeforeTable = false;
    }
    const hidden = dshvComment(line);
    if (hidden !== null) {
      this.lastLineWasImageCaption = true;
      this.lastLineWasTableCaption = true;
      return hidden;
    }
    const imageCaption2 = imageCaptionLine(line);
    const tableCaption = tableCaptionLine(line);
    const genericCaption = captionLine(line);
    if (line.trim() !== "") {
      this.lastLineWasImageCaption = imageCaption2 !== null;
      this.lastLineWasTableCaption = tableCaption !== null;
    }
    if (imageCaption2 !== null) return imageCaption2;
    if (tableCaption !== null) return tableCaption;
    if (genericCaption !== null) return genericCaption;
    const links = line.replace(/\[([^\]]*)\]\([^)]*\)/gu, "$1").replace(/https?:\/\/[^\s<>"']+/gu, "");
    return stripInline(links);
  }
}
const CJK_RE = /[\u4e00-\u9fff]/gu;
function isEnglishSentence(sentence) {
  const letters = (sentence.match(/[A-Za-z]/g) ?? []).length;
  const cjk = (sentence.match(CJK_RE) ?? []).length;
  return letters >= 4 && cjk === 0;
}
function dropEnglishSentences(text) {
  return text.split("\n").map((line) => {
    const parts = line.match(/[^。！？!?.]+[。！？!?.]?/g) ?? [];
    return parts.filter((p) => p.trim() && !isEnglishSentence(p.trim())).join("").trim();
  }).filter(Boolean).join("\n");
}
function speechForReply(raw, options = {}) {
  const clean = options.clean ?? true;
  let cleaned = clean ? cleanForSpeech(raw) : String(raw ?? "").trim();
  if (!cleaned) return "";
  if (clean && (options.english ?? DEFAULTS.english) === "skip") {
    cleaned = dropEnglishSentences(cleaned);
  }
  return cleaned;
}
export {
  SpeechStreamShaper,
  buildSpeechPlan,
  captionOnlyText,
  cleanForSpeech,
  dropEnglishSentences,
  imageCaption,
  planFromMarkdown,
  renderSpeechPlan,
  speechForReply,
  tableToSpeech,
  visualCaption
};
