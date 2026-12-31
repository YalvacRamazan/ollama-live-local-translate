import { describe, expect, it } from "vitest";
import { computeFloatingPosition } from "../src/content/positioning.js";

describe("computeFloatingPosition", () => {
  it("places box below selection when space permits", () => {
    const pos = computeFloatingPosition(
      { left: 100, top: 120, right: 260, bottom: 140, width: 160, height: 20 },
      { width: 360, height: 180 },
      { width: 1280, height: 800 },
    );

    expect(pos.placement).toBe("below");
    expect(pos.top).toBe(148);
    expect(pos.left).toBe(100);
  });

  it("flips above selection when clipped at bottom of viewport", () => {
    const pos = computeFloatingPosition(
      { left: 120, top: 700, right: 300, bottom: 720, width: 180, height: 20 },
      { width: 360, height: 200 },
      { width: 1280, height: 800 },
    );

    expect(pos.placement).toBe("above");
    expect(pos.top).toBe(492);
  });

  it("clamps horizontally and vertically within narrow Zen Browser viewports", () => {
    const pos = computeFloatingPosition(
      { left: 420, top: 10, right: 470, bottom: 30, width: 50, height: 20 },
      { width: 360, height: 220 },
      { width: 480, height: 500 },
    );

    expect(pos.left).toBe(480 - 360 - 8);
    expect(pos.top).toBeGreaterThanOrEqual(8);

    // Selection near top-left with box taller than available space above
    const extreme = computeFloatingPosition(
      { left: -40, top: 10, right: 20, bottom: 25, width: 60, height: 15 },
      { width: 360, height: 480 },
      { width: 370, height: 400 },
    );
    expect(extreme.left).toBeGreaterThanOrEqual(8);
    expect(extreme.top).toBeGreaterThanOrEqual(8);
  });
});
