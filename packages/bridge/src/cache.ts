import {
  CACHE_MAX_ENTRIES,
  CACHE_TTL_MS,
  type ResolvedPromptProfile,
} from "@ollama-live-translate/shared";

interface CacheEntry {
  value: string;
  expiresAt: number;
}

export function buildCacheKey(params: {
  model: string;
  profile: ResolvedPromptProfile;
  sourceLang: string;
  targetLang: string;
  text: string;
}): string {
  return JSON.stringify([
    params.model,
    params.profile,
    params.sourceLang,
    params.targetLang,
    params.text.trim(),
  ]);
}

export class TranslationCache {
  private readonly entries = new Map<string, CacheEntry>();

  constructor(
    private readonly maxEntries: number = CACHE_MAX_ENTRIES,
    private readonly ttlMs: number = CACHE_TTL_MS,
    private readonly nowFn: () => number = () => Date.now(),
  ) {}

  get size(): number {
    return this.entries.size;
  }

  get(key: string): string | undefined {
    const entry = this.entries.get(key);
    if (!entry) {
      return undefined;
    }

    if (this.nowFn() > entry.expiresAt) {
      this.entries.delete(key);
      return undefined;
    }

    // Refresh LRU recency
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: string): void {
    if (this.maxEntries <= 0) {
      return;
    }
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }

    this.entries.set(key, {
      value,
      expiresAt: this.nowFn() + this.ttlMs,
    });
  }

  clear(): void {
    this.entries.clear();
  }
}
