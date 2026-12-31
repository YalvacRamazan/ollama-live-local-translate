import {
  DEFAULT_TEMPERATURE,
  detectProfileFromModelName,
  MAX_OUTPUT_CHARS,
  type ModelInfo,
} from "@ollama-live-translate/shared";

interface OllamaTagsPayload {
  models?: Array<{
    name?: string;
    size?: number;
    modified_at?: string;
  }>;
}

interface OllamaGenerateChunk {
  response?: string;
  done?: boolean;
  error?: string;
}

const MODEL_ALLOWLIST_TTL_MS = 10_000;

export class OllamaError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "OllamaError";
    this.code = code;
  }
}

export class OllamaClient {
  private cachedModels: ModelInfo[] | null = null;
  private cachedModelNames = new Set<string>();
  private cachedModelsAt = 0;

  constructor(
    private readonly baseUrl: string,
    private readonly keepAlive: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async checkHealth(signal?: AbortSignal): Promise<boolean> {
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/tags`, {
        method: "GET",
        signal,
      });
      await response.body?.cancel().catch(() => {});
      return response.ok;
    } catch {
      return false;
    }
  }

  async listModels(options?: {
    forceRefresh?: boolean;
    signal?: AbortSignal;
  }): Promise<ModelInfo[]> {
    const now = Date.now();
    if (
      !options?.forceRefresh &&
      this.cachedModels !== null &&
      now - this.cachedModelsAt < MODEL_ALLOWLIST_TTL_MS
    ) {
      return this.cachedModels;
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/api/tags`, {
        method: "GET",
        signal: options?.signal,
      });
    } catch (err) {
      if ((err as Error).name === "AbortError") throw err;
      throw new OllamaError("OLLAMA_UNREACHABLE", "Ollama servisine erişilemedi.");
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new OllamaError("OLLAMA_HTTP_ERROR", `Ollama model listesi alınamadı (HTTP ${response.status}).`);
    }

    const payload = (await response.json()) as OllamaTagsPayload;
    const rawModels = Array.isArray(payload.models) ? payload.models : [];

    const models: ModelInfo[] = rawModels
      .filter((item): item is { name: string; size?: number; modified_at?: string } =>
        typeof item?.name === "string" && item.name.length > 0,
      )
      .map((item) => ({
        name: item.name,
        size: typeof item.size === "number" ? item.size : 0,
        modifiedAt: typeof item.modified_at === "string" ? item.modified_at : "",
        detectedProfile: detectProfileFromModelName(item.name),
      }));

    this.cachedModels = models;
    this.cachedModelNames = new Set(models.map((m) => m.name));
    this.cachedModelsAt = now;
    return models;
  }

  async hasModel(modelName: string, signal?: AbortSignal): Promise<boolean> {
    await this.listModels({ signal });
    return this.cachedModelNames.has(modelName);
  }

  async streamGenerate(
    params: {
      model: string;
      prompt: string;
      raw?: boolean;
      think?: boolean;
      stop?: string[];
      signal: AbortSignal;
    },
    onToken: (token: string) => void,
  ): Promise<{ fullText: string; durationMs: number }> {
    const startedAt = Date.now();
    let response: Response;

    const options: Record<string, unknown> = {
      temperature: DEFAULT_TEMPERATURE,
    };
    if (params.stop && params.stop.length > 0) {
      options.stop = params.stop;
    }

    const requestBody: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
      stream: true,
      keep_alive: this.keepAlive,
      options,
    };
    if (params.raw === true) {
      requestBody.raw = true;
    }
    if (params.think !== undefined) {
      requestBody.think = params.think;
    }

    try {
      response = await this.fetchImpl(`${this.baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        signal: params.signal,
      });
    } catch (err) {
      if ((err as Error).name === "AbortError") throw err;
      throw new OllamaError("OLLAMA_UNREACHABLE", "Ollama servisine erişilemedi.");
    }

    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => {});
      throw new OllamaError("OLLAMA_HTTP_ERROR", `Ollama çeviri isteği başarısız oldu (HTTP ${response.status}).`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";
    let sawDone = false;
    let streamCompleted = false;

    const processLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const parsed = JSON.parse(trimmed) as OllamaGenerateChunk;
      if (parsed.error) {
        throw new OllamaError("OLLAMA_MODEL_ERROR", parsed.error);
      }
      if (typeof parsed.response === "string" && parsed.response.length > 0) {
        if (fullText.length + parsed.response.length > MAX_OUTPUT_CHARS) {
          throw new OllamaError(
            "OLLAMA_OUTPUT_LIMIT_EXCEEDED",
            `Çeviri çıktısı güvenlik sınırını (${MAX_OUTPUT_CHARS} karakter) aştı.`,
          );
        }
        fullText += parsed.response;
        onToken(parsed.response);
      }
      if (parsed.done === true) {
        sawDone = true;
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          streamCompleted = true;
          buffer += decoder.decode();
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        let newlineIdx = buffer.indexOf("\n");
        while (newlineIdx !== -1) {
          const line = buffer.slice(0, newlineIdx);
          buffer = buffer.slice(newlineIdx + 1);
          processLine(line);
          newlineIdx = buffer.indexOf("\n");
        }
      }

      if (buffer.trim().length > 0) {
        processLine(buffer);
      }

      if (!sawDone && !params.signal.aborted) {
        throw new OllamaError("OLLAMA_STREAM_TRUNCATED", "Ollama akışı tamamlanmadan kesildi.");
      }
    } finally {
      if (!streamCompleted) {
        await reader.cancel().catch(() => {});
      }
      reader.releaseLock();
    }

    return {
      fullText,
      durationMs: Date.now() - startedAt,
    };
  }
}
