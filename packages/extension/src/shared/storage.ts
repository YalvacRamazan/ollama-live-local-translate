import {
  DEFAULT_BRIDGE_URL,
  type ExtensionSettings,
  type ModelSlotConfig,
} from "@ollama-live-translate/shared";
import { getBrowser, type BrowserApi } from "./browser-api.js";

export const SETTINGS_STORAGE_KEY = "ollamaLiveTranslateSettings";
export const UI_PREFS_STORAGE_KEY = "ollamaLiveTranslateUiPrefs";

const ALLOWED_LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

export interface ContentUiPreferences {
  showSelectionButton: boolean;
  primaryLabel: string;
  secondaryLabel: string;
  hasSecondaryModel: boolean;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  bridgeUrl: DEFAULT_BRIDGE_URL,
  bridgeToken: "",
  primarySlot: {
    model: "",
    profile: "auto",
    label: "Gemma 4B",
  },
  secondarySlot: {
    model: "",
    profile: "auto",
    label: "Tencent HY-MT",
  },
  sourceLang: "en",
  targetLang: "tr",
  showSelectionButton: true,
};

function sanitizeBridgeUrl(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return DEFAULT_BRIDGE_URL;
  }
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "http:" && ALLOWED_LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
      return parsed.origin;
    }
  } catch {
    // Fall back to default loopback URL
  }
  return DEFAULT_BRIDGE_URL;
}

function mergeSlot(
  raw: Partial<ModelSlotConfig> | undefined,
  fallback: ModelSlotConfig,
): ModelSlotConfig {
  return {
    model: typeof raw?.model === "string" ? raw.model.trim() : fallback.model,
    profile: raw?.profile ?? fallback.profile,
    label: typeof raw?.label === "string" && raw.label.trim().length > 0 ? raw.label.trim() : fallback.label,
  };
}

export function toContentUiPreferences(settings: ExtensionSettings): ContentUiPreferences {
  return {
    showSelectionButton: settings.showSelectionButton,
    primaryLabel: settings.primarySlot.label || settings.primarySlot.model || "Birincil Model",
    secondaryLabel: settings.secondarySlot.label || settings.secondarySlot.model || "İkincil Model",
    hasSecondaryModel: settings.secondarySlot.model.trim().length > 0,
  };
}

export async function getSettings(browser: BrowserApi = getBrowser()): Promise<ExtensionSettings> {
  const stored = await browser.storage.local.get(SETTINGS_STORAGE_KEY);
  const raw = (stored[SETTINGS_STORAGE_KEY] ?? {}) as Partial<ExtensionSettings>;

  return {
    bridgeUrl: sanitizeBridgeUrl(raw.bridgeUrl),
    bridgeToken: typeof raw.bridgeToken === "string" ? raw.bridgeToken.trim() : "",
    primarySlot: mergeSlot(raw.primarySlot, DEFAULT_SETTINGS.primarySlot),
    secondarySlot: mergeSlot(raw.secondarySlot, DEFAULT_SETTINGS.secondarySlot),
    sourceLang: typeof raw.sourceLang === "string" && raw.sourceLang.trim() ? raw.sourceLang.trim() : "en",
    targetLang: typeof raw.targetLang === "string" && raw.targetLang.trim() ? raw.targetLang.trim() : "tr",
    showSelectionButton:
      typeof raw.showSelectionButton === "boolean"
        ? raw.showSelectionButton
        : DEFAULT_SETTINGS.showSelectionButton,
  };
}

export async function saveSettings(
  patch: Partial<ExtensionSettings>,
  browser: BrowserApi = getBrowser(),
): Promise<ExtensionSettings> {
  const current = await getSettings(browser);
  const next: ExtensionSettings = {
    ...current,
    ...patch,
    bridgeUrl:
      patch.bridgeUrl !== undefined ? sanitizeBridgeUrl(patch.bridgeUrl) : current.bridgeUrl,
    bridgeToken:
      patch.bridgeToken !== undefined ? patch.bridgeToken.trim() : current.bridgeToken,
    primarySlot: patch.primarySlot
      ? mergeSlot(patch.primarySlot, current.primarySlot)
      : current.primarySlot,
    secondarySlot: patch.secondarySlot
      ? mergeSlot(patch.secondarySlot, current.secondarySlot)
      : current.secondarySlot,
  };

  await browser.storage.local.set({
    [SETTINGS_STORAGE_KEY]: next,
    [UI_PREFS_STORAGE_KEY]: toContentUiPreferences(next),
  });

  return next;
}

/**
 * Safe accessor for content scripts — reads only non-secret UI preferences,
 * never touching the settings object that holds X-Bridge-Token.
 */
export async function getContentUiPreferences(
  browser: BrowserApi = getBrowser(),
): Promise<ContentUiPreferences> {
  const stored = await browser.storage.local.get(UI_PREFS_STORAGE_KEY);
  const raw = stored[UI_PREFS_STORAGE_KEY] as Partial<ContentUiPreferences> | undefined;

  return {
    showSelectionButton:
      typeof raw?.showSelectionButton === "boolean"
        ? raw.showSelectionButton
        : DEFAULT_SETTINGS.showSelectionButton,
    primaryLabel:
      typeof raw?.primaryLabel === "string" && raw.primaryLabel.length > 0
        ? raw.primaryLabel
        : DEFAULT_SETTINGS.primarySlot.label,
    secondaryLabel:
      typeof raw?.secondaryLabel === "string" && raw.secondaryLabel.length > 0
        ? raw.secondaryLabel
        : DEFAULT_SETTINGS.secondarySlot.label,
    hasSecondaryModel: typeof raw?.hasSecondaryModel === "boolean" ? raw.hasSecondaryModel : false,
  };
}
