import type { SlotKey } from "@ollama-live-translate/shared";
import { computeFloatingPosition, type AnchorRect } from "./positioning.js";

export interface OpenCardParams {
  anchor: AnchorRect;
  primaryRequestId: string;
  primaryLabel: string;
  secondaryLabel: string;
  canCompare: boolean;
  onCompare: () => void;
  onRegenerate: () => void;
  onClose: () => void;
}

export interface DoneMeta {
  cached: boolean;
  durationMs: number;
  detectedSourceLang?: string;
}

const CARD_STYLES = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
}

* {
  box-sizing: border-box;
}

.olt-pill {
  position: fixed;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(17, 24, 39, 0.94);
  color: #f8fafc;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(12px);
  user-select: none;
  transition: transform 120ms ease, background-color 120ms ease;
}

.olt-pill:hover {
  transform: translateY(-1px);
  background: rgba(30, 41, 59, 0.98);
}

.olt-pill-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #38bdf8;
}

.olt-card {
  position: fixed;
  width: min(400px, calc(100vw - 16px));
  max-height: min(460px, calc(100vh - 24px));
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(18, 20, 26, 0.95);
  color: #f1f5f9;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(16px);
  overflow: hidden;
  font-size: 14px;
  line-height: 1.55;
}

.olt-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 12px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  cursor: grab;
  user-select: none;
}

.olt-header:active {
  cursor: grabbing;
}

.olt-title-group {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.olt-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 6px;
  background: rgba(56, 189, 248, 0.16);
  color: #7dd3fc;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 155px;
}

.olt-badge-secondary {
  background: rgba(167, 139, 250, 0.18);
  color: #c4b5fd;
}

.olt-status {
  font-size: 11px;
  color: #94a3b8;
  white-space: nowrap;
}

.olt-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.olt-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 26px;
  height: 26px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: #cbd5e1;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.olt-btn:hover:not(:disabled) {
  background: rgba(148, 163, 184, 0.16);
  color: #ffffff;
}

