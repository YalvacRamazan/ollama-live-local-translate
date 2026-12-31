import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
  detectProfileFromModelName,
  validateTranslateRequest,
  type HealthResponse,
  type ModelsResponse,
  type SseEvent,
} from "@ollama-live-translate/shared";
import { buildCacheKey, type TranslationCache } from "./cache.js";
import type { BridgeConfig } from "./config.js";
import { OllamaError, type OllamaClient } from "./ollama-client.js";
import { buildOllamaGenerateParams } from "./prompts.js";
import { BodyError, isAllowedHost, isAllowedOrigin, readJsonBody, verifyBridgeToken } from "./security.js";

export interface BridgeServerDeps {
  config: BridgeConfig;
  ollama: OllamaClient;
  cache: TranslationCache;
}

const UPSTREAM_META_TIMEOUT_MS = 5000;

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  origin: string | undefined,
  extraHeaders?: Record<string, string>,
): void {
  if (res.writableEnded || res.destroyed) return;
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  }
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(body));
}

function writeSseEvent(res: ServerResponse, event: SseEvent): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

function getHeaderString(req: IncomingMessage, name: string): string | undefined {
  const val = req.headers[name];
  if (Array.isArray(val)) return val[0];
  return val;
}

function linkTimeoutSignal(parentSignal: AbortSignal, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const ctrl = new AbortController();
  const onParentAbort = () => ctrl.abort();
  if (parentSignal.aborted) {
    ctrl.abort();
  } else {
    parentSignal.addEventListener("abort", onParentAbort, { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  return {
    signal: ctrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      parentSignal.removeEventListener("abort", onParentAbort);
    },
  };
}

export function createBridgeServer(deps: BridgeServerDeps): Server {
  const { config, ollama, cache } = deps;

  return createServer((req, res) => {
    void handleRequest(req, res, { config, ollama, cache }).catch((err) => {
      console.error("[ollama-live-translate-bridge] Unhandled request error:", err);
      if (!res.headersSent && !res.destroyed) {
        sendJson(res, 500, { code: "INTERNAL_ERROR", message: "Sunucu hatası oluştu." }, undefined);
      } else if (!res.writableEnded && !res.destroyed) {
        res.destroy();
      }
    });
  });
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  deps: BridgeServerDeps,
): Promise<void> {
  const { config, ollama, cache } = deps;
  const host = getHeaderString(req, "host");
  if (!isAllowedHost(host)) {
    sendJson(res, 403, { code: "FORBIDDEN_HOST", message: "Host header is not allowed." }, undefined);
    return;
  }

  const origin = getHeaderString(req, "origin");

  if (!isAllowedOrigin(origin)) {
    sendJson(res, 403, { code: "FORBIDDEN_ORIGIN", message: "Origin is not allowed." }, undefined);
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(req.url ?? "/", "http://127.0.0.1");
  } catch {
    sendJson(res, 400, { code: "INVALID_URL", message: "Geçersiz istek adresi." }, origin);
    return;
  }

  const method = req.method ?? "GET";
  const pathname = parsedUrl.pathname;

  if (method === "OPTIONS") {
    const headers: Record<string, string> = {
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Bridge-Token",
      "Access-Control-Max-Age": "600",
    };
    if (origin) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Vary"] = "Origin";
    }
    res.writeHead(204, headers);
    res.end();
    return;
  }

  const reqController = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      reqController.abort();
    }
  };
  res.on("close", onClose);

  try {
    if (method === "GET" && pathname === "/health") {
      const { signal, cleanup } = linkTimeoutSignal(reqController.signal, 3000);
      try {
        const ollamaReachable = await ollama.checkHealth(signal);
        const payload: HealthResponse = { ok: true, ollamaReachable };
        sendJson(res, 200, payload, origin);
      } finally {
        cleanup();
      }
      return;
    }

    const providedToken = getHeaderString(req, "x-bridge-token");
    if (!verifyBridgeToken(providedToken, config.token)) {
      sendJson(
        res,
        401,
        { code: "UNAUTHORIZED", message: "Geçersiz veya eksik X-Bridge-Token." },
        origin,
      );
      return;
    }

    if (method === "GET" && pathname === "/api/models") {
      const forceRefresh = parsedUrl.searchParams.get("refresh") === "1";
      const { signal, cleanup } = linkTimeoutSignal(reqController.signal, UPSTREAM_META_TIMEOUT_MS);
      try {
        const models = await ollama.listModels({ forceRefresh, signal });
        const payload: ModelsResponse = { models };
        sendJson(res, 200, payload, origin);
      } catch (err) {
        if (reqController.signal.aborted) return;
        const code = err instanceof OllamaError ? err.code : "OLLAMA_ERROR";
        const message = err instanceof Error ? err.message : "Model listesi alınamadı.";
        sendJson(res, 502, { code, message }, origin);
      } finally {
        cleanup();
      }
      return;
    }

    if (method === "POST" && pathname === "/api/translate") {
      let rawBody: unknown;
      try {
        rawBody = await readJsonBody(req);
      } catch (err) {
        if (err instanceof BodyError) {
          const extraHeaders = err.statusCode === 413 ? { Connection: "close" } : undefined;
          sendJson(
            res,
            err.statusCode,
            { code: err.code, message: err.message },
            origin,
            extraHeaders,
          );
          return;
        }
        sendJson(res, 400, { code: "BAD_REQUEST", message: "İstek gövdesi okunamadı." }, origin);
        return;
      }

      const validated = validateTranslateRequest(rawBody);
      if (!validated.ok) {
        sendJson(res, 400, { code: validated.code, message: validated.message }, origin);
        return;
      }

      const translateReq = validated.value;

      let modelInstalled = false;
      const { signal: metaSignal, cleanup: cleanupMeta } = linkTimeoutSignal(
        reqController.signal,
        UPSTREAM_META_TIMEOUT_MS,
      );
      try {
        modelInstalled = await ollama.hasModel(translateReq.model, metaSignal);
      } catch (err) {
        if (reqController.signal.aborted || res.destroyed) return;
        const code = err instanceof OllamaError ? err.code : "OLLAMA_UNREACHABLE";
        const message = err instanceof Error ? err.message : "Ollama servisine erişilemedi.";
        sendJson(res, 502, { code, message }, origin);
        return;
      } finally {
        cleanupMeta();
      }

      if (reqController.signal.aborted || res.destroyed) {
        return;
      }

      if (!modelInstalled) {
        sendJson(
          res,
          400,
          {
            code: "MODEL_NOT_FOUND",
            message: `Model Ollama üzerinde bulunamadı: ${translateReq.model}`,
          },
          origin,
        );
        return;
      }

      const resolvedProfile =
        translateReq.profile === "auto"
          ? detectProfileFromModelName(translateReq.model)
          : translateReq.profile;

      const sseHeaders: Record<string, string> = {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Content-Type-Options": "nosniff",
      };
      if (origin) {
        sseHeaders["Access-Control-Allow-Origin"] = origin;
        sseHeaders["Vary"] = "Origin";
      }
      res.writeHead(200, sseHeaders);
      res.flushHeaders();

      const cacheKey = buildCacheKey({
        model: translateReq.model,
        profile: resolvedProfile,
        sourceLang: translateReq.sourceLang,
        targetLang: translateReq.targetLang,
        text: translateReq.text,
      });

      if (!translateReq.bypassCache) {
        const cached = cache.get(cacheKey);
        if (cached !== undefined) {
          writeSseEvent(res, { type: "token", text: cached });
          writeSseEvent(res, {
            type: "done",
            cached: true,
            durationMs: 0,
            model: translateReq.model,
            profile: resolvedProfile,
          });
          res.end();
          return;
        }
      }

      try {
        writeSseEvent(res, { type: "status", phase: "loading" });

        const generateSpec = buildOllamaGenerateParams({
          text: translateReq.text,
          profile: resolvedProfile,
          sourceLang: translateReq.sourceLang,
          targetLang: translateReq.targetLang,
        });

        const { fullText, durationMs } = await ollama.streamGenerate(
          {
            model: translateReq.model,
            prompt: generateSpec.prompt,
            raw: generateSpec.raw,
            think: generateSpec.think,
            stop: generateSpec.stop,
            signal: reqController.signal,
          },
          (token) => {
            writeSseEvent(res, { type: "token", text: token });
          },
        );

        if (!reqController.signal.aborted && fullText.trim().length > 0) {
          cache.set(cacheKey, fullText);
        }

        if (!reqController.signal.aborted) {
          writeSseEvent(res, {
            type: "done",
            cached: false,
            durationMs,
            model: translateReq.model,
            profile: resolvedProfile,
          });
        }
      } catch (err) {
        if (!reqController.signal.aborted && !res.writableEnded && !res.destroyed) {
          const code = err instanceof OllamaError ? err.code : "TRANSLATION_FAILED";
          const message = err instanceof Error ? err.message : "Çeviri sırasında hata oluştu.";
          writeSseEvent(res, { type: "error", code, message });
        }
      } finally {
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
      }
      return;
    }

    sendJson(res, 404, { code: "NOT_FOUND", message: "Endpoint bulunamadı." }, origin);
  } finally {
    res.off("close", onClose);
  }
}
