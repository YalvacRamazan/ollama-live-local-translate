import type {
  HealthResponse,
  ModelInfo,
  ModelsResponse,
  PopupResponse,
  PromptProfile,
} from "@ollama-live-translate/shared";
import { getBrowser } from "../shared/browser-api.js";
import { getSettings, saveSettings } from "../shared/storage.js";
import { syncDiscoveredModelSlots } from "./slot-suggest.js";

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing popup element #${id}`);
  }
  return el as T;
}

const bridgeDot = byId<HTMLSpanElement>("bridgeDot");
const ollamaDot = byId<HTMLSpanElement>("ollamaDot");
const bridgeStatusText = byId<HTMLElement>("bridgeStatusText");
const ollamaStatusText = byId<HTMLElement>("ollamaStatusText");
const banner = byId<HTMLParagraphElement>("banner");

const bridgeUrlInput = byId<HTMLInputElement>("bridgeUrlInput");
const bridgeTokenInput = byId<HTMLInputElement>("bridgeTokenInput");
const toggleTokenBtn = byId<HTMLButtonElement>("toggleTokenBtn");
const checkHealthBtn = byId<HTMLButtonElement>("checkHealthBtn");
const refreshModelsBtn = byId<HTMLButtonElement>("refreshModelsBtn");
const swapSlotsBtn = byId<HTMLButtonElement>("swapSlotsBtn");

const primaryModelSelect = byId<HTMLSelectElement>("primaryModelSelect");
const primaryLabelInput = byId<HTMLInputElement>("primaryLabelInput");
const primaryProfileSelect = byId<HTMLSelectElement>("primaryProfileSelect");

const secondaryModelSelect = byId<HTMLSelectElement>("secondaryModelSelect");
const secondaryLabelInput = byId<HTMLInputElement>("secondaryLabelInput");
const secondaryProfileSelect = byId<HTMLSelectElement>("secondaryProfileSelect");

const langDirectionSelect = byId<HTMLSelectElement>("langDirectionSelect");
const showPillCheckbox = byId<HTMLInputElement>("showPillCheckbox");
const saveBtn = byId<HTMLButtonElement>("saveBtn");
const saveToast = byId<HTMLSpanElement>("saveToast");

let cachedModels: ModelInfo[] = [];

function showBanner(message: string | null): void {
  if (!message) {
    banner.textContent = "";
    banner.classList.add("hidden");
    return;
  }
  banner.textContent = message;
  banner.classList.remove("hidden");
}

function showToast(message: string): void {
  saveToast.textContent = message;
  setTimeout(() => {
    if (saveToast.textContent === message) {
      saveToast.textContent = "";
    }
  }, 2000);
}

function setDotState(dot: HTMLSpanElement, state: "idle" | "ok" | "err"): void {
  dot.classList.remove("dot-idle", "dot-ok", "dot-err");
  dot.classList.add(`dot-${state}`);
}

function populateModelSelect(
  select: HTMLSelectElement,
  models: ModelInfo[],
  selectedValue: string,
  emptyLabel: string,
): void {
  select.replaceChildren();

  const emptyOpt = document.createElement("option");
  emptyOpt.value = "";
  emptyOpt.textContent = emptyLabel;
  select.appendChild(emptyOpt);

  for (const model of models) {
    const opt = document.createElement("option");
    opt.value = model.name;
    opt.textContent = `${model.name} (${model.detectedProfile})`;
    select.appendChild(opt);
  }

  if (selectedValue && !models.some((m) => m.name === selectedValue)) {
    const customOpt = document.createElement("option");
    customOpt.value = selectedValue;
    customOpt.textContent = `${selectedValue} (kayıtlı)`;
    select.appendChild(customOpt);
  }

  select.value = selectedValue;
}

async function checkHealth(): Promise<void> {
  const browser = getBrowser();
  setDotState(bridgeDot, "idle");
  setDotState(ollamaDot, "idle");
  bridgeStatusText.textContent = "Kontrol…";
  ollamaStatusText.textContent = "—";

  let resp: PopupResponse<HealthResponse> | undefined;
  try {
    resp = await browser.runtime.sendMessage<PopupResponse<HealthResponse>>({
      type: "GET_HEALTH",
      bridgeUrl: bridgeUrlInput.value.trim(),
    });
  } catch {
    setDotState(bridgeDot, "err");
    setDotState(ollamaDot, "err");
    bridgeStatusText.textContent = "Hata";
    ollamaStatusText.textContent = "—";
    showBanner("Eklenti arka plan servisine erişilemedi.");
    return;
  }

  if (!resp || !resp.ok) {
    setDotState(bridgeDot, "err");
    setDotState(ollamaDot, "err");
    bridgeStatusText.textContent = "Kapalı";
    ollamaStatusText.textContent = "—";
    showBanner(resp?.message ?? "Yerel köprüye erişilemedi.");
    return;
  }

  setDotState(bridgeDot, "ok");
  bridgeStatusText.textContent = "Bağlı";

  if (resp.data.ollamaReachable) {
    setDotState(ollamaDot, "ok");
    ollamaStatusText.textContent = "Erişilebilir";
    showBanner(null);
  } else {
    setDotState(ollamaDot, "err");
    ollamaStatusText.textContent = "Erişilemiyor";
    showBanner("Köprü çalışıyor ancak Docker Ollama'ya erişilemiyor.");
  }
}

