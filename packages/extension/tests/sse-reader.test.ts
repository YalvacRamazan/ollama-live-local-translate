import { describe, expect, it } from "vitest";
import type { SseEvent } from "@ollama-live-translate/shared";
import { consumeSseStream } from "../src/background/sse-reader.js";

function streamFromChunks(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(c);
      }
      controller.close();
    },
  });
}

describe("consumeSseStream", () => {
  it("parses SSE events split across arbitrary UTF-8 byte boundaries without corruption", async () => {
    const raw =
      `:keepalive\n\n` +
      `data: ${JSON.stringify({ type: "status", phase: "loading" })}\n\n` +
      `data: ${JSON.stringify({ type: "token", text: "şğüöİç " })}\n\n` +
      `data: ${JSON.stringify({ type: "token", text: "çeviri" })}\n\n` +
      `data: ${JSON.stringify({ type: "done", cached: false, durationMs: 120, model: "translategemma:4b", profile: "translategemma" })}\n\n`;

    const bytes = Buffer.from(raw, "utf8");
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < bytes.length; i += 5) {
      chunks.push(bytes.subarray(i, i + 5));
    }

    const response = new Response(streamFromChunks(chunks), {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });

    const received: SseEvent[] = [];
    const controller = new AbortController();
    await consumeSseStream(response, (ev) => received.push(ev), controller.signal);

    expect(received).toEqual([
      { type: "status", phase: "loading" },
      { type: "token", text: "şğüöİç " },
      { type: "token", text: "çeviri" },
      {
        type: "done",
        cached: false,
        durationMs: 120,
        model: "translategemma:4b",
        profile: "translategemma",
      },
    ]);
  });

  it("stops immediately when AbortSignal is aborted", async () => {
    const controller = new AbortController();
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        streamController.enqueue(
          Buffer.from(`data: ${JSON.stringify({ type: "token", text: "bir" })}\n\n`, "utf8"),
        );
      },
    });
    const response = new Response(stream, { status: 200 });
    const received: SseEvent[] = [];

    await consumeSseStream(
      response,
      (ev) => {
        received.push(ev);
        controller.abort();
      },
      controller.signal,
    );

    expect(received).toEqual([{ type: "token", text: "bir" }]);
  });
});
