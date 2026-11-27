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
function cleanForSpeech(raw) {
  const text = String(raw ?? "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const out = [];
  let pendingCaption = null;
  const flushCaption = () => {
    if (pendingCaption === null) return;
    out.push(pendingCaption);
    pendingCaption = null;
  };
  const nextCaption = (from, kind = "any") => {
    for (let i = from; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const found = kind === "image" ? imageCaptionLine(lines[i]) : kind === "table" ? tableCaptionLine(lines[i]) : captionLine(lines[i]);
      return found === null ? null : { text: found, index: i };
    }
    return null;
  };
  const existingCaption = () => {
    const last = out[out.length - 1];
    return last !== void 0 && captionLine(last) !== null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*(`{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      const marker = fence[1];
      const lang = fence[2].trim().split(/\s+/u)[0] ?? "";
      let j = i + 1;
      while (j < lines.length) {
        const close = new RegExp(`^\\s*${marker[0]}{${marker.length},}\\s*$`, "u");
        if (close.test(lines[j])) break;
        j++;
      }
      if (isVisualFence(lang)) {
        const after = nextCaption(j + 1);
        if (pendingCaption !== null) {
          flushCaption();
          if (after) j = after.index;
        } else if (!existingCaption()) {
          if (after) {
            out.push(after.text);
            j = after.index;
          }
        } else if (after) {
          j = after.index;
        }
      }
      pendingCaption = null;
      i = j;
      continue;
    }
    const hidden = dshvComment(line);
    if (hidden !== null) {
      pendingCaption = hidden;
      continue;
    }
    if (IMAGE_ONLY_LINE.test(line)) {
      const after = nextCaption(i + 1, "image");
      const inline = stripInline(line).trim();
      if (pendingCaption !== null) {
        flushCaption();
        if (after) i = after.index;
      } else if (inline) {
        out.push(inline);
        if (after) i = after.index;
      } else if (after) {
        out.push(after.text);
        i = after.index;
      }
      continue;
    }
    if (TABLE_ROW.test(line)) {
      const block = [];
      let j = i;
      while (j < lines.length && TABLE_ROW.test(lines[j])) {
        block.push(lines[j]);
        j++;
      }
      let end = j - 1;
      const after = nextCaption(j, "table");
      if (pendingCaption !== null) {
        flushCaption();
        if (after) end = after.index;
      } else if (existingCaption()) {
        if (after) end = after.index;
      } else if (after) {
        out.push(after.text);
        end = after.index;
      }
      i = end;
      continue;
    }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) continue;
    let s = line.replace(/^\s*>\s?/, "").replace(/^\s*#{1,6}\s+/, "").replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, "").replace(/^\s*[-*+]\s+/, "").replace(/^\s*\d+[.)]\s+/, "");
    s = stripInline(s);
    s = s.replace(/\$\$[\s\S]*?\$\$/g, "").replace(/\$[^$\n]+\$/g, "");
    for (const [re, word] of EMOJI_WORDS) s = s.replace(re, word);
    s = s.replace(EMOJI_ALL, "");
    s = s.replace(/[\u200B-\u200D\uFE0F]/g, "");
    if (s.trim()) {
      flushCaption();
      out.push(s.trimEnd());
    }
  }
  flushCaption();
  return out.join("\n").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").replace(/ +([，。！？；：、,.!?;:])/g, "$1").replace(/^[\s，。！？；：、,.!?;:]+/, "").trim().split("\n").map((line) => captionLine(line) ?? line).join("\n").trim();
}
class SpeechStreamShaper {
  buffer = "";
  inTable = false;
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
    if (/^\s*\|/u.test(line)) return true;
    const image = line.lastIndexOf("![");
    if (image >= 0 && !/^!\[[^\]]*\]\([^)]*\)/u.test(line.slice(image))) return true;
    if (/<img\b[^>]*$/iu.test(line)) return true;
    const comment = line.lastIndexOf("<!--");
    if (comment >= 0 && line.indexOf("-->", comment) < 0) return true;
    return false;
  }
  flush() {
    if (!this.buffer) return "";
    const line = this.buffer;
    this.buffer = "";
    return this.shape(line);
  }
  shape(line) {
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
    return stripInline(line);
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
  captionOnlyText,
  cleanForSpeech,
  dropEnglishSentences,
  imageCaption,
  speechForReply,
  tableToSpeech
};
