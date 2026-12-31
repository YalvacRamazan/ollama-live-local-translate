import type { ModelInfo } from "@ollama-live-translate/shared";

export interface SuggestedSlots {
  primaryModel: string;
  secondaryModel: string;
}

export function suggestModelSlots(
  models: ModelInfo[],
  currentPrimary: string,
  currentSecondary: string,
): SuggestedSlots {
  const names = new Set(models.map((m) => m.name));

  let primaryModel = names.has(currentPrimary) ? currentPrimary : "";
  let secondaryModel = names.has(currentSecondary) ? currentSecondary : "";

  if (!primaryModel) {
    const gemmaCandidate =
      models.find((m) => m.detectedProfile === "translategemma") ??
      models.find((m) => m.name.toLowerCase().includes("gemma")) ??
      models[0];
    primaryModel = gemmaCandidate?.name ?? "";
  }

  if (!secondaryModel) {
    const tencentCandidate =
      models.find((m) => m.detectedProfile === "tencent-hymt" && m.name !== primaryModel) ??
      models.find((m) => m.name !== primaryModel);
    secondaryModel = tencentCandidate?.name ?? "";
  }

  return { primaryModel, secondaryModel };
}

export async function syncDiscoveredModelSlots(
  models: ModelInfo[],
  current: SuggestedSlots,
  persistFn: (slots: SuggestedSlots) => Promise<void>,
): Promise<SuggestedSlots & { changed: boolean }> {
  const suggested = suggestModelSlots(models, current.primaryModel, current.secondaryModel);
  const changed =
    suggested.primaryModel !== current.primaryModel ||
    suggested.secondaryModel !== current.secondaryModel;

  if (changed) {
    await persistFn(suggested);
  }

  return { ...suggested, changed };
}
