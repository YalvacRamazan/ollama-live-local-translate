import type { StreamPortMessage, StreamPortRequest } from "@ollama-live-translate/shared";
import type { BrowserPort } from "../shared/browser-api.js";

export interface PortSessionOptions {
  connect: () => BrowserPort;
  onMessage: (message: StreamPortMessage) => void;
  onUnexpectedDisconnect: (inFlightRequestIds: string[]) => void;
}

export interface PortSession {
  send(request: StreamPortRequest): void;
  close(): void;
}

export function createPortSession(options: PortSessionOptions): PortSession {
  let port: BrowserPort | null = null;
  let intentionalClose = false;
  const inFlight = new Set<string>();

  const ensurePort = (): BrowserPort => {
    if (port) return port;
    intentionalClose = false;
    const nextPort = options.connect();
    port = nextPort;

    nextPort.onMessage.addListener((rawMsg) => {
      if (port !== nextPort) return;
      const msg = rawMsg as StreamPortMessage;
      if (!msg || typeof msg !== "object") return;
      if (msg.event.type === "done" || msg.event.type === "error") {
        inFlight.delete(msg.requestId);
      }
      options.onMessage(msg);
    });

    nextPort.onDisconnect.addListener(() => {
      if (port !== nextPort) return;
      port = null;
      if (!intentionalClose && inFlight.size > 0) {
        const orphaned = [...inFlight];
        inFlight.clear();
        options.onUnexpectedDisconnect(orphaned);
      } else {
        inFlight.clear();
      }
    });

    return nextPort;
  };

  return {
    send(request: StreamPortRequest) {
      if (request.action === "cancel") {
        inFlight.delete(request.requestId);
        if (port) {
          try {
            port.postMessage(request);
          } catch {
            // Port already closed
          }
        }
        return;
      }

      inFlight.add(request.requestId);
      const activePort = ensurePort();
      activePort.postMessage(request);
    },

    close() {
      intentionalClose = true;
      inFlight.clear();
      if (port) {
        const closing = port;
        port = null;
        try {
          closing.disconnect();
        } catch {
          // Ignore already disconnected port
        }
      }
    },
  };
}
