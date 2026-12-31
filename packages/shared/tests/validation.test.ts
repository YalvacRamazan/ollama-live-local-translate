import { describe, expect, it } from "vitest";
import {
  detectProfileFromModelName,
  isValidLangCode,
  normalizePrimaryLang,
  validateTranslateRequest,
} from "../src/validation.js";

describe("detectProfileFromModelName", () => {
  it("classifies TranslateGemma, Tencent HY-MT, and generic Gemma tags", () => {
    expect(detectProfileFromModelName("translategemma:4b")).toBe("translategemma");
    expect(detectProfileFromModelName("TranslateGemma:latest")).toBe("translategemma");
    expect(detectProfileFromModelName("ali6parmak/hy-mt1.5:1.8b")).toBe("tencent-hymt");
    expect(detectProfileFromModelName("MedAIBase/Tencent-HY-MT1.5:7b")).toBe("tencent-hymt");
    expect(detectProfileFromModelName("hunyuan-mt:7b")).toBe("tencent-hymt");
    expect(detectProfileFromModelName("gemma3:4b")).toBe("generic-gemma");
    expect(detectProfileFromModelName("gemma4:4b")).toBe("generic-gemma");
  });
});

describe("language helpers", () => {
  it("validates ISO/BCP-47 and auto codes and normalizes subtags", () => {
    expect(isValidLangCode("en")).toBe(true);
    expect(isValidLangCode("tr")).toBe(true);
    expect(isValidLangCode("zh-Hans")).toBe(true);
    expect(isValidLangCode("auto")).toBe(true);
    expect(isValidLangCode("english-invalid-123")).toBe(false);
    expect(isValidLangCode("")).toBe(false);
    expect(normalizePrimaryLang("en-US")).toBe("en");
    expect(normalizePrimaryLang("TR")).toBe("tr");
    expect(normalizePrimaryLang("zh-Hans")).toBe("zh");
  });
});

describe("validateTranslateRequest", () => {
  it("accepts valid payload and trims text", () => {
    const res = validateTranslateRequest({
      text: "  Hello world  ",
      model: "translategemma:4b",
      profile: "auto",
      sourceLang: "en",
      targetLang: "tr",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.text).toBe("Hello world");
      expect(res.value.bypassCache).toBe(false);
      expect(res.value.profile).toBe("auto");
    }
  });

  it("rejects text shorter than 2 chars, longer than 5000 chars, or invalid targetLang=auto", () => {
    expect(
      validateTranslateRequest({ text: "a", model: "m", sourceLang: "en", targetLang: "tr" }).ok,
    ).toBe(false);
    expect(
      validateTranslateRequest({ text: "   ", model: "m", sourceLang: "en", targetLang: "tr" }).ok,
    ).toBe(false);
    expect(
      validateTranslateRequest({
        text: "x".repeat(5001),
        model: "m",
        sourceLang: "en",
        targetLang: "tr",
      }).ok,
    ).toBe(false);
    expect(
      validateTranslateRequest({ text: "Hello", model: "m", sourceLang: "en", targetLang: "auto" })
        .ok,
    ).toBe(false);
    expect(
      validateTranslateRequest({ text: "Hello", model: "", sourceLang: "en", targetLang: "tr" }).ok,
    ).toBe(false);
  });
});
