import type {
  ExtensionSettings,
  HealthResponse,
  ModelsResponse,
  SseEvent,
  TranslateRequest,
} from "@ollama-live-translate/shared";
import { consumeSseStream } from "./sse-reader.js";

export class BridgeClientError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "BridgeClientError";
    this.code = code;
  }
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
  const base = bridgeUrl.replace(/\/+$/, "");
  let response: Response;
  try {
    response = await fetch(`${base}/health`, { method: "GET" });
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
  const base = settings.bridgeUrl.replace(/\/+$/, "");
  const query = forceRefresh ? "?refresh=1" : "";

  let response: Response;
  try {
    response = await fetch(`${base}/api/models${query}`, {
      method: "GET",
      headers: {
        "X-Bridge-Token": settings.bridgeToken,
      },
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
  const base = settings.bridgeUrl.replace(/\/+$/, "");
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

  await consumeSseStream(response, onEvent, signal);
}
