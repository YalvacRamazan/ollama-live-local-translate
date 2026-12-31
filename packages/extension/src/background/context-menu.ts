import type { ContentCommand, ExtensionSettings, SlotKey } from "@ollama-live-translate/shared";
import { getBrowser, type BrowserApi } from "../shared/browser-api.js";

const MENU_ROOT = "ollama-translate-root";
const MENU_DEFAULT = "ollama-translate-default";
const MENU_PRIMARY = "ollama-translate-primary";
const MENU_SECONDARY = "ollama-translate-secondary";

let menuRebuildChain: Promise<void> = Promise.resolve();

export function rebuildContextMenus(
  settings: ExtensionSettings,
  browser: BrowserApi = getBrowser(),
): Promise<void> {
  const run = async () => {
    await browser.contextMenus.removeAll();

    const primaryLabel = settings.primarySlot.label || settings.primarySlot.model || "Gemma 4B";
    const secondaryLabel = settings.secondarySlot.label || settings.secondarySlot.model || "Tencent HY-MT";

    browser.contextMenus.create({
      id: MENU_ROOT,
      title: "Canlı Çevir (Ollama)",
      contexts: ["selection"],
    });

    browser.contextMenus.create({
      id: MENU_DEFAULT,
      parentId: MENU_ROOT,
      title: `Türkçe'ye Çevir (${primaryLabel})`,
      contexts: ["selection"],
    });

    browser.contextMenus.create({
      id: MENU_PRIMARY,
      parentId: MENU_ROOT,
      title: `${primaryLabel} ile Çevir`,
      contexts: ["selection"],
    });

    browser.contextMenus.create({
      id: MENU_SECONDARY,
      parentId: MENU_ROOT,
      title: `${secondaryLabel} ile Çevir`,
      contexts: ["selection"],
    });
  };

  menuRebuildChain = menuRebuildChain.then(run, run);
  return menuRebuildChain;
}

function slotFromMenuId(menuItemId: string | number): SlotKey | null {
  if (menuItemId === MENU_DEFAULT || menuItemId === MENU_PRIMARY) {
    return "primary";
  }
  if (menuItemId === MENU_SECONDARY) {
    return "secondary";
  }
  return null;
}

export function registerContextMenuListener(browser: BrowserApi = getBrowser()): void {
  browser.contextMenus.onClicked.addListener((info, tab) => {
    void (async () => {
      const slot = slotFromMenuId(info.menuItemId);
      const tabId = tab?.id;
      const selectedText = info.selectionText?.trim();
      if (!slot || tabId === undefined || !selectedText) {
        return;
      }

      const command: ContentCommand = {
        type: "TRIGGER_TRANSLATE",
        text: selectedText,
        slot,
      };

      const msgOptions = info.frameId !== undefined ? { frameId: info.frameId } : undefined;

      try {
        await browser.tabs.sendMessage(tabId, command, msgOptions);
      } catch {
        // Fallback for restricted pages where content_scripts wasn't auto-injected (Firefox MV3 activeTab)
        try {
          await browser.scripting.executeScript({
            target:
              info.frameId !== undefined
                ? { tabId, frameIds: [info.frameId] }
                : { tabId },
            files: ["content.js"],
          });
          await browser.tabs.sendMessage(tabId, command, msgOptions);
        } catch (injectErr) {
          console.error("[ollama-live-translate] Content script enjeksiyonu başarısız:", injectErr);
        }
      }
    })();
  });
}
