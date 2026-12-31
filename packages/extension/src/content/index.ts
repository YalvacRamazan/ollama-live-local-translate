import {
  STREAM_PORT_NAME,
  type ContentCommand,
  type SlotKey,
} from "@ollama-live-translate/shared";
import { getBrowser } from "../shared/browser-api.js";
import {
  getContentUiPreferences,
  UI_PREFS_STORAGE_KEY,
  type ContentUiPreferences,
} from "../shared/storage.js";
import { FloatingTranslatorUI } from "./floating-ui.js";
import { createPortSession, type PortSession } from "./port-session.js";
import type { AnchorRect } from "./positioning.js";
import { extractValidSelection } from "./selection.js";

const GUARD_KEY = "__OLLAMA_LIVE_TRANSLATE_CONTENT_INIT__";

if (!(globalThis as Record<string, unknown>)[GUARD_KEY]) {
  (globalThis as Record<string, unknown>)[GUARD_KEY] = true;
  initContentScript();
}

function nextRequestId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function fallbackTopRightRect(): AnchorRect {
  const vw = window.innerWidth || 1024;
  return {
    left: Math.max(16, vw - 416),
    top: 16,
    right: vw - 16,
    bottom: 24,
    width: 400,
    height: 8,
  };
}

function initContentScript(): void {
  const browser = getBrowser();
  const ui = new FloatingTranslatorUI(document);

  let uiPrefs: ContentUiPreferences = {
    showSelectionButton: true,
    primaryLabel: "Gemma 4B",
    secondaryLabel: "Tencent HY-MT",
    hasSecondaryModel: false,
  };

  let activeSession: PortSession | null = null;
  let selectionTimer: ReturnType<typeof setTimeout> | null = null;

  const refreshPrefs = async () => {
    try {
      uiPrefs = await getContentUiPreferences();
    } catch {
      // Keep default prefs
    }
  };
  void refreshPrefs();

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes[UI_PREFS_STORAGE_KEY]) {
      void refreshPrefs();
    }
  });

  const closeActiveSession = () => {
    if (activeSession) {
      activeSession.close();
      activeSession = null;
    }
  };

  const startTranslationFlow = async (text: string, initialSlot: SlotKey, anchor: AnchorRect) => {
    await refreshPrefs();
    closeActiveSession();

    const primaryDisplaySlot: SlotKey = initialSlot;
    const compareSlot: SlotKey = initialSlot === "primary" ? "secondary" : "primary";

    const primaryLabel =
      primaryDisplaySlot === "primary" ? uiPrefs.primaryLabel : uiPrefs.secondaryLabel;
    const secondaryLabel =
      compareSlot === "primary" ? uiPrefs.primaryLabel : uiPrefs.secondaryLabel;
    const canCompare = compareSlot === "secondary" ? uiPrefs.hasSecondaryModel : true;

    let currentPrimaryReqId = nextRequestId();
    let currentSecondaryReqId: string | null = null;

    const session = createPortSession({
      connect: () => browser.runtime.connect({ name: STREAM_PORT_NAME }),
      onMessage: (msg) => {
        const uiSlot: SlotKey = msg.slot === primaryDisplaySlot ? "primary" : "secondary";
        const ev = msg.event;

        if (ev.type === "status") {
          ui.setStatus(uiSlot, msg.requestId, "Model yükleniyor…");
        } else if (ev.type === "token") {
          ui.appendToken(uiSlot, msg.requestId, ev.text);
        } else if (ev.type === "done") {
          ui.markDone(uiSlot, msg.requestId, {
            cached: ev.cached,
            durationMs: ev.durationMs,
            detectedSourceLang: msg.detectedSourceLang,
          });
        } else if (ev.type === "error") {
          ui.showError(uiSlot, msg.requestId, ev.message);
        }
      },
      onUnexpectedDisconnect: (orphanedIds) => {
        for (const id of orphanedIds) {
          if (id === currentPrimaryReqId) {
            ui.showError("primary", id, "Arka plan bağlantısı kesildi. Yeniden deneyebilirsiniz.");
          } else if (id === currentSecondaryReqId) {
            ui.showError("secondary", id, "Arka plan bağlantısı kesildi. Tekrar kıyaslayabilirsiniz.");
          }
        }
      },
    });
    activeSession = session;

    ui.openCard({
      anchor,
      primaryRequestId: currentPrimaryReqId,
      primaryLabel,
      secondaryLabel,
      canCompare,
      onCompare: () => {
        currentSecondaryReqId = nextRequestId();
        ui.startComparison(currentSecondaryReqId, secondaryLabel);
        session.send({
          action: "translate",
          requestId: currentSecondaryReqId,
          text,
          slot: compareSlot,
          bypassCache: false,
        });
      },
      onRegenerate: () => {
        session.send({ action: "cancel", requestId: currentPrimaryReqId });
        currentPrimaryReqId = nextRequestId();
        ui.resetPrimaryStream(currentPrimaryReqId);
        session.send({
          action: "translate",
          requestId: currentPrimaryReqId,
          text,
          slot: primaryDisplaySlot,
          bypassCache: true,
        });
      },
      onClose: () => {
        closeActiveSession();
      },
    });

    session.send({
      action: "translate",
      requestId: currentPrimaryReqId,
      text,
      slot: primaryDisplaySlot,
      bypassCache: false,
    });
  };

  const evaluateSelection = () => {
    if (!uiPrefs.showSelectionButton || ui.isCardOpen()) {
      ui.hideTriggerPill();
      return;
    }

    const snapshot = extractValidSelection(document, ui.getHostElement());
    if (!snapshot) {
      ui.hideTriggerPill();
      return;
    }

    ui.showTriggerPill(snapshot.rect, () => {
      void startTranslationFlow(snapshot.text, "primary", snapshot.rect);
    });
  };

  const scheduleSelectionCheck = () => {
    if (selectionTimer !== null) {
      clearTimeout(selectionTimer);
    }
    selectionTimer = setTimeout(() => {
      selectionTimer = null;
      evaluateSelection();
    }, 40);
  };

  document.addEventListener("mouseup", (e) => {
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    if (path.includes(ui.getHostElement())) return;
    scheduleSelectionCheck();
  });

  document.addEventListener("keyup", (e) => {
    if (e.shiftKey || e.key.startsWith("Arrow")) {
      scheduleSelectionCheck();
    }
  });

  document.addEventListener("selectionchange", () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      ui.hideTriggerPill();
    }
  });

  browser.runtime.onMessage.addListener((rawMessage) => {
    const cmd = rawMessage as ContentCommand | undefined;
    if (!cmd || cmd.type !== "TRIGGER_TRANSLATE") return;

    const snapshot = extractValidSelection(document, ui.getHostElement());
    const text = cmd.text.trim() || snapshot?.text || "";
    if (!text) return;

    const anchor = snapshot?.rect ?? fallbackTopRightRect();
    void startTranslationFlow(text, cmd.slot, anchor);
    return Promise.resolve({ ok: true });
  });
}
