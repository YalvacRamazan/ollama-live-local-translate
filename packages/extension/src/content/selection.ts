import { MAX_TEXT_CHARS, MIN_TEXT_CHARS } from "@ollama-live-translate/shared";
import type { AnchorRect } from "./positioning.js";

export interface SelectionSnapshot {
  text: string;
  rect: AnchorRect;
}

function isInsideElement(node: Node | null, container: Element | null): boolean {
  if (!node || !container) return false;
  let current: Node | null = node;
  while (current) {
    if (current === container) return true;
    current = current.parentNode;
  }
  return false;
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const htmlEl = el as HTMLElement;
  if (htmlEl.isContentEditable === true) return true;
  const attr = el.getAttribute?.("contenteditable");
  return attr === "" || attr === "true" || attr === "plaintext-only";
}

function isInsideContentEditable(node: Node | null): boolean {
  let current: Node | null = node;
  while (current) {
    if (current.nodeType === 1 && isEditableElement(current as Element)) {
      return true;
    }
    current = current.parentNode;
  }
  return false;
}

function isPasswordElement(el: Element | null): boolean {
  if (!el) return false;
  return el.tagName === "INPUT" && (el as HTMLInputElement).type.toLowerCase() === "password";
}

export function extractValidSelection(
  doc: Document,
  ignoredHost: Element | null,
): SelectionSnapshot | null {
  if (isPasswordElement(doc.activeElement) || isEditableElement(doc.activeElement)) {
    return null;
  }

  const sel = doc.defaultView?.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
    return null;
  }

  if (
    isInsideElement(sel.anchorNode, ignoredHost) ||
    isInsideElement(sel.focusNode, ignoredHost) ||
    isInsideContentEditable(sel.anchorNode) ||
    isInsideContentEditable(sel.focusNode)
  ) {
    return null;
  }

  const text = sel.toString().trim();
  if (text.length < MIN_TEXT_CHARS || text.length > MAX_TEXT_CHARS) {
    return null;
  }

  const range = sel.getRangeAt(0);
  const rawRect = range.getBoundingClientRect();

  // Fallback when range rect collapses to 0 (e.g. textarea/input or weird DOM nodes)
  if (rawRect.width === 0 && rawRect.height === 0 && rawRect.left === 0 && rawRect.top === 0) {
    return null;
  }

  return {
    text,
    rect: {
      left: rawRect.left,
      top: rawRect.top,
      right: rawRect.right,
      bottom: rawRect.bottom,
      width: rawRect.width,
      height: rawRect.height,
    },
  };
}
