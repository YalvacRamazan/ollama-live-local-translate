import { describe, expect, it, vi } from "vitest";
import { createPortSession } from "../src/content/port-session.js";
import type { BrowserPort } from "../src/shared/browser-api.js";

function createFakePort(): {
  port: BrowserPort;
  emitMessage: (msg: unknown) => void;
  emitDisconnect: () => void;
} {
  let msgListeners: Array<(m: unknown) => void> = [];
  let disconnectListeners: Array<() => void> = [];

  const port: BrowserPort = {
    name: "ollama-translate-stream",
    postMessage: vi.fn(),
    disconnect: vi.fn(),
    onMessage: {
      addListener: (cb) => msgListeners.push(cb),
      removeListener: (cb) => {
        msgListeners = msgListeners.filter((l) => l !== cb);
      },
    },
    onDisconnect: {
      addListener: (cb) => disconnectListeners.push(cb),
      removeListener: (cb) => {
        disconnectListeners = disconnectListeners.filter((l) => l !== cb);
      },
    },
  };

  return {
    port,
    emitMessage: (msg) => msgListeners.forEach((cb) => cb(msg)),
    emitDisconnect: () => disconnectListeners.forEach((cb) => cb()),
  };
}

describe("createPortSession (I4 disconnect recovery)", () => {
  it("notifies in-flight streams on unexpected port disconnect and lazily reconnects on subsequent sends", () => {
    const first = createFakePort();
    const second = createFakePort();
    const connectFn = vi
      .fn<() => BrowserPort>()
      .mockReturnValueOnce(first.port)
      .mockReturnValueOnce(second.port);

    const onDisconnectError = vi.fn();
    const onMessage = vi.fn();

    const session = createPortSession({
      connect: connectFn,
      onMessage,
      onUnexpectedDisconnect: onDisconnectError,
    });

    session.send({
      action: "translate",
      requestId: "req-1",
      text: "Hello",
      slot: "primary",
    });
    expect(connectFn).toHaveBeenCalledTimes(1);
    expect(first.port.postMessage).toHaveBeenCalledTimes(1);

    // Unexpected background suspension/disconnect while req-1 is still in-flight
    first.emitDisconnect();
    expect(onDisconnectError).toHaveBeenCalledWith(["req-1"]);

    // Subsequent Compare / Regenerate lazily opens a fresh port
    session.send({
      action: "translate",
      requestId: "req-2",
      text: "Hello",
      slot: "secondary",
    });
    expect(connectFn).toHaveBeenCalledTimes(2);
    expect(second.port.postMessage).toHaveBeenCalledTimes(1);
  });
});
