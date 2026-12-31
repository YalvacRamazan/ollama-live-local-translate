import { MAX_TEXT_CHARS, MIN_TEXT_CHARS } from "./constants.js";
import type {
  PromptProfile,
  ResolvedPromptProfile,
  TranslateRequest,
  ValidationResult,
} from "./types.js";

const VALID_PROFILES = new Set<PromptProfile>([
  "auto",
  "translategemma",
  "tencent-hymt",
  "generic-gemma",
]);

const LANG_CODE_RE = /^auto$|^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;

export function detectProfileFromModelName(modelName: string): ResolvedPromptProfile {
  const lower = modelName.toLowerCase();
  if (lower.includes("translategemma")) {
    return "translategemma";
  }
  if (lower.includes("hy-mt") || lower.includes("hunyuan-mt") || lower.includes("tencent")) {
    return "tencent-hymt";
  }
  return "generic-gemma";
}

export function isValidLangCode(code: string): boolean {
  if (typeof code !== "string" || code.length === 0) {
    return false;
  }
  return LANG_CODE_RE.test(code.trim());
}

export function normalizePrimaryLang(bcp47: string): string {
  const primary = bcp47.trim().split(/[-_]/)[0] ?? "";
  return primary.toLowerCase();
}

export function validateTranslateRequest(body: unknown): ValidationResult<TranslateRequest> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, code: "INVALID_PAYLOAD", message: "Request body must be a JSON object." };
  }

  const record = body as Record<string, unknown>;

  if (typeof record.text !== "string") {
    return { ok: false, code: "INVALID_TEXT", message: "Text must be a string." };
  }
  const trimmedText = record.text.trim();
  if (trimmedText.length < MIN_TEXT_CHARS || trimmedText.length > MAX_TEXT_CHARS) {
    return {
      ok: false,
      code: "TEXT_LENGTH_OUT_OF_RANGE",
      message: `Text length must be between ${MIN_TEXT_CHARS} and ${MAX_TEXT_CHARS} characters.`,
    };
  }

  if (typeof record.model !== "string" || record.model.trim().length === 0) {
    return { ok: false, code: "INVALID_MODEL", message: "Model name is required." };
  }
  const model = record.model.trim();

  const rawProfile = record.profile === undefined ? "auto" : record.profile;
  if (typeof rawProfile !== "string" || !VALID_PROFILES.has(rawProfile as PromptProfile)) {
    return { ok: false, code: "INVALID_PROFILE", message: "Unsupported prompt profile." };
  }
  const profile = rawProfile as PromptProfile;

  if (typeof record.sourceLang !== "string" || !isValidLangCode(record.sourceLang)) {
    return { ok: false, code: "INVALID_SOURCE_LANG", message: "Invalid source language code." };
  }
  const sourceLang = record.sourceLang.trim();

  if (
    typeof record.targetLang !== "string" ||
    !isValidLangCode(record.targetLang) ||
    record.targetLang.trim() === "auto"
  ) {
    return {
      ok: false,
      code: "INVALID_TARGET_LANG",
      message: "Target language must be a specific ISO language code.",
    };
  }
  const targetLang = record.targetLang.trim();

  const bypassCache = record.bypassCache === true;

  return {
    ok: true,
    value: {
      text: trimmedText,
      model,
      profile,
      sourceLang,
      targetLang,
      bypassCache,
    },
  };
}
