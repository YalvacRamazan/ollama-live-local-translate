import { describe, expect, it, vi } from "vitest";
import { assertLoopbackBridgeUrl, streamTranslation } from "../src/background/bridge-client.js";
import { registerBackgroundListeners } from "../src/background/runtime.js";
import type { BrowserApi } from "../src/shared/browser-api.js";

function createMockBrowser(): {
  browser: BrowserApi;
  messageHandlers: Array<(msg: unknown, sender: unknown) => unknown>;
} {
  const messageHandlers: Array<(msg: unknown, sender: unknown) => unknown> = [];
  const browser: BrowserApi = {
    storage: {
      local: {
        get: vi.fn().mockResolvedValue({}),
        set: vi.fn().mockResolvedValue(undefined),
      },
      onChanged: { addListener: vi.fn() },
    },
    runtime: {
      getURL: vi.fn((p = "") => `moz-extension://ext-uuid/${p}`),
      connect: vi.fn(),
      sendMessage: vi.fn(),
      onConnect: { addListener: vi.fn() },
      onMessage: {
        addListener: vi.fn((cb) => {
          messageHandlers.push(cb);
        }),
      },
      onInstalled: { addListener: vi.fn() },
      onStartup: { addListener: vi.fn() },
    },
    contextMenus: {
      removeAll: vi.fn().mockResolvedValue(undefined),
      create: vi.fn(),
      onClicked: { addListener: vi.fn() },
    },
    tabs: { sendMessage: vi.fn().mockResolvedValue(undefined) },
    scripting: { executeScript: vi.fn().mockResolvedValue(undefined) },
    i18n: { detectLanguage: vi.fn().mockResolvedValue({ isReliable: true, languages: [] }) },
  };
  return { browser, messageHandlers };
}

describe("Background MV3 lifecycle & security (C1, I1, I4)", () => {
  it("registers all MV3 event listeners synchronously before any await settles (C1)", () => {
    const { browser } = createMockBrowser();
    registerBackgroundListeners(browser);

    // Must be registered synchronously (before any Promise microtask runs)
    expect(browser.runtime.onInstalled.addListener).toHaveBeenCalledTimes(1);
    expect(browser.runtime.onStartup.addListener).toHaveBeenCalledTimes(1);
    expect(browser.storage.onChanged.addListener).toHaveBeenCalledTimes(1);
    expect(browser.contextMenus.onClicked.addListener).toHaveBeenCalledTimes(1);
    expect(browser.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
    expect(browser.runtime.onConnect.addListener).toHaveBeenCalledTimes(1);
  });

  it("validates loopback-only bridgeUrl and rejects non-extension popup message senders (I1)", async () => {
    expect(assertLoopbackBridgeUrl("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
    expect(assertLoopbackBridgeUrl("http://localhost:8787/")).toBe("http://localhost:8787");
    expect(assertLoopbackBridgeUrl("http://[::1]:8787")).toBe("http://[::1]:8787");
    expect(() => assertLoopbackBridgeUrl("https://attacker.example")).toThrow();
    expect(() => assertLoopbackBridgeUrl("http://192.168.1.10:8787")).toThrow();
    expect(() => assertLoopbackBridgeUrl("https://127.0.0.1:8787")).toThrow();

    const { browser, messageHandlers } = createMockBrowser();
    registerBackgroundListeners(browser);

    const handler = messageHandlers[0]!;
    const responseFromTab = await handler(
      { type: "GET_MODELS", bridgeUrl: "https://attacker.example" },
      { tab: { id: 1 }, url: "https://evil.example/page" },
    );
    expect(responseFromTab).toMatchObject({ ok: false, code: "FORBIDDEN_SENDER" });
  });

  it("throws BRIDGE_STREAM_TRUNCATED if SSE closes cleanly without done/error event (I4)", async () => {
    const truncatedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          Buffer.from(`data: ${JSON.stringify({ type: "token", text: "Yarım" })}\n\n`, "utf8"),
        );
        controller.close();
      },
    });
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(truncatedStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      );

    try {
      const controller = new AbortController();
      await expect(
        streamTranslation(
          { bridgeUrl: "http://127.0.0.1:8787", bridgeToken: "tok" },
          {
            text: "Hello",
            model: "translategemma:4b",
            profile: "auto",
            sourceLang: "en",
            targetLang: "tr",
            bypassCache: false,
          },
          () => {},
          controller.signal,
        ),
      ).rejects.toMatchObject({ code: "BRIDGE_STREAM_TRUNCATED" });
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
