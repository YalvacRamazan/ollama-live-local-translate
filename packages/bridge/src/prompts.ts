import { normalizePrimaryLang, type ResolvedPromptProfile } from "@ollama-live-translate/shared";

const displayNames = new Intl.DisplayNames(["en"], { type: "language" });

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
      `Translate the following text into ${targetName}, output only the translation without extra explanation:\n` +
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
