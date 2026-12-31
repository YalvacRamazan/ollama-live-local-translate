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
import { buildTranslationPrompt } from "./prompts.js";
import { BodyError, isAllowedOrigin, readJsonBody, verifyBridgeToken } from "./security.js";

export interface BridgeServerDeps {
  config: BridgeConfig;
  ollama: OllamaClient;
  cache: TranslationCache;
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  origin: string | undefined,
): void {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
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

export function createBridgeServer(deps: BridgeServerDeps): Server {
  const { config, ollama, cache } = deps;

  return createServer(async (req, res) => {
    const origin = getHeaderString(req, "origin");

    if (!isAllowedOrigin(origin)) {
      sendJson(res, 403, { code: "FORBIDDEN_ORIGIN", message: "Origin is not allowed." }, undefined);
      return;
    }

    const method = req.method ?? "GET";
    const parsedUrl = new URL(req.url ?? "/", "http://127.0.0.1");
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

    if (method === "GET" && pathname === "/health") {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      try {
        const ollamaReachable = await ollama.checkHealth(controller.signal);
        const payload: HealthResponse = { ok: true, ollamaReachable };
        sendJson(res, 200, payload, origin);
      } finally {
        clearTimeout(timeout);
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
      try {
        const models = await ollama.listModels({ forceRefresh });
        const payload: ModelsResponse = { models };
        sendJson(res, 200, payload, origin);
      } catch (err) {
        const code = err instanceof OllamaError ? err.code : "OLLAMA_ERROR";
        const message = err instanceof Error ? err.message : "Model listesi alınamadı.";
        sendJson(res, 502, { code, message }, origin);
      }
      return;
    }

    if (method === "POST" && pathname === "/api/translate") {
      let rawBody: unknown;
      try {
        rawBody = await readJsonBody(req);
      } catch (err) {
        if (err instanceof BodyError) {
          sendJson(res, err.statusCode, { code: err.code, message: err.message }, origin);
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
      try {
        modelInstalled = await ollama.hasModel(translateReq.model);
      } catch (err) {
        const code = err instanceof OllamaError ? err.code : "OLLAMA_UNREACHABLE";
        const message = err instanceof Error ? err.message : "Ollama servisine erişilemedi.";
        sendJson(res, 502, { code, message }, origin);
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

      const controller = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) {
          controller.abort();
        }
      };
      res.on("close", onClose);

      try {
        writeSseEvent(res, { type: "status", phase: "loading" });

        const prompt = buildTranslationPrompt({
          text: translateReq.text,
          profile: resolvedProfile,
          sourceLang: translateReq.sourceLang,
          targetLang: translateReq.targetLang,
        });

        const { fullText, durationMs } = await ollama.streamGenerate(
          {
            model: translateReq.model,
            prompt,
            signal: controller.signal,
          },
          (token) => {
            writeSseEvent(res, { type: "token", text: token });
          },
        );

        if (!controller.signal.aborted && fullText.trim().length > 0) {
          cache.set(cacheKey, fullText);
        }

        if (!controller.signal.aborted) {
          writeSseEvent(res, {
            type: "done",
            cached: false,
            durationMs,
            model: translateReq.model,
            profile: resolvedProfile,
          });
        }
      } catch (err) {
        if (!controller.signal.aborted && !res.writableEnded && !res.destroyed) {
          const code = err instanceof OllamaError ? err.code : "TRANSLATION_FAILED";
          const message = err instanceof Error ? err.message : "Çeviri sırasında hata oluştu.";
          writeSseEvent(res, { type: "error", code, message });
        }
      } finally {
        res.off("close", onClose);
        if (!res.writableEnded) {
          res.end();
        }
      }
      return;
    }

    sendJson(res, 404, { code: "NOT_FOUND", message: "Endpoint bulunamadı." }, origin);
  });
}
