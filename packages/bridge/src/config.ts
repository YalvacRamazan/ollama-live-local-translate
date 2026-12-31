import { randomBytes } from "node:crypto";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  DEFAULT_BRIDGE_HOST,
  DEFAULT_BRIDGE_PORT,
  DEFAULT_KEEP_ALIVE,
  DEFAULT_OLLAMA_URL,
} from "@ollama-live-translate/shared";

export interface BridgeConfig {
  host: string;
  port: number;
  ollamaBaseUrl: string;
  ollamaKeepAlive: string;
  token: string;
  tokenSource: "env" | "file" | "generated";
  tokenFilePath: string;
}

function parsePort(raw: string | undefined): number {
  if (!raw) return DEFAULT_BRIDGE_PORT;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid BRIDGE_PORT value: ${raw}`);
  }
  return parsed;
}

export async function loadBridgeConfig(
  env: NodeJS.ProcessEnv = process.env,
  tokenFilePath: string = resolve(process.cwd(), ".bridge-token"),
): Promise<BridgeConfig> {
  const host = (env.BRIDGE_HOST ?? DEFAULT_BRIDGE_HOST).trim() || DEFAULT_BRIDGE_HOST;
  const port = parsePort(env.BRIDGE_PORT);
  const rawOllamaUrl = (env.OLLAMA_BASE_URL ?? DEFAULT_OLLAMA_URL).trim() || DEFAULT_OLLAMA_URL;
  const ollamaBaseUrl = rawOllamaUrl.replace(/\/+$/, "");
  const ollamaKeepAlive = (env.OLLAMA_KEEP_ALIVE ?? DEFAULT_KEEP_ALIVE).trim() || DEFAULT_KEEP_ALIVE;

  const envToken = env.BRIDGE_TOKEN?.trim();
  if (envToken) {
    return {
      host,
      port,
      ollamaBaseUrl,
      ollamaKeepAlive,
      token: envToken,
      tokenSource: "env",
      tokenFilePath,
    };
  }

  try {
    const existing = (await readFile(tokenFilePath, "utf8")).trim();
    if (existing.length > 0) {
      return {
        host,
        port,
        ollamaBaseUrl,
        ollamaKeepAlive,
        token: existing,
        tokenSource: "file",
        tokenFilePath,
      };
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") {
      throw err;
    }
  }

  const generated = randomBytes(32).toString("hex");
  await writeFile(tokenFilePath, `${generated}\n`, { encoding: "utf8", mode: 0o600 });
  await chmod(tokenFilePath, 0o600);

  return {
    host,
    port,
    ollamaBaseUrl,
    ollamaKeepAlive,
    token: generated,
    tokenSource: "generated",
    tokenFilePath,
  };
}
