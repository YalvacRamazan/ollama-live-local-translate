import { describe, expect, it, vi } from "vitest";
import { OllamaClient } from "../src/ollama-client.js";

function streamFromChunks(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

describe("OllamaClient", () => {
  it("lists models with auto-detected profiles and caches allowlist until forceRefresh", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () =>
      new Response(
        JSON.stringify({
          models: [
            { name: "translategemma:4b", size: 3300, modified_at: "2026-12-01T00:00:00Z" },
            { name: "ali6parmak/hy-mt1.5:1.8b", size: 1200, modified_at: "2026-12-02T00:00:00Z" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const client = new OllamaClient("http://127.0.0.1:11434", "5m", fetchMock);
    const models = await client.listModels();

    expect(models).toEqual([
      {
        name: "translategemma:4b",
        size: 3300,
        modifiedAt: "2026-12-01T00:00:00Z",
        detectedProfile: "translategemma",
      },
      {
        name: "ali6parmak/hy-mt1.5:1.8b",
        size: 1200,
        modifiedAt: "2026-12-02T00:00:00Z",
        detectedProfile: "tencent-hymt",
      },
    ]);

    expect(await client.hasModel("translategemma:4b")).toBe(true);
    expect(await client.hasModel("unknown:1b")).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await client.listModels({ forceRefresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("decodes NDJSON lines split mid-line and mid-UTF-8 Turkish bytes cleanly", async () => {
    const line1 = `${JSON.stringify({ response: "şaşırtıcı ", done: false })}\n`;
    const line2 = `${JSON.stringify({ response: "ğüöİç mimari", done: false })}\n`;
    const line3 = `${JSON.stringify({ response: "", done: true })}\n`;

    const fullBytes = Buffer.from(line1 + line2 + line3, "utf8");
    // Deliberately slice in tiny 7-byte chunks to split multi-byte UTF-8 sequences and JSON lines
    const tinyChunks: Uint8Array[] = [];
    for (let i = 0; i < fullBytes.length; i += 7) {
      tinyChunks.push(fullBytes.subarray(i, i + 7));
    }

    let capturedBody: Record<string, unknown> | undefined;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(streamFromChunks(tinyChunks), {
        status: 200,
        headers: { "Content-Type": "application/x-ndjson" },
      });
    });

    const client = new OllamaClient("http://127.0.0.1:11434", "5m", fetchMock);
    const tokens: string[] = [];
    const controller = new AbortController();

    const result = await client.streamGenerate(
      { model: "translategemma:4b", prompt: "PROMPT", signal: controller.signal },
      (token) => tokens.push(token),
    );

    expect(tokens).toEqual(["şaşırtıcı ", "ğüöİç mimari"]);
    expect(result.fullText).toBe("şaşırtıcı ğüöİç mimari");
    expect(capturedBody).toEqual({
      model: "translategemma:4b",
      prompt: "PROMPT",
      stream: true,
      keep_alive: "5m",
      options: { temperature: 0.1 },
    });
  });

  it("propagates AbortSignal cancellation cleanly", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    const client = new OllamaClient("http://127.0.0.1:11434", "5m", fetchMock);
    const promise = client.streamGenerate(
      { model: "translategemma:4b", prompt: "PROMPT", signal: controller.signal },
      () => {},
    );
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
  });

  it("rejects truncated NDJSON stream that reaches EOF without done:true", async () => {
    const truncated = Buffer.from(`${JSON.stringify({ response: "Yarım ", done: false })}\n`, "utf8");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(streamFromChunks([truncated]), {
        status: 200,
        headers: { "Content-Type": "application/x-ndjson" },
      }),
    );

    const client = new OllamaClient("http://127.0.0.1:11434", "5m", fetchMock);
    const controller = new AbortController();

    await expect(
      client.streamGenerate(
        { model: "translategemma:4b", prompt: "PROMPT", signal: controller.signal },
        () => {},
      ),
    ).rejects.toMatchObject({
      name: "OllamaError",
      code: "OLLAMA_STREAM_TRUNCATED",
    });
  });

  it("aborts and rejects when streamed output exceeds MAX_OUTPUT_CHARS", async () => {
    const bigToken = "a".repeat(20_000);
    const chunks = [
      Buffer.from(`${JSON.stringify({ response: bigToken, done: false })}\n`, "utf8"),
      Buffer.from(`${JSON.stringify({ response: bigToken, done: false })}\n`, "utf8"),
      Buffer.from(`${JSON.stringify({ response: bigToken, done: false })}\n`, "utf8"),
      Buffer.from(`${JSON.stringify({ response: "", done: true })}\n`, "utf8"),
    ];
    let canceled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (const ch of chunks) c.enqueue(ch);
        c.close();
      },
      cancel() {
        canceled = true;
      },
    });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "application/x-ndjson" },
      }),
    );

    const client = new OllamaClient("http://127.0.0.1:11434", "5m", fetchMock);
    await expect(
      client.streamGenerate(
        { model: "translategemma:4b", prompt: "PROMPT", signal: new AbortController().signal },
        () => {},
      ),
    ).rejects.toMatchObject({
      name: "OllamaError",
      code: "OLLAMA_OUTPUT_LIMIT_EXCEEDED",
    });
    expect(canceled).toBe(true);
  });
});
