import { describe, expect, it } from "vitest";
import { buildTranslationPrompt, resolveLanguageName } from "../src/prompts.js";

describe("resolveLanguageName", () => {
  it("resolves ISO codes to English names using Intl.DisplayNames", () => {
    expect(resolveLanguageName("en")).toBe("English");
    expect(resolveLanguageName("tr")).toBe("Turkish");
    expect(resolveLanguageName("de")).toBe("German");
    expect(resolveLanguageName("ja")).toBe("Japanese");
  });
});

describe("buildTranslationPrompt", () => {
  it("formats TranslateGemma prompt with exact two blank lines before text", () => {
    const prompt = buildTranslationPrompt({
      text: "Hello world",
      profile: "translategemma",
      sourceLang: "en",
      targetLang: "tr",
    });

    expect(prompt).toContain("English (en) to Turkish (tr)");
    expect(prompt).toContain("Please translate the following English text into Turkish:\n\n\nHello world");
    expect(prompt.endsWith(":\n\n\nHello world")).toBe(true);
  });

  it("maps non-English source codes and falls back to English when sourceLang is auto for TranslateGemma", () => {
    const german = buildTranslationPrompt({
      text: "Guten Morgen",
      profile: "translategemma",
      sourceLang: "de",
      targetLang: "tr",
    });
    expect(german).toContain("German (de) to Turkish (tr)");

    const autoFallback = buildTranslationPrompt({
      text: "Hello world",
      profile: "translategemma",
      sourceLang: "auto",
      targetLang: "tr",
    });
    expect(autoFallback).toContain("English (en) to Turkish (tr)");
  });

  it("formats Tencent HY-MT prompt concisely without extra commentary", () => {
    const prompt = buildTranslationPrompt({
      text: "Hello world",
      profile: "tencent-hymt",
      sourceLang: "en",
      targetLang: "tr",
    });
    expect(prompt).toBe(
      "Translate the following text into Turkish, output only the translation without extra explanation:\nHello world",
    );
  });

  it("formats generic Gemma prompt cleanly for both explicit and auto source languages", () => {
    const explicit = buildTranslationPrompt({
      text: "Hello world",
      profile: "generic-gemma",
      sourceLang: "en",
      targetLang: "tr",
    });
    expect(explicit).toContain("English");
    expect(explicit).toContain("Turkish");
    expect(explicit.endsWith("\n\nHello world")).toBe(true);

    const auto = buildTranslationPrompt({
      text: "Hello world",
      profile: "generic-gemma",
      sourceLang: "auto",
      targetLang: "tr",
    });
    expect(auto).not.toContain("auto");
    expect(auto).toContain("Turkish");
    expect(auto.endsWith("\n\nHello world")).toBe(true);
  });
});
