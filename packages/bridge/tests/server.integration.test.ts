import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SseEvent } from "@ollama-live-translate/shared";
import { TranslationCache } from "../src/cache.js";
import type { BridgeConfig } from "../src/config.js";
import { OllamaClient } from "../src/ollama-client.js";
import { createBridgeServer } from "../src/server.js";

function parseSseEvents(raw: string): SseEvent[] {
  return raw
    .split("\n\n")
    .map((block) => block.trim())
    .filter((block) => block.startsWith("data:"))
    .map((block) => JSON.parse(block.slice(5).trim()) as SseEvent);
}

describe("Bridge HTTP/SSE Server Integration", () => {
  const TEST_TOKEN = "a1b2c3d4e5f6".repeat(5);
  const MOZ_ORIGIN = "moz-extension://1234abcd-5678-ef90-1234-567890abcdef";

  let fakeOllama: Server;
  let bridgeServer: Server;
  let bridgeUrl = "";
  let ollamaGenerateHits = 0;
  let holdStreamOpen = false;
  let resolveOllamaAborted: (() => void) | null = null;
  let ollamaAbortedPromise: Promise<void> = Promise.resolve();

  beforeEach(async () => {
    ollamaGenerateHits = 0;
    holdStreamOpen = false;
    ollamaAbortedPromise = new Promise<void>((resolve) => {
      resolveOllamaAborted = resolve;
    });

    fakeOllama = createServer((req, res) => {
      if (req.method === "GET" && req.url === "/api/tags") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            models: [
              { name: "translategemma:4b", size: 3300, modified_at: "2026-12-01T00:00:00Z" },
              { name: "ali6parmak/hy-mt1.5:1.8b", size: 1200, modified_at: "2026-12-02T00:00:00Z" },
            ],
          }),
        );
        return;
      }

      if (req.method === "POST" && req.url === "/api/generate") {
        ollamaGenerateHits += 1;
        res.writeHead(200, { "Content-Type": "application/x-ndjson" });

        if (holdStreamOpen) {
          res.write(`${JSON.stringify({ response: "İlk ", done: false })}\n`);
          req.on("close", () => {
            resolveOllamaAborted?.();
          });
          res.on("close", () => {
            resolveOllamaAborted?.();
          });
          return;
        }

        res.write(`${JSON.stringify({ response: "Merhaba ", done: false })}\n`);
        res.write(`${JSON.stringify({ response: "dünya", done: false })}\n`);
        res.end(`${JSON.stringify({ response: "", done: true })}\n`);
        return;
      }

      res.writeHead(404).end();
    });

    await new Promise<void>((resolve) => fakeOllama.listen(0, "127.0.0.1", resolve));
    const ollamaPort = (fakeOllama.address() as AddressInfo).port;

    const config: BridgeConfig = {
      host: "127.0.0.1",
      port: 0,
      ollamaBaseUrl: `http://127.0.0.1:${ollamaPort}`,
      ollamaKeepAlive: "5m",
      token: TEST_TOKEN,
      tokenSource: "env",
      tokenFilePath: "/tmp/unused",
    };

    const ollama = new OllamaClient(config.ollamaBaseUrl, config.ollamaKeepAlive);
    const cache = new TranslationCache();
    bridgeServer = createBridgeServer({ config, ollama, cache });

    await new Promise<void>((resolve) => bridgeServer.listen(0, "127.0.0.1", resolve));
    const bridgePort = (bridgeServer.address() as AddressInfo).port;
    bridgeUrl = `http://127.0.0.1:${bridgePort}`;
  });

  afterEach(async () => {
    await Promise.all([
      new Promise<void>((resolve) => bridgeServer.close(() => resolve())),
      new Promise<void>((resolve) => fakeOllama.close(() => resolve())),
    ]);
  });

  it("exposes GET /health without token", async () => {
    const res = await fetch(`${bridgeUrl}/health`);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, ollamaReachable: true });
  });

  it("rejects hostile web origins, missing/wrong token, unknown model, and >32KB payload", async () => {
    const preflight = await fetch(`${bridgeUrl}/api/translate`, {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example" },
    });
    expect(preflight.status).toBe(403);

    const evilPost = await fetch(`${bridgeUrl}/api/translate`, {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "Content-Type": "application/json",
        "X-Bridge-Token": TEST_TOKEN,
      },
      body: JSON.stringify({
        text: "Hello world",
        model: "translategemma:4b",
        sourceLang: "en",
        targetLang: "tr",
      }),
    });
    expect(evilPost.status).toBe(403);

    const noToken = await fetch(`${bridgeUrl}/api/models`, {
      headers: { Origin: MOZ_ORIGIN },
    });
    expect(noToken.status).toBe(401);

    const wrongToken = await fetch(`${bridgeUrl}/api/models`, {
      headers: { Origin: MOZ_ORIGIN, "X-Bridge-Token": "wrong" },
    });
    expect(wrongToken.status).toBe(401);

    const unknownModel = await fetch(`${bridgeUrl}/api/translate`, {
      method: "POST",
      headers: {
        Origin: MOZ_ORIGIN,
        "Content-Type": "application/json",
        "X-Bridge-Token": TEST_TOKEN,
      },
      body: JSON.stringify({
        text: "Hello world",
        model: "not-installed:1b",
        sourceLang: "en",
        targetLang: "tr",
      }),
    });
    expect(unknownModel.status).toBe(400);

    const oversized = await fetch(`${bridgeUrl}/api/translate`, {
      method: "POST",
      headers: {
        Origin: MOZ_ORIGIN,
        "Content-Type": "application/json",
        "X-Bridge-Token": TEST_TOKEN,
      },
      body: JSON.stringify({
        text: "a".repeat(33000),
        model: "translategemma:4b",
        sourceLang: "en",
        targetLang: "tr",
      }),
    });
    expect(oversized.status).toBe(413);
    expect(ollamaGenerateHits).toBe(0);
  });

  it("lists discovered models with moz-extension CORS header", async () => {
    const res = await fetch(`${bridgeUrl}/api/models`, {
      headers: { Origin: MOZ_ORIGIN, "X-Bridge-Token": TEST_TOKEN },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(MOZ_ORIGIN);
    const body = (await res.json()) as { models: Array<{ name: string; detectedProfile: string }> };
    expect(body.models.map((m) => [m.name, m.detectedProfile])).toEqual([
      ["translategemma:4b", "translategemma"],
      ["ali6parmak/hy-mt1.5:1.8b", "tencent-hymt"],
    ]);
  });

  it("streams SSE tokens, caches subsequent identical requests, and supports bypassCache", async () => {
    const payload = {
      text: "Hello world",
      model: "translategemma:4b",
      profile: "auto",
      sourceLang: "en",
      targetLang: "tr",
    };

    const res1 = await fetch(`${bridgeUrl}/api/translate`, {
      method: "POST",
      headers: {
        Origin: MOZ_ORIGIN,
        "Content-Type": "application/json",
        "X-Bridge-Token": TEST_TOKEN,
      },
      body: JSON.stringify(payload),
    });
    expect(res1.status).toBe(200);
    expect(res1.headers.get("content-type")).toContain("text/event-stream");
    const events1 = parseSseEvents(await res1.text());
    expect(events1[0]).toEqual({ type: "status", phase: "loading" });
    expect(events1.filter((e) => e.type === "token")).toEqual([
      { type: "token", text: "Merhaba " },
      { type: "token", text: "dünya" },
    ]);
    expect(events1.at(-1)).toMatchObject({ type: "done", cached: false, model: "translategemma:4b" });
    expect(ollamaGenerateHits).toBe(1);

    const res2 = await fetch(`${bridgeUrl}/api/translate`, {
      method: "POST",
      headers: {
        Origin: MOZ_ORIGIN,
        "Content-Type": "application/json",
        "X-Bridge-Token": TEST_TOKEN,
      },
      body: JSON.stringify(payload),
    });
    const events2 = parseSseEvents(await res2.text());
    expect(events2).toEqual([
      { type: "token", text: "Merhaba dünya" },
      { type: "done", cached: true, durationMs: 0, model: "translategemma:4b", profile: "translategemma" },
    ]);
    expect(ollamaGenerateHits).toBe(1);

    const res3 = await fetch(`${bridgeUrl}/api/translate`, {
      method: "POST",
      headers: {
        Origin: MOZ_ORIGIN,
        "Content-Type": "application/json",
        "X-Bridge-Token": TEST_TOKEN,
      },
      body: JSON.stringify({ ...payload, bypassCache: true }),
    });
    const events3 = parseSseEvents(await res3.text());
    expect(events3.at(-1)).toMatchObject({ type: "done", cached: false });
    expect(ollamaGenerateHits).toBe(2);
  });

  it("propagates client disconnect abort upstream to Ollama immediately", async () => {
    holdStreamOpen = true;
    const controller = new AbortController();

    const res = await fetch(`${bridgeUrl}/api/translate`, {
      method: "POST",
      headers: {
        Origin: MOZ_ORIGIN,
        "Content-Type": "application/json",
        "X-Bridge-Token": TEST_TOKEN,
      },
      body: JSON.stringify({
        text: "Abort test text",
        model: "translategemma:4b",
        sourceLang: "en",
        targetLang: "tr",
      }),
      signal: controller.signal,
    });

    const reader = res.body!.getReader();
    await reader.read(); // Read first event/chunk
    controller.abort();
    await reader.cancel().catch(() => {});

    const race = await Promise.race([
      ollamaAbortedPromise.then(() => "aborted"),
      new Promise<string>((resolve) => setTimeout(() => resolve("timeout"), 1500)),
    ]);
    expect(race).toBe("aborted");
  });
});
