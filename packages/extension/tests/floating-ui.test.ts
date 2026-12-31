import { afterEach, describe, expect, it, vi } from "vitest";
import { FloatingTranslatorUI } from "../src/content/floating-ui.js";

describe("FloatingTranslatorUI", () => {
  let ui: FloatingTranslatorUI | null = null;
  let capturedShadow: ShadowRoot | null = null;
  const origAttachShadow = HTMLElement.prototype.attachShadow;

  afterEach(() => {
    HTMLElement.prototype.attachShadow = origAttachShadow;
    ui?.destroy();
    ui = null;
    capturedShadow = null;
  });

  function mountUi(): { ui: FloatingTranslatorUI; shadow: ShadowRoot; host: HTMLElement } {
    HTMLElement.prototype.attachShadow = function (init: ShadowRootInit) {
      const root = origAttachShadow.call(this, init);
      capturedShadow = root;
      return root;
    };

    ui = new FloatingTranslatorUI();
    const host = ui.getHostElement();
    if (!capturedShadow) {
      throw new Error("Expected closed ShadowRoot to be attached");
    }
    return { ui, shadow: capturedShadow, host };
  }

  it("mounts inside a closed Shadow DOM with max z-index and renders XSS payloads safely as textContent", () => {
    const { ui: instance, shadow, host } = mountUi();

    expect(host.shadowRoot).toBeNull();
    expect(host.style.zIndex).toBe("2147483647");

    instance.openCard({
      anchor: { left: 50, top: 50, right: 200, bottom: 70, width: 150, height: 20 },
      primaryRequestId: "req-1",
      primaryLabel: "Gemma 4B",
      secondaryLabel: "Tencent HY-MT",
      canCompare: true,
      onCompare: vi.fn(),
      onRegenerate: vi.fn(),
      onClose: vi.fn(),
    });

    const xssPayload = "<img src=x onerror=alert(1)><script>window.pwn=1</script>";
    instance.appendToken("primary", "req-1", xssPayload);

    expect(shadow.querySelectorAll("img").length).toBe(0);
    expect(shadow.querySelectorAll("script").length).toBe(0);
    const primaryTextEl = shadow.querySelector('[data-role="primary-text"]');
    expect(primaryTextEl?.textContent).toBe(xssPayload);
  });

  it("reveals comparison section on compare click and isolates aborted/stale streams on Escape", () => {
    const { ui: instance, shadow } = mountUi();
    const onCompare = vi.fn();
    const onClose = vi.fn();

    instance.openCard({
      anchor: { left: 50, top: 50, right: 200, bottom: 70, width: 150, height: 20 },
      primaryRequestId: "req-1",
      primaryLabel: "Gemma 4B",
      secondaryLabel: "Tencent HY-MT",
      canCompare: true,
      onCompare,
      onRegenerate: vi.fn(),
      onClose,
    });

    instance.appendToken("primary", "req-1", "İlk çeviri");

    const compareBtn = shadow.querySelector<HTMLButtonElement>('[data-action="compare"]');
    expect(compareBtn).not.toBeNull();
    compareBtn!.click();
    expect(onCompare).toHaveBeenCalledTimes(1);

    instance.startComparison("req-2", "Tencent HY-MT");
    instance.appendToken("secondary", "req-2", "İkinci çeviri");
    expect(shadow.querySelector('[data-role="secondary-text"]')?.textContent).toBe("İkinci çeviri");

    // Pressing Escape closes the card and fires onClose
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Re-open with a fresh requestId; stale tokens for req-1 / req-2 must be ignored
    instance.openCard({
      anchor: { left: 60, top: 80, right: 220, bottom: 100, width: 160, height: 20 },
      primaryRequestId: "req-3",
      primaryLabel: "Gemma 4B",
      secondaryLabel: "Tencent HY-MT",
      canCompare: true,
      onCompare: vi.fn(),
      onRegenerate: vi.fn(),
      onClose: vi.fn(),
    });

    instance.appendToken("primary", "req-1", "STALE_PRIMARY");
    instance.appendToken("secondary", "req-2", "STALE_SECONDARY");
    instance.appendToken("primary", "req-3", "Yeni çeviri");

    expect(shadow.querySelector('[data-role="primary-text"]')?.textContent).toBe("Yeni çeviri");
    expect(shadow.querySelector('[data-role="secondary-text"]')?.textContent).toBe("");
  });

  it("handles clipboard rejection without unhandled error and resets label cleanly on rapid double-click (I8)", async () => {
    vi.useFakeTimers();
    const { ui: instance, shadow } = mountUi();

    instance.openCard({
      anchor: { left: 50, top: 50, right: 200, bottom: 70, width: 150, height: 20 },
      primaryRequestId: "req-copy",
      primaryLabel: "Gemma 4B",
      secondaryLabel: "Tencent HY-MT",
      canCompare: false,
      onCompare: vi.fn(),
      onRegenerate: vi.fn(),
      onClose: vi.fn(),
    });
    instance.appendToken("primary", "req-copy", "Merhaba dünya");

    const copyBtn = shadow.querySelector<HTMLButtonElement>('[data-action="copy"]')!;

    // Case 1: Clipboard rejection on http:// page
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("NotAllowedError")) },
      configurable: true,
    });
    copyBtn.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(copyBtn.textContent).toBe("Kopyalanamadı");
    vi.advanceTimersByTime(1300);
    expect(copyBtn.textContent).toBe("Kopyala");

    // Case 2: Rapid double-click on success must restore "Kopyala", never stick on "Kopyalandı ✓"
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    copyBtn.click();
    await Promise.resolve();
    expect(copyBtn.textContent).toBe("Kopyalandı ✓");
    copyBtn.click();
    await Promise.resolve();
    vi.advanceTimersByTime(1300);
    expect(copyBtn.textContent).toBe("Kopyala");

    vi.useRealTimers();
  });
});
