import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
const SETTINGS_VERSION = 1;
function parseHostSpeechSettings(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") return null;
  const value = parsed;
  if (value.version !== SETTINGS_VERSION) return null;
  if (typeof value.voice !== "string" || value.voice.trim() === "") return null;
  if (typeof value.rate !== "number" || !Number.isFinite(value.rate)) return null;
  if (typeof value.volume !== "number" || !Number.isFinite(value.volume)) return null;
  if (typeof value.autoRead !== "boolean") return null;
  const ttsVoice = typeof value.ttsVoice === "string" ? value.ttsVoice.trim().slice(0, 120) : void 0;
  const disabledSources = normalizeDisabledSources(value.disabledSources);
  return {
    voice: value.voice,
    rate: value.rate,
    volume: value.volume,
    autoRead: value.autoRead,
    ...disabledSources.length === 0 ? {} : { disabledSources },
    ...ttsVoice === void 0 ? {} : { ttsVoice }
  };
}
function normalizeDisabledSources(value) {
  if (!Array.isArray(value)) return [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id)) continue;
    seen.add(id);
    if (seen.size >= 100) break;
  }
  return [...seen];
}
class VoiceSettingsStore {
  file;
  constructor(file) {
    this.file = file;
  }
  load() {
    if (!existsSync(this.file)) return null;
    try {
      return parseHostSpeechSettings(readFileSync(this.file, "utf8"));
    } catch {
      return null;
    }
  }
  /**
   * Write the whole settings document through a temp file + rename. A crash
   * mid-write must never leave a half-written file that silently resets the
   * user's voice on the next launch.
   */
  save(settings) {
    const dir = dirname(this.file);
    mkdirSync(dir, { recursive: true });
    const document = {
      version: SETTINGS_VERSION,
      ...settings,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const tmp = `${this.file}.${process.pid}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify(document, null, 2) + "\n", { mode: 384 });
      renameSync(tmp, this.file);
    } catch (error) {
      try {
        unlinkSync(tmp);
      } catch {
      }
      throw error;
    }
  }
}
export {
  SETTINGS_VERSION,
  VoiceSettingsStore,
  parseHostSpeechSettings
};
