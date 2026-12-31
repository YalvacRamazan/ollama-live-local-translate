import { describe, expect, it } from "vitest";
import type { ModelInfo } from "@ollama-live-translate/shared";
import { suggestModelSlots } from "../src/popup/slot-suggest.js";

describe("suggestModelSlots", () => {
  it("pairs TranslateGemma/Gemma to primary and Tencent HY-MT to secondary when slots are empty", () => {
    const models: ModelInfo[] = [
      { name: "ali6parmak/hy-mt1.5:1.8b", size: 1200, modifiedAt: "", detectedProfile: "tencent-hymt" },
      { name: "translategemma:4b", size: 3300, modifiedAt: "", detectedProfile: "translategemma" },
    ];

    const suggestion = suggestModelSlots(models, "", "");
    expect(suggestion).toEqual({
      primaryModel: "translategemma:4b",
      secondaryModel: "ali6parmak/hy-mt1.5:1.8b",
    });
  });

  it("preserves already selected slots when they are still installed", () => {
    const models: ModelInfo[] = [
      { name: "ali6parmak/hy-mt1.5:1.8b", size: 1200, modifiedAt: "", detectedProfile: "tencent-hymt" },
      { name: "translategemma:4b", size: 3300, modifiedAt: "", detectedProfile: "translategemma" },
    ];

    const suggestion = suggestModelSlots(models, "ali6parmak/hy-mt1.5:1.8b", "translategemma:4b");
    expect(suggestion).toEqual({
      primaryModel: "ali6parmak/hy-mt1.5:1.8b",
      secondaryModel: "translategemma:4b",
    });
  });
});
