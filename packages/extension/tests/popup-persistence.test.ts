import { describe, expect, it, vi } from "vitest";
import { syncDiscoveredModelSlots } from "../src/popup/slot-suggest.js";

describe("syncDiscoveredModelSlots (I7)", () => {
  it("persists auto-suggested primary and secondary slots when current settings are empty", async () => {
    const saveFn = vi.fn().mockResolvedValue(undefined);
    const result = await syncDiscoveredModelSlots(
      [
        { name: "translategemma:4b", size: 3300, modifiedAt: "", detectedProfile: "translategemma" },
        { name: "ali6parmak/hy-mt1.5:1.8b", size: 1200, modifiedAt: "", detectedProfile: "tencent-hymt" },
      ],
      { primaryModel: "", secondaryModel: "" },
      saveFn,
    );

    expect(result).toEqual({
      primaryModel: "translategemma:4b",
      secondaryModel: "ali6parmak/hy-mt1.5:1.8b",
      changed: true,
    });
    expect(saveFn).toHaveBeenCalledWith({
      primaryModel: "translategemma:4b",
      secondaryModel: "ali6parmak/hy-mt1.5:1.8b",
    });
  });

  it("does not re-save when existing valid slots are unchanged", async () => {
    const saveFn = vi.fn().mockResolvedValue(undefined);
    const result = await syncDiscoveredModelSlots(
      [
        { name: "translategemma:4b", size: 3300, modifiedAt: "", detectedProfile: "translategemma" },
      ],
      { primaryModel: "translategemma:4b", secondaryModel: "" },
      saveFn,
    );

    expect(result.changed).toBe(false);
    expect(saveFn).not.toHaveBeenCalled();
  });
});
