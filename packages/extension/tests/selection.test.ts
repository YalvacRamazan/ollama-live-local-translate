import { describe, expect, it } from "vitest";
import { extractValidSelection } from "../src/content/selection.js";

describe("extractValidSelection", () => {
  it("ignores empty, 1-char, and >5000-char selections", () => {
    const p = document.createElement("p");
    p.textContent = "a";
    document.body.appendChild(p);

    const sel = window.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(p);
    sel.removeAllRanges();
    sel.addRange(range);

    expect(extractValidSelection(document, null)).toBeNull();

    p.textContent = "x".repeat(5001);
    const longRange = document.createRange();
    longRange.selectNodeContents(p);
    sel.removeAllRanges();
    sel.addRange(longRange);
    expect(extractValidSelection(document, null)).toBeNull();

    p.remove();
  });

  it("ignores selections inside password inputs and inside the extension shadow host", () => {
    const input = document.createElement("input");
    input.type = "password";
    input.value = "supersecret";
    document.body.appendChild(input);
    input.focus();
    expect(extractValidSelection(document, null)).toBeNull();
    input.remove();

    const host = document.createElement("div");
    host.textContent = "Already translated text";
    document.body.appendChild(host);

    const sel = window.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(host);
    sel.removeAllRanges();
    sel.addRange(range);

    expect(extractValidSelection(document, host)).toBeNull();
    host.remove();
  });

  it("extracts valid trimmed English selection and bounding rect", () => {
    const p = document.createElement("p");
    p.textContent = "  Resilient architecture  ";
    document.body.appendChild(p);

    const sel = window.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(p);
    range.getBoundingClientRect = () =>
      ({ left: 40, top: 60, right: 200, bottom: 80, width: 160, height: 20 } as DOMRect);
    sel.removeAllRanges();
    sel.addRange(range);

    const snapshot = extractValidSelection(document, null);
    expect(snapshot).toEqual({
      text: "Resilient architecture",
      rect: { left: 40, top: 60, right: 200, bottom: 80, width: 160, height: 20 },
    });

    p.remove();
  });
});
