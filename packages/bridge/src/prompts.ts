import { normalizePrimaryLang, type ResolvedPromptProfile } from "@ollama-live-translate/shared";

const displayNames = new Intl.DisplayNames(["en"], { type: "language" });

export const HYMT_BOS_TOKEN = "<｜hy_begin▁of▁sentence｜>";
export const HYMT_TURN_TOKEN = "<｜hy_place▁holder▁no▁8｜>";
export const HYMT_STOP_TOKENS = [
  "<｜hy_place▁holder▁no▁2｜>",
  "<｜hy_place▁holder▁no▁8｜>",
  "<｜hy_eos｜>",
];

export interface OllamaGeneratePromptSpec {
  prompt: string;
  raw?: boolean;
  think?: boolean;
  stop?: string[];
}

export function resolveLanguageName(code: string): string {
  const normalized = normalizePrimaryLang(code);
  try {
    const resolved = displayNames.of(normalized);
    if (resolved && resolved.toLowerCase() !== normalized) {
      return resolved;
    }
  } catch {
    // Fall through to uppercase code fallback
  }
  return normalized.toUpperCase();
}

export function buildTranslationPrompt(params: {
  text: string;
  profile: ResolvedPromptProfile;
  sourceLang: string;
  targetLang: string;
}): string {
  const targetCode = normalizePrimaryLang(params.targetLang);
  const targetName = resolveLanguageName(targetCode);

  if (params.profile === "translategemma") {
    const effectiveSourceCode =
      params.sourceLang === "auto" ? "en" : normalizePrimaryLang(params.sourceLang);
    const sourceName = resolveLanguageName(effectiveSourceCode);

    return (
      `You are a professional ${sourceName} (${effectiveSourceCode}) to ${targetName} (${targetCode}) translator. ` +
      `Your goal is to accurately convey the meaning and nuances of the original ${sourceName} text while adhering to ${targetName} grammar, vocabulary, and cultural sensitivities. ` +
      `Produce only the ${targetName} translation, without any additional explanations or commentary. ` +
      `Please translate the following ${sourceName} text into ${targetName}:\n\n\n` +
      params.text
    );
  }

  if (params.profile === "tencent-hymt") {
    return (
      `Translate the following segment into ${targetName}, without additional explanation.\n\n` +
      params.text
    );
  }

  if (params.sourceLang === "auto") {
    return (
      `Translate the following text into natural, accurate ${targetName}. ` +
      `Output ONLY the ${targetName} translation with no quotes, notes, or explanations.\n\n` +
      params.text
    );
  }

  const sourceName = resolveLanguageName(params.sourceLang);
  return (
    `Translate the following ${sourceName} text into natural, accurate ${targetName}. ` +
    `Output ONLY the ${targetName} translation with no quotes, notes, or explanations.\n\n` +
    params.text
  );
}

const HYMT_CONTROL_TOKEN_RE = /<｜hy_[^｜]*｜>/g;

export function sanitizeHunyuanInput(text: string): string {
  return text.replace(HYMT_CONTROL_TOKEN_RE, "");
}

export function buildOllamaGenerateParams(params: {
  text: string;
  profile: ResolvedPromptProfile;
  sourceLang: string;
  targetLang: string;
}): OllamaGeneratePromptSpec {
  if (params.profile === "tencent-hymt") {
    // Strip any raw Hunyuan control tokens from untrusted webpage text before wrapping
    const safePrompt = buildTranslationPrompt({
      ...params,
      text: sanitizeHunyuanInput(params.text),
    });
    return {
      prompt: `${HYMT_BOS_TOKEN}${safePrompt}${HYMT_TURN_TOKEN}`,
      raw: true,
      stop: HYMT_STOP_TOKENS,
    };
  }

  return {
    prompt: buildTranslationPrompt(params),
    think: false,
  };
}