async function refreshModels(forceRefresh: boolean): Promise<void> {
  const browser = getBrowser();
  refreshModelsBtn.disabled = true;
  try {
    let resp: PopupResponse<ModelsResponse> | undefined;
    try {
      resp = await browser.runtime.sendMessage<PopupResponse<ModelsResponse>>({
        type: "GET_MODELS",
        bridgeUrl: bridgeUrlInput.value.trim(),
        bridgeToken: bridgeTokenInput.value.trim(),
        forceRefresh,
      });
    } catch {
      showBanner("Eklenti arka plan servisine erişilemedi.");
      return;
    }

    if (!resp || !resp.ok) {
      showBanner(resp?.message ?? "Modeller alınamadı.");
      return;
    }

    showBanner(null);
    cachedModels = resp.data.models;

    const synced = await syncDiscoveredModelSlots(
      cachedModels,
      {
        primaryModel: primaryModelSelect.value,
        secondaryModel: secondaryModelSelect.value,
      },
      async (slots) => {
        populateModelSelect(
          primaryModelSelect,
          cachedModels,
          slots.primaryModel,
          "— Varsayılan model seçin —",
        );
        populateModelSelect(
          secondaryModelSelect,
          cachedModels,
          slots.secondaryModel,
          "— İsteğe bağlı 2. model —",
        );
        await persistForm();
      },
    );

    if (!synced.changed) {
      populateModelSelect(
        primaryModelSelect,
        cachedModels,
        synced.primaryModel,
        "— Varsayılan model seçin —",
      );
      populateModelSelect(
        secondaryModelSelect,
        cachedModels,
        synced.secondaryModel,
        "— İsteğe bağlı 2. model —",
      );
      showToast(`${cachedModels.length} model yüklendi`);
    } else {
      showToast(`${cachedModels.length} model yüklendi ve kaydedildi ✓`);
    }
  } finally {
    refreshModelsBtn.disabled = false;
  }
}

async function persistForm(): Promise<void> {
  const [sourceLang = "en", targetLang = "tr"] = langDirectionSelect.value.split(":");

  await saveSettings({
    bridgeUrl: bridgeUrlInput.value.trim(),
    bridgeToken: bridgeTokenInput.value.trim(),
    primarySlot: {
      model: primaryModelSelect.value,
      label: primaryLabelInput.value.trim() || primaryModelSelect.value || "Gemma 4B",
      profile: primaryProfileSelect.value as PromptProfile,
    },
    secondarySlot: {
      model: secondaryModelSelect.value,
      label: secondaryLabelInput.value.trim() || secondaryModelSelect.value || "Tencent HY-MT",
      profile: secondaryProfileSelect.value as PromptProfile,
    },
    sourceLang,
    targetLang,
    showSelectionButton: showPillCheckbox.checked,
  });

  showToast("Kaydedildi ✓");
}

async function initPopup(): Promise<void> {
  const settings = await getSettings();

  bridgeUrlInput.value = settings.bridgeUrl;
  bridgeTokenInput.value = settings.bridgeToken;

  populateModelSelect(
    primaryModelSelect,
    [],
    settings.primarySlot.model,
    "— Varsayılan model seçin —",
  );
  primaryLabelInput.value = settings.primarySlot.label;
  primaryProfileSelect.value = settings.primarySlot.profile;

  populateModelSelect(
    secondaryModelSelect,
    [],
    settings.secondarySlot.model,
    "— İsteğe bağlı 2. model —",
  );
  secondaryLabelInput.value = settings.secondarySlot.label;
  secondaryProfileSelect.value = settings.secondarySlot.profile;

  const directionValue = `${settings.sourceLang}:${settings.targetLang}`;
  if ([...langDirectionSelect.options].some((o) => o.value === directionValue)) {
    langDirectionSelect.value = directionValue;
  } else {
    langDirectionSelect.value = "en:tr";
  }

  showPillCheckbox.checked = settings.showSelectionButton;

  toggleTokenBtn.addEventListener("click", () => {
    const showing = bridgeTokenInput.type === "text";
    bridgeTokenInput.type = showing ? "password" : "text";
    toggleTokenBtn.textContent = showing ? "Göster" : "Gizle";
  });

  checkHealthBtn.addEventListener("click", () => {
    void checkHealth();
  });

  refreshModelsBtn.addEventListener("click", () => {
    void (async () => {
      await persistForm();
      await checkHealth();
      await refreshModels(true);
    })();
  });

  swapSlotsBtn.addEventListener("click", () => {
    const pModel = primaryModelSelect.value;
    const pLabel = primaryLabelInput.value;
    const pProfile = primaryProfileSelect.value;

    populateModelSelect(
      primaryModelSelect,
      cachedModels,
      secondaryModelSelect.value,
      "— Varsayılan model seçin —",
    );
    primaryLabelInput.value = secondaryLabelInput.value;
    primaryProfileSelect.value = secondaryProfileSelect.value;

    populateModelSelect(
      secondaryModelSelect,
      cachedModels,
      pModel,
      "— İsteğe bağlı 2. model —",
    );
    secondaryLabelInput.value = pLabel;
    secondaryProfileSelect.value = pProfile;

    void persistForm();
  });

  saveBtn.addEventListener("click", () => {
    void persistForm();
  });

  await checkHealth();
  if (settings.bridgeToken) {
    await refreshModels(false);
  }
}

void initPopup();
