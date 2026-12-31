export interface AnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface BoxSize {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface FloatingPosition {
  left: number;
  top: number;
  placement: "below" | "above";
}

export function computeFloatingPosition(
  anchor: AnchorRect,
  box: BoxSize,
  viewport: ViewportSize,
  margin = 8,
): FloatingPosition {
  const gap = 8;

  const belowTop = anchor.bottom + gap;
  const aboveTop = anchor.top - box.height - gap;

  let placement: "below" | "above" = "below";
  let top = belowTop;

  if (belowTop + box.height + margin > viewport.height && aboveTop >= margin) {
    placement = "above";
    top = aboveTop;
  } else if (belowTop + box.height + margin > viewport.height) {
    // Clamp inside viewport when taller than both spaces
    top = Math.max(margin, viewport.height - box.height - margin);
  }

  top = Math.max(margin, top);

  const maxLeft = Math.max(margin, viewport.width - box.width - margin);
  const left = Math.min(Math.max(margin, anchor.left), maxLeft);

  return { left, top, placement };
}