.olt-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.olt-body {
  overflow-y: auto;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.olt-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.olt-section-divider {
  border-top: 1px solid rgba(148, 163, 184, 0.18);
  padding-top: 10px;
}

.olt-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.olt-text {
  white-space: pre-wrap;
  word-break: break-word;
  margin: 0;
  min-height: 20px;
}

.olt-text.streaming::after {
  content: "▍";
  display: inline-block;
  margin-left: 2px;
  color: #38bdf8;
  animation: olt-blink 0.9s steps(2, start) infinite;
}

.olt-error {
  color: #fda4af;
  font-size: 13px;
  background: rgba(244, 63, 94, 0.12);
  border: 1px solid rgba(244, 63, 94, 0.28);
  border-radius: 8px;
  padding: 8px 10px;
}

.olt-hidden {
  display: none !important;
}

@keyframes olt-blink {
  to { visibility: hidden; }
}

@media (prefers-color-scheme: light) {
  .olt-pill {
    background: rgba(255, 255, 255, 0.96);
    color: #0f172a;
    border-color: rgba(15, 23, 42, 0.16);
  }
  .olt-pill:hover {
    background: #ffffff;
  }
  .olt-card {
    background: rgba(255, 255, 255, 0.97);
    color: #0f172a;
    border-color: rgba(15, 23, 42, 0.14);
    box-shadow: 0 18px 44px rgba(15, 23, 42, 0.18);
  }
  .olt-header {
    border-bottom-color: rgba(15, 23, 42, 0.08);
  }
  .olt-badge {
    background: rgba(2, 132, 199, 0.12);
    color: #0369a1;
  }
  .olt-badge-secondary {
    background: rgba(124, 58, 237, 0.12);
    color: #6d28d9;
  }
  .olt-status {
    color: #475569;
  }
  .olt-btn {
    color: #334155;
  }
  .olt-btn:hover:not(:disabled) {
    background: rgba(15, 23, 42, 0.07);
    color: #0f172a;
  }
  .olt-section-divider {
    border-top-color: rgba(15, 23, 42, 0.1);
  }
  .olt-error {
    color: #be123c;
    background: rgba(244, 63, 94, 0.08);
    border-color: rgba(244, 63, 94, 0.25);
  }
}
`;

export class FloatingTranslatorUI {
  private readonly host: HTMLDivElement;
  private readonly shadow: ShadowRoot;
  private pillEl: HTMLButtonElement | null = null;
  private cardEl: HTMLDivElement | null = null;

  private primaryRequestId: string | null = null;
  private secondaryRequestId: string | null = null;

  private primaryBadgeEl: HTMLSpanElement | null = null;
  private primaryStatusEl: HTMLSpanElement | null = null;
  private primaryTextEl: HTMLParagraphElement | null = null;
  private primaryErrorEl: HTMLDivElement | null = null;
  private compareBtnEl: HTMLButtonElement | null = null;

  private secondarySectionEl: HTMLDivElement | null = null;
  private secondaryBadgeEl: HTMLSpanElement | null = null;
  private secondaryStatusEl: HTMLSpanElement | null = null;
  private secondaryTextEl: HTMLParagraphElement | null = null;
  private secondaryErrorEl: HTMLDivElement | null = null;

  private onCloseCb: (() => void) | null = null;
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private pointerDownHandler: ((e: MouseEvent) => void) | null = null;

  constructor(doc: Document = document) {
    this.host = doc.createElement("div");
    this.host.setAttribute("data-ollama-live-translate-host", "true");
    this.host.style.position = "fixed";
    this.host.style.left = "0";
    this.host.style.top = "0";
    this.host.style.width = "0";
    this.host.style.height = "0";
    this.host.style.zIndex = "2147483647";

    this.shadow = this.host.attachShadow({ mode: "closed" });
    const style = doc.createElement("style");
    style.textContent = CARD_STYLES;
    this.shadow.appendChild(style);

    (doc.documentElement || doc.body).appendChild(this.host);
  }

  getHostElement(): HTMLElement {
    return this.host;
  }

  isCardOpen(): boolean {
    return this.cardEl !== null;
  }

  showTriggerPill(anchor: AnchorRect, onClick: () => void): void {
    this.hideTriggerPill();

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "olt-pill";
    btn.setAttribute("data-action", "trigger-translate");
    btn.setAttribute("aria-label", "Seçili metni Türkçe'ye çevir");

    const dot = document.createElement("span");
    dot.className = "olt-pill-dot";
    const label = document.createElement("span");
    label.textContent = "Çevir";

    btn.append(dot, label);

    const pos = computeFloatingPosition(
      anchor,
      { width: 82, height: 30 },
      { width: window.innerWidth || 1024, height: window.innerHeight || 768 },
    );
    btn.style.left = `${pos.left}px`;
    btn.style.top = `${pos.top}px`;

    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.hideTriggerPill();
      onClick();
    });

    this.pillEl = btn;
    this.shadow.appendChild(btn);
  }

  hideTriggerPill(): void {
    if (this.pillEl) {
      this.pillEl.remove();
      this.pillEl = null;
    }
  }

  openCard(params: OpenCardParams): void {
    this.hideTriggerPill();
    this.teardownCardDomOnly();

    this.primaryRequestId = params.primaryRequestId;
    this.secondaryRequestId = null;
    this.onCloseCb = params.onClose;

    const card = document.createElement("div");
    card.className = "olt-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Canlı Çeviri");

    // Header
    const header = document.createElement("div");
    header.className = "olt-header";

    const titleGroup = document.createElement("div");
    titleGroup.className = "olt-title-group";

    const primaryBadge = document.createElement("span");
    primaryBadge.className = "olt-badge";
    primaryBadge.textContent = params.primaryLabel;

    const primaryStatus = document.createElement("span");
    primaryStatus.className = "olt-status";
    primaryStatus.textContent = "Bağlanıyor…";

    titleGroup.append(primaryBadge, primaryStatus);

    const actions = document.createElement("div");
    actions.className = "olt-actions";

    const compareBtn = document.createElement("button");
    compareBtn.type = "button";
    compareBtn.className = "olt-btn";
    compareBtn.setAttribute("data-action", "compare");
    compareBtn.textContent = "⇄ Kıyasla";
    compareBtn.disabled = !params.canCompare;
    compareBtn.title = params.canCompare
      ? `${params.secondaryLabel} ile kıyasla`
      : "Karşılaştırma için ayarlardan 2. modeli seçin";
    compareBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      compareBtn.disabled = true;
      params.onCompare();
    });

    const regenBtn = document.createElement("button");
    regenBtn.type = "button";
    regenBtn.className = "olt-btn";
    regenBtn.setAttribute("data-action", "regenerate");
    regenBtn.textContent = "↻";
    regenBtn.title = "Önbelleği atlayarak yeniden çevir";
    regenBtn.setAttribute("aria-label", "Yeniden çevir");
    regenBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      params.onRegenerate();
    });

    const copyPrimaryBtn = this.createCopyButton(() => this.primaryTextEl?.textContent ?? "");

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "olt-btn";
    closeBtn.setAttribute("data-action", "close");
    closeBtn.textContent = "✕";
    closeBtn.title = "Kapat (Esc)";
    closeBtn.setAttribute("aria-label", "Çeviri kartını kapat");
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.closeCard();
    });

    actions.append(compareBtn, regenBtn, copyPrimaryBtn, closeBtn);
    header.append(titleGroup, actions);

    // Body
    const body = document.createElement("div");
    body.className = "olt-body";

    const primarySection = document.createElement("div");
    primarySection.className = "olt-section";

    const primaryText = document.createElement("p");
    primaryText.className = "olt-text streaming";
    primaryText.setAttribute("data-role", "primary-text");
    primaryText.textContent = "";

    const primaryError = document.createElement("div");
    primaryError.className = "olt-error olt-hidden";
    primaryError.setAttribute("data-role", "primary-error");

    primarySection.append(primaryText, primaryError);

    // Secondary comparison section (hidden until compare clicked)
    const secondarySection = document.createElement("div");
    secondarySection.className = "olt-section olt-section-divider olt-hidden";
    secondarySection.setAttribute("data-role", "secondary-section");

    const secondaryHead = document.createElement("div");
    secondaryHead.className = "olt-section-head";

    const secondaryTitleGroup = document.createElement("div");
    secondaryTitleGroup.className = "olt-title-group";

    const secondaryBadge = document.createElement("span");
    secondaryBadge.className = "olt-badge olt-badge-secondary";
    secondaryBadge.textContent = params.secondaryLabel;

    const secondaryStatus = document.createElement("span");
    secondaryStatus.className = "olt-status";
    secondaryStatus.textContent = "";

    secondaryTitleGroup.append(secondaryBadge, secondaryStatus);

    const copySecondaryBtn = this.createCopyButton(() => this.secondaryTextEl?.textContent ?? "");
    secondaryHead.append(secondaryTitleGroup, copySecondaryBtn);

    const secondaryText = document.createElement("p");
    secondaryText.className = "olt-text";
    secondaryText.setAttribute("data-role", "secondary-text");
    secondaryText.textContent = "";

    const secondaryError = document.createElement("div");
    secondaryError.className = "olt-error olt-hidden";
    secondaryError.setAttribute("data-role", "secondary-error");

    secondarySection.append(secondaryHead, secondaryText, secondaryError);

    body.append(primarySection, secondarySection);
    card.append(header, body);

    const pos = computeFloatingPosition(
      params.anchor,
      { width: 400, height: 190 },
      { width: window.innerWidth || 1024, height: window.innerHeight || 768 },
    );
    card.style.left = `${pos.left}px`;
    card.style.top = `${pos.top}px`;

    this.enableDrag(header, card);

    this.cardEl = card;
    this.primaryBadgeEl = primaryBadge;
    this.primaryStatusEl = primaryStatus;
    this.primaryTextEl = primaryText;
    this.primaryErrorEl = primaryError;
    this.compareBtnEl = compareBtn;
    this.secondarySectionEl = secondarySection;
    this.secondaryBadgeEl = secondaryBadge;
    this.secondaryStatusEl = secondaryStatus;
    this.secondaryTextEl = secondaryText;
    this.secondaryErrorEl = secondaryError;

    this.shadow.appendChild(card);

    this.keydownHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        this.closeCard();
      }
    };
    window.addEventListener("keydown", this.keydownHandler, true);

    this.pointerDownHandler = (e: MouseEvent) => {
      const path = typeof e.composedPath === "function" ? e.composedPath() : [];
      if (!path.includes(this.host) && e.target !== this.host) {
        this.closeCard();
      }
    };
    window.addEventListener("mousedown", this.pointerDownHandler, true);
  }

  resetPrimaryStream(newRequestId: string): void {
    this.primaryRequestId = newRequestId;
    if (this.primaryTextEl) {
      this.primaryTextEl.textContent = "";
      this.primaryTextEl.classList.add("streaming");
    }
    if (this.primaryErrorEl) {
      this.primaryErrorEl.textContent = "";
      this.primaryErrorEl.classList.add("olt-hidden");
    }
    if (this.primaryStatusEl) {
      this.primaryStatusEl.textContent = "Yenileniyor…";
    }
  }

  startComparison(requestId: string, label: string): void {
    this.secondaryRequestId = requestId;
    if (this.secondarySectionEl) {
      this.secondarySectionEl.classList.remove("olt-hidden");
    }
    if (this.secondaryBadgeEl) {
      this.secondaryBadgeEl.textContent = label;
    }
    if (this.secondaryStatusEl) {
      this.secondaryStatusEl.textContent = "Model yükleniyor…";
    }
    if (this.secondaryTextEl) {
      this.secondaryTextEl.textContent = "";
      this.secondaryTextEl.classList.add("streaming");
    }
    if (this.secondaryErrorEl) {
      this.secondaryErrorEl.textContent = "";
      this.secondaryErrorEl.classList.add("olt-hidden");
    }
  }

  setStatus(slot: SlotKey, requestId: string, text: string): void {
    if (!this.matchesRequest(slot, requestId)) return;
    const statusEl = slot === "primary" ? this.primaryStatusEl : this.secondaryStatusEl;
    if (statusEl) {
      statusEl.textContent = text;
    }
  }

  appendToken(slot: SlotKey, requestId: string, token: string): void {
    if (!this.matchesRequest(slot, requestId)) return;
    const textEl = slot === "primary" ? this.primaryTextEl : this.secondaryTextEl;
    const statusEl = slot === "primary" ? this.primaryStatusEl : this.secondaryStatusEl;
    if (textEl) {
      textEl.textContent = (textEl.textContent ?? "") + token;
    }
    if (statusEl && statusEl.textContent !== "Çevriliyor…") {
      statusEl.textContent = "Çevriliyor…";
    }
  }

  markDone(slot: SlotKey, requestId: string, meta: DoneMeta): void {
    if (!this.matchesRequest(slot, requestId)) return;
    const textEl = slot === "primary" ? this.primaryTextEl : this.secondaryTextEl;
    const statusEl = slot === "primary" ? this.primaryStatusEl : this.secondaryStatusEl;
    if (textEl) {
      textEl.classList.remove("streaming");
    }
    if (statusEl) {
      const langPrefix = meta.detectedSourceLang ? `${meta.detectedSourceLang.toUpperCase()} • ` : "";
      statusEl.textContent = meta.cached
        ? `${langPrefix}Önbellek`
        : `${langPrefix}${meta.durationMs}ms`;
    }
  }

  showError(slot: SlotKey, requestId: string, message: string): void {
    if (!this.matchesRequest(slot, requestId)) return;
    const textEl = slot === "primary" ? this.primaryTextEl : this.secondaryTextEl;
    const statusEl = slot === "primary" ? this.primaryStatusEl : this.secondaryStatusEl;
    const errorEl = slot === "primary" ? this.primaryErrorEl : this.secondaryErrorEl;
    if (textEl) {
      textEl.classList.remove("streaming");
    }
    if (statusEl) {
      statusEl.textContent = "Hata";
    }
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.remove("olt-hidden");
    }
    if (slot === "secondary" && this.compareBtnEl) {
      this.compareBtnEl.disabled = false;
    }
  }

  closeCard(): void {
    const cb = this.onCloseCb;
    this.teardownCardDomOnly();
    cb?.();
  }

  destroy(): void {
    this.hideTriggerPill();
    this.teardownCardDomOnly();
    this.host.remove();
  }

  private matchesRequest(slot: SlotKey, requestId: string): boolean {
    if (slot === "primary") {
      return this.primaryRequestId === requestId;
    }
    return this.secondaryRequestId === requestId;
  }

  private teardownCardDomOnly(): void {
    this.primaryRequestId = null;
    this.secondaryRequestId = null;
    this.onCloseCb = null;

    if (this.keydownHandler) {
      window.removeEventListener("keydown", this.keydownHandler, true);
      this.keydownHandler = null;
    }
    if (this.pointerDownHandler) {
      window.removeEventListener("mousedown", this.pointerDownHandler, true);
      this.pointerDownHandler = null;
    }
    if (this.cardEl) {
      this.cardEl.remove();
      this.cardEl = null;
    }
    this.primaryBadgeEl = null;
    this.primaryStatusEl = null;
    this.primaryTextEl = null;
    this.primaryErrorEl = null;
    this.compareBtnEl = null;
    this.secondarySectionEl = null;
    this.secondaryBadgeEl = null;
    this.secondaryStatusEl = null;
    this.secondaryTextEl = null;
    this.secondaryErrorEl = null;
  }

  private createCopyButton(getText: () => string): HTMLButtonElement {
    const DEFAULT_LABEL = "Kopyala";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "olt-btn";
    btn.setAttribute("data-action", "copy");
    btn.textContent = DEFAULT_LABEL;
    btn.title = "Çeviriyi kopyala";

    let resetTimer: ReturnType<typeof setTimeout> | null = null;
    const flashLabel = (tempLabel: string) => {
      if (resetTimer !== null) {
        clearTimeout(resetTimer);
      }
      btn.textContent = tempLabel;
      resetTimer = setTimeout(() => {
        resetTimer = null;
        btn.textContent = DEFAULT_LABEL;
      }, 1200);
    };

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const text = getText().trim();
      if (!text) return;
      if (!navigator.clipboard?.writeText) {
        flashLabel("Kopyalanamadı");
        return;
      }
      void navigator.clipboard
        .writeText(text)
        .then(() => {
          flashLabel("Kopyalandı ✓");
        })
        .catch(() => {
          flashLabel("Kopyalanamadı");
        });
    });

    return btn;
  }

  private enableDrag(handle: HTMLElement, card: HTMLElement): void {
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    handle.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest("button")) return;
      dragging = true;
      const rect = card.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      handle.setPointerCapture?.(e.pointerId);
    });

    handle.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const rect = card.getBoundingClientRect();
      const left = Math.min(Math.max(8, e.clientX - offsetX), Math.max(8, vw - rect.width - 8));
      const top = Math.min(Math.max(8, e.clientY - offsetY), Math.max(8, vh - rect.height - 8));
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    });

    const stop = () => {
      dragging = false;
    };
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  }
}
