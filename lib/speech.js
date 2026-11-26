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
  cleanForSpeech,
  dropEnglishSentences,
  speechForReply,
  tableToSpeech
};
