import type {
  ExtensionSettings,
  HealthResponse,
  ModelsResponse,
  SseEvent,
  TranslateRequest,
} from "@ollama-live-translate/shared";
import { consumeSseStream } from "./sse-reader.js";

const ALLOWED_LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const META_TIMEOUT_MS = 5000;

export class BridgeClientError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "BridgeClientError";
    this.code = code;
  }
}

export function assertLoopbackBridgeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BridgeClientError(
      "INVALID_BRIDGE_URL",
      "Geçersiz köprü URL'si. Yalnızca yerel http://127.0.0.1 veya http://localhost adreslerine izin verilir.",
    );
  }

  if (parsed.protocol !== "http:" || !ALLOWED_LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new BridgeClientError(
      "INVALID_BRIDGE_URL",
      "Güvenlik gereği köprü URL'si yalnızca yerel http://127.0.0.1, http://localhost veya http://[::1] olabilir.",
    );
  }

  return parsed.origin;
}

function mapHttpError(status: number, fallbackMessage?: string): BridgeClientError {
  if (status === 401) {
    return new BridgeClientError(
      "UNAUTHORIZED",
      "Köprü erişim anahtarı (X-Bridge-Token) geçersiz veya eksik. Eklenti ayarlarından kontrol edin.",
    );
  }
  if (status === 403) {
    return new BridgeClientError("FORBIDDEN_ORIGIN", "Köprü bu eklenti kaynağını reddetti.");
  }
  if (status === 413) {
    return new BridgeClientError("PAYLOAD_TOO_LARGE", "Seçili metin izin verilen boyut sınırını aşıyor.");
  }
  if (status === 400) {
    return new BridgeClientError("BAD_REQUEST", fallbackMessage || "Geçersiz çeviri isteği.");
  }
  return new BridgeClientError(
    "BRIDGE_HTTP_ERROR",
    fallbackMessage || `Köprü servisi hata döndürdü (HTTP ${status}).`,
  );
}

export async function fetchHealth(bridgeUrl: string): Promise<HealthResponse> {
  const base = assertLoopbackBridgeUrl(bridgeUrl);
  let response: Response;
  try {
    response = await fetch(`${base}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(META_TIMEOUT_MS),
    });
  } catch {
    throw new BridgeClientError(
      "BRIDGE_UNREACHABLE",
      `Yerel köprü servisine erişilemedi (${base}). Köprü çalışıyor mu?`,
    );
  }

  if (!response.ok) {
    throw mapHttpError(response.status);
  }

  return (await response.json()) as HealthResponse;
}

export async function fetchModels(
  settings: Pick<ExtensionSettings, "bridgeUrl" | "bridgeToken">,
  forceRefresh = false,
): Promise<ModelsResponse> {
  const base = assertLoopbackBridgeUrl(settings.bridgeUrl);
  const query = forceRefresh ? "?refresh=1" : "";

  let response: Response;
  try {
    response = await fetch(`${base}/api/models${query}`, {
      method: "GET",
      headers: {
        "X-Bridge-Token": settings.bridgeToken,
      },
      signal: AbortSignal.timeout(META_TIMEOUT_MS),
    });
  } catch {
    throw new BridgeClientError(
      "BRIDGE_UNREACHABLE",
      `Yerel köprü servisine erişilemedi (${base}). Köprü çalışıyor mu?`,
    );
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw mapHttpError(response.status, body?.message);
  }

  return (await response.json()) as ModelsResponse;
}

export async function streamTranslation(
  settings: Pick<ExtensionSettings, "bridgeUrl" | "bridgeToken">,
  request: TranslateRequest,
  onEvent: (event: SseEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const base = assertLoopbackBridgeUrl(settings.bridgeUrl);
  let response: Response;

  try {
    response = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bridge-Token": settings.bridgeToken,
      },
      body: JSON.stringify(request),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError" || signal.aborted) {
      return;
    }
    throw new BridgeClientError(
      "BRIDGE_UNREACHABLE",
      `Yerel köprü servisine erişilemedi (${base}). Köprünün çalıştığından emin olun.`,
    );
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw mapHttpError(response.status, body?.message);
  }

  let sawTerminal = false;
  await consumeSseStream(
    response,
    (event) => {
      if (event.type === "done" || event.type === "error") {
        sawTerminal = true;
      }
      onEvent(event);
    },
    signal,
  );

  if (!sawTerminal && !signal.aborted) {
    throw new BridgeClientError(
      "BRIDGE_STREAM_TRUNCATED",
      "Köprü bağlantısı çeviri tamamlanmadan kesildi.",
    );
  }
}
