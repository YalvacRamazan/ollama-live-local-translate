import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { MAX_BODY_BYTES } from "@ollama-live-translate/shared";

const MOZ_EXTENSION_ORIGIN_RE = /^moz-extension:\/\/[a-f0-9-]+$/i;
const ALLOWED_HOST_RE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;

export class BodyError extends Error {
  readonly statusCode: 400 | 413;
  readonly code: "INVALID_JSON" | "PAYLOAD_TOO_LARGE";

  constructor(statusCode: 400 | 413, code: "INVALID_JSON" | "PAYLOAD_TOO_LARGE", message: string) {
    super(message);
    this.name = "BodyError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (origin === undefined) {
    return true;
  }
  return MOZ_EXTENSION_ORIGIN_RE.test(origin);
}

export function isAllowedHost(host: string | undefined): boolean {
  if (!host) {
    return false;
  }
  return ALLOWED_HOST_RE.test(host.trim());
}

export function verifyBridgeToken(provided: string | undefined, expected: string): boolean {
  if (!provided || !expected) {
    return false;
  }
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

export async function readJsonBody(
  req: IncomingMessage,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<unknown> {
  const rawContentLength = req.headers?.["content-length"];
  if (typeof rawContentLength === "string") {
    const declaredLength = Number.parseInt(rawContentLength, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new BodyError(
        413,
        "PAYLOAD_TOO_LARGE",
        `Request payload exceeds maximum allowed size of ${maxBytes} bytes.`,
      );
    }
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new BodyError(
        413,
        "PAYLOAD_TOO_LARGE",
        `Request payload exceeds maximum allowed size of ${maxBytes} bytes.`,
      );
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(raw);
  } catch {
    throw new BodyError(400, "INVALID_JSON", "Request body is not valid JSON.");
  }
}
