import { describe, expect, it } from "vitest";
import { buildCacheKey, TranslationCache } from "../src/cache.js";

describe("buildCacheKey", () => {
  it("produces distinct keys per model, profile, languages, and text", () => {
    const k1 = buildCacheKey({
      model: "translategemma:4b",
      profile: "translategemma",
      sourceLang: "en",
      targetLang: "tr",
      text: "Hello",
    });
    const k2 = buildCacheKey({
      model: "ali6parmak/hy-mt1.5:1.8b",
      profile: "tencent-hymt",
      sourceLang: "en",
      targetLang: "tr",
      text: "Hello",
    });
    expect(k1).not.toBe(k2);
  });
});

describe("TranslationCache", () => {
  it("evicts least recently used entry when exceeding maxEntries", () => {
    const cache = new TranslationCache(2, 60_000, () => 1000);
    cache.set("k1", "v1");
    cache.set("k2", "v2");
    expect(cache.get("k1")).toBe("v1"); // refreshes k1
    cache.set("k3", "v3"); // evicts k2

    expect(cache.size).toBe(2);
    expect(cache.get("k2")).toBeUndefined();
    expect(cache.get("k1")).toBe("v1");
    expect(cache.get("k3")).toBe("v3");
  });

  it("expires entries strictly after ttlMs", () => {
    let now = 1000;
    const cache = new TranslationCache(10, 5000, () => now);
    cache.set("k1", "Merhaba");
    expect(cache.get("k1")).toBe("Merhaba");

    now = 5999;
    expect(cache.get("k1")).toBe("Merhaba");

    now = 6001;
    expect(cache.get("k1")).toBeUndefined();
    expect(cache.size).toBe(0);
  });
});
