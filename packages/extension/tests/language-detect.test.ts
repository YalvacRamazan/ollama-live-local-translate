import { describe, expect, it, vi } from "vitest";
import { resolveSourceLang } from "../src/background/language-detect.js";

describe("resolveSourceLang", () => {
  it("returns explicit configured sourceLang without calling detectLanguage", async () => {
    const detectFn = vi.fn();
    const result = await resolveSourceLang("Hello world", "en", "tr", detectFn);
    expect(result).toEqual({ sourceLang: "en" });
    expect(detectFn).not.toHaveBeenCalled();
  });

  it("normalizes reliable detected language subtags when sourceLang is auto", async () => {
    const detectFn = vi.fn().mockResolvedValue({
      isReliable: true,
      languages: [{ language: "de-DE", percentage: 95 }],
    });
    const result = await resolveSourceLang("Guten Morgen Welt", "auto", "tr", detectFn);
    expect(result).toEqual({ sourceLang: "de", detected: "de" });
  });

  it("accepts non-reliable detection when top language percentage >= 50", async () => {
    const detectFn = vi.fn().mockResolvedValue({
      isReliable: false,
      languages: [{ language: "fr", percentage: 60 }],
    });
    const result = await resolveSourceLang("Bonjour le monde", "auto", "tr", detectFn);
    expect(result).toEqual({ sourceLang: "fr", detected: "fr" });
  });

  it("falls back to en when detection confidence is low or equals targetLang", async () => {
    const lowConf = vi.fn().mockResolvedValue({
      isReliable: false,
      languages: [{ language: "es", percentage: 30 }],
    });
    expect(await resolveSourceLang("ok", "auto", "tr", lowConf)).toEqual({ sourceLang: "en" });

    const sameAsTarget = vi.fn().mockResolvedValue({
      isReliable: true,
      languages: [{ language: "tr", percentage: 99 }],
    });
    expect(await resolveSourceLang("Merhaba", "auto", "tr", sameAsTarget)).toEqual({
      sourceLang: "en",
    });

    const undetermined = vi.fn().mockResolvedValue({
      isReliable: true,
      languages: [{ language: "und", percentage: 100 }],
    });
    expect(await resolveSourceLang("???", "auto", "tr", undetermined)).toEqual({
      sourceLang: "en",
    });
  });
});
