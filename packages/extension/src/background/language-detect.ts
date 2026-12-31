import { isValidLangCode, normalizePrimaryLang } from "@ollama-live-translate/shared";
import type { DetectedLanguageResult } from "../shared/browser-api.js";

export type DetectLanguageFn = (text: string) => Promise<DetectedLanguageResult>;

export interface ResolvedSourceLang {
  sourceLang: string;
  detected?: string;
}

export async function resolveSourceLang(
  text: string,
  configuredSource: string,
  targetLang: string,
  detectFn: DetectLanguageFn,
): Promise<ResolvedSourceLang> {
  if (configuredSource !== "auto") {
    return { sourceLang: configuredSource };
  }

  const normalizedTarget = normalizePrimaryLang(targetLang);

  try {
    const result = await detectFn(text);
    const top = result.languages[0];
    if (top && (result.isReliable || top.percentage >= 50)) {
      const normalized = normalizePrimaryLang(top.language);
      if (
        isValidLangCode(normalized) &&
        normalized !== "auto" &&
        normalized !== "und" &&
        normalized !== normalizedTarget
      ) {
        return { sourceLang: normalized, detected: normalized };
      }
    }
  } catch {
    // Fall back safely to English below
  }

  return { sourceLang: "en" };
}
