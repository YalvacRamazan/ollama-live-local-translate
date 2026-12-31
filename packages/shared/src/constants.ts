export const DEFAULT_BRIDGE_HOST = "127.0.0.1";
export const DEFAULT_BRIDGE_PORT = 8787;
export const DEFAULT_BRIDGE_URL = `http://${DEFAULT_BRIDGE_HOST}:${DEFAULT_BRIDGE_PORT}`;
export const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";

export const MIN_TEXT_CHARS = 2;
export const MAX_TEXT_CHARS = 5000;
export const MAX_OUTPUT_CHARS = 50_000;
export const MAX_BODY_BYTES = 32 * 1024;

export const CACHE_MAX_ENTRIES = 500;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_KEEP_ALIVE = "5m";
export const DEFAULT_TEMPERATURE = 0.1;

export const STREAM_PORT_NAME = "ollama-translate-stream";
