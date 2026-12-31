import {
  STREAM_PORT_NAME,
  type PopupRequest,
  type PopupResponse,
  type StreamPortMessage,
  type StreamPortRequest,
} from "@ollama-live-translate/shared";
import type { BrowserApi, BrowserPort, MessageSender } from "../shared/browser-api.js";
import {
  getSettings,
  SETTINGS_STORAGE_KEY,
  toContentUiPreferences,
  UI_PREFS_STORAGE_KEY,
} from "../shared/storage.js";
import {
  BridgeClientError,
  fetchHealth,
  fetchModels,
  streamTranslation,
} from "./bridge-client.js";
import { rebuildContextMenus, registerContextMenuListener } from "./context-menu.js";
import { resolveSourceLang } from "./language-detect.js";

function safePost(port: BrowserPort, message: StreamPortMessage, disconnected: () => boolean): void {
  if (disconnected()) return;
  try {
    port.postMessage(message);
  } catch {
    // Port closed mid-stream
  }
}

function isTrustedExtensionSender(sender: MessageSender | undefined, browser: BrowserApi): boolean {
  if (!sender || sender.tab !== undefined) {
    return false;
  }
  const extensionOriginPrefix = browser.runtime.getURL("");
  return typeof sender.url === "string" && sender.url.startsWith(extensionOriginPrefix);
}

function createStreamPortHandler(browser: BrowserApi) {
  return (port: BrowserPort): void => {
    if (port.name !== STREAM_PORT_NAME) {
      return;
    }

    let isDisconnected = false;
    const activeControllers = new Map<string, AbortController>();

    port.onDisconnect.addListener(() => {
      isDisconnected = true;
      for (const controller of activeControllers.values()) {
        controller.abort();
      }
      activeControllers.clear();
    });

    port.onMessage.addListener((rawMessage) => {
      const message = rawMessage as StreamPortRequest;
      if (!message || typeof message !== "object") return;

      if (message.action === "cancel") {
        const existing = activeControllers.get(message.requestId);
        if (existing) {
          existing.abort();
          activeControllers.delete(message.requestId);
        }
        return;
      }

      if (message.action !== "translate") {
        return;
      }

      const { requestId, text, slot, bypassCache = false } = message;
      const prev = activeControllers.get(requestId);
      if (prev) {
        prev.abort();
      }
      const controller = new AbortController();
      activeControllers.set(requestId, controller);

      void (async () => {
        try {
          const settings = await getSettings(browser);
          const slotConfig = slot === "primary" ? settings.primarySlot : settings.secondarySlot;
          const modelLabel =
            slotConfig.label || slotConfig.model || (slot === "primary" ? "Birincil" : "İkincil");

          if (!settings.bridgeToken) {
            safePost(
              port,
              {
                requestId,
                slot,
                modelLabel,
                event: {
                  type: "error",
                  code: "MISSING_TOKEN",
                  message: "Önce eklenti ayarlarından X-Bridge-Token anahtarını girin.",
                },
              },
              () => isDisconnected,
            );
            return;
          }

          if (!slotConfig.model) {
            safePost(
              port,
              {
                requestId,
                slot,
                modelLabel,
                event: {
                  type: "error",
                  code: "MODEL_NOT_CONFIGURED",
                  message:
                    slot === "primary"
                      ? "Varsayılan model seçili değil. Eklenti ayarlarından model eşleştirin."
                      : "Karşılaştırma modeli seçili değil. Eklenti ayarlarından 2. modeli seçin.",
                },
              },
              () => isDisconnected,
            );
            return;
          }

          const { sourceLang, detected } = await resolveSourceLang(
            text,
            settings.sourceLang,
            settings.targetLang,
            (sample) => browser.i18n.detectLanguage(sample),
          );

          if (controller.signal.aborted || isDisconnected) {
            return;
          }

          await streamTranslation(
            settings,
            {
              text,
              model: slotConfig.model,
              profile: slotConfig.profile,
              sourceLang,
              targetLang: settings.targetLang,
              bypassCache,
            },
            (event) => {
              safePost(
                port,
                {
                  requestId,
                  slot,
                  modelLabel,
                  detectedSourceLang: detected,
                  event,
                },
                () => isDisconnected || controller.signal.aborted,
              );
            },
            controller.signal,
          );
        } catch (err) {
          if (controller.signal.aborted || isDisconnected) {
            return;
          }
          const code = err instanceof BridgeClientError ? err.code : "TRANSLATE_ERROR";
          const msg = err instanceof Error ? err.message : "Beklenmeyen bir çeviri hatası oluştu.";
          safePost(
            port,
            {
              requestId,
              slot,
              event: { type: "error", code, message: msg },
            },
            () => isDisconnected,
          );
        } finally {
          if (activeControllers.get(requestId) === controller) {
            activeControllers.delete(requestId);
          }
        }
      })();
    });
  };
}

async function syncMenusAndUiPrefs(browser: BrowserApi): Promise<void> {
  const settings = await getSettings(browser);
  await browser.storage.local.set({ [UI_PREFS_STORAGE_KEY]: toContentUiPreferences(settings) });
  await rebuildContextMenus(settings, browser);
}

/**
 * Registers all Gecko MV3 event-page listeners synchronously at top-level evaluation
 * so events waking a suspended background page are never missed.
 */
export function registerBackgroundListeners(browser: BrowserApi): void {
  browser.runtime.onInstalled.addListener(() => {
    void syncMenusAndUiPrefs(browser);
  });

  browser.runtime.onStartup.addListener(() => {
    void syncMenusAndUiPrefs(browser);
  });

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes[SETTINGS_STORAGE_KEY]) {
      void (async () => {
        const current = await getSettings(browser);
        await rebuildContextMenus(current, browser);
      })();
    }
  });

  registerContextMenuListener(browser);

  browser.runtime.onMessage.addListener((rawMessage, sender) => {
    const req = rawMessage as PopupRequest | undefined;
    if (!req || typeof req !== "object" || (req.type !== "GET_HEALTH" && req.type !== "GET_MODELS")) {
      return;
    }

    if (!isTrustedExtensionSender(sender, browser)) {
      return Promise.resolve<PopupResponse<never>>({
        ok: false,
        code: "FORBIDDEN_SENDER",
        message: "Bu işlem yalnızca eklenti ayar penceresinden çağrılabilir.",
      });
    }

    if (req.type === "GET_HEALTH") {
      return (async (): Promise<PopupResponse<Awaited<ReturnType<typeof fetchHealth>>>> => {
        try {
          const settings = await getSettings(browser);
          const data = await fetchHealth(req.bridgeUrl ?? settings.bridgeUrl);
          return { ok: true, data };
        } catch (err) {
          const code = err instanceof BridgeClientError ? err.code : "HEALTH_ERROR";
          const message = err instanceof Error ? err.message : "Sağlık kontrolü başarısız.";
          return { ok: false, code, message };
        }
      })();
    }

    return (async (): Promise<PopupResponse<Awaited<ReturnType<typeof fetchModels>>>> => {
      try {
        const settings = await getSettings(browser);
        const data = await fetchModels(
          {
            bridgeUrl: req.bridgeUrl ?? settings.bridgeUrl,
            bridgeToken: req.bridgeToken ?? settings.bridgeToken,
          },
          req.forceRefresh === true,
        );
        return { ok: true, data };
      } catch (err) {
        const code = err instanceof BridgeClientError ? err.code : "MODELS_ERROR";
        const message = err instanceof Error ? err.message : "Modeller alınamadı.";
        return { ok: false, code, message };
      }
    })();
  });

  browser.runtime.onConnect.addListener(createStreamPortHandler(browser));
}
