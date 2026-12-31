import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { loadBridgeConfig } from "../src/config.js";
import { BodyError, isAllowedHost, isAllowedOrigin, readJsonBody, verifyBridgeToken } from "../src/security.js";

function fakeRequest(chunks: Array<string | Buffer>): IncomingMessage {
  return Readable.from(chunks) as unknown as IncomingMessage;
}

describe("isAllowedOrigin", () => {
  it("allows valid moz-extension origins and absent origin", () => {
    expect(isAllowedOrigin("moz-extension://1234abcd-5678-ef90-1234-567890abcdef")).toBe(true);
    expect(isAllowedOrigin(undefined)).toBe(true);
  });

  it("rejects web origins, chrome-extension origins, and malformed origins", () => {
    expect(isAllowedOrigin("https://evil.example")).toBe(false);
    expect(isAllowedOrigin("http://localhost:3000")).toBe(false);
    expect(isAllowedOrigin("http://127.0.0.1:8787")).toBe(false);
    expect(isAllowedOrigin("chrome-extension://abcdefghijklmnop")).toBe(false);
    expect(isAllowedOrigin("moz-extension://bad/path")).toBe(false);
    expect(isAllowedOrigin("moz-extension://")).toBe(false);
  });
});

describe("isAllowedHost", () => {
  it("allows loopback Host headers with optional port and rejects external hosts", () => {
    expect(isAllowedHost("127.0.0.1:8787")).toBe(true);
    expect(isAllowedHost("127.0.0.1")).toBe(true);
    expect(isAllowedHost("localhost:8787")).toBe(true);
    expect(isAllowedHost("[::1]:8787")).toBe(true);
    expect(isAllowedHost("evil.example")).toBe(false);
    expect(isAllowedHost("evil.example:8787")).toBe(false);
    expect(isAllowedHost("127.0.0.1.evil.example")).toBe(false);
    expect(isAllowedHost(undefined)).toBe(false);
  });
});

describe("verifyBridgeToken", () => {
  it("matches identical tokens and rejects mismatches safely", () => {
    const expected = "a".repeat(64);
    expect(verifyBridgeToken(expected, expected)).toBe(true);
    expect(verifyBridgeToken("b".repeat(64), expected)).toBe(false);
    expect(verifyBridgeToken("short", expected)).toBe(false);
    expect(verifyBridgeToken(undefined, expected)).toBe(false);
    expect(verifyBridgeToken("", expected)).toBe(false);
  });
});

describe("readJsonBody", () => {
  it("parses valid JSON within size limit", async () => {
    const req = fakeRequest([JSON.stringify({ text: "hello" })]);
    await expect(readJsonBody(req, 1024)).resolves.toEqual({ text: "hello" });
  });

  it("rejects payloads exceeding 32 KB with statusCode 413", async () => {
    const req = fakeRequest(["x".repeat(32769)]);
    await expect(readJsonBody(req)).rejects.toMatchObject({
      name: "BodyError",
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
    } satisfies Partial<BodyError>);
  });

  it("rejects malformed JSON with statusCode 400", async () => {
    const req = fakeRequest(["{not-valid-json"]);
    await expect(readJsonBody(req)).rejects.toMatchObject({
      name: "BodyError",
      statusCode: 400,
      code: "INVALID_JSON",
    });
  });
});

describe("loadBridgeConfig", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it("generates a 0o600 token file when BRIDGE_TOKEN is unset and reuses it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ollama-bridge-test-"));
    tempDirs.push(dir);
    const tokenPath = join(dir, ".bridge-token");

    const first = await loadBridgeConfig({}, tokenPath);
    expect(first.host).toBe("127.0.0.1");
    expect(first.port).toBe(8787);
    expect(first.ollamaBaseUrl).toBe("http://127.0.0.1:11434");
    expect(first.ollamaKeepAlive).toBe("5m");
    expect(first.token).toMatch(/^[a-f0-9]{64}$/);
    expect(first.tokenSource).toBe("generated");

    const fileStat = await stat(tokenPath);
    expect(fileStat.mode & 0o777).toBe(0o600);

    const second = await loadBridgeConfig({}, tokenPath);
    expect(second.token).toBe(first.token);
    expect(second.tokenSource).toBe("file");
  });

  it("prefers BRIDGE_TOKEN env override over file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ollama-bridge-test-"));
    tempDirs.push(dir);
    const tokenPath = join(dir, ".bridge-token");

    const cfg = await loadBridgeConfig(
      {
        BRIDGE_TOKEN: "custom-secret-token",
        BRIDGE_PORT: "9090",
        OLLAMA_BASE_URL: "http://ollama:11434/",
      },
      tokenPath,
    );
    expect(cfg.token).toBe("custom-secret-token");
    expect(cfg.tokenSource).toBe("env");
    expect(cfg.port).toBe(9090);
    expect(cfg.ollamaBaseUrl).toBe("http://ollama:11434");
  });
});
