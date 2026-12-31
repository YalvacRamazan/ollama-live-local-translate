export type PromptProfile = "auto" | "translategemma" | "tencent-hymt" | "generic-gemma";
export type ResolvedPromptProfile = Exclude<PromptProfile, "auto">;

export interface ModelInfo {
  name: string;
  size: number;
  modifiedAt: string;
  detectedProfile: ResolvedPromptProfile;
}

export interface ModelsResponse {
  models: ModelInfo[];
}

export interface HealthResponse {
  ok: true;
  ollamaReachable: boolean;
}

export interface TranslateRequest {
  text: string;
  model: string;
  profile: PromptProfile;
  sourceLang: string;
  targetLang: string;
  bypassCache: boolean;
}

export type SseEvent =
  | { type: "status"; phase: "loading" }
  | { type: "token"; text: string }
  | { type: "done"; cached: boolean; durationMs: number; model: string; profile: ResolvedPromptProfile }
  | { type: "error"; code: string; message: string };

export interface ModelSlotConfig {
  model: string;
  profile: PromptProfile;
  label: string;
}

export interface ExtensionSettings {
  bridgeUrl: string;
  bridgeToken: string;
  primarySlot: ModelSlotConfig;
  secondarySlot: ModelSlotConfig;
  sourceLang: string;
  targetLang: string;
  showSelectionButton: boolean;
}

export type SlotKey = "primary" | "secondary";

export type StreamPortRequest =
  | {
      action: "translate";
      requestId: string;
      text: string;
      slot: SlotKey;
      bypassCache?: boolean;
    }
  | {
      action: "cancel";
      requestId: string;
    };

export type StreamPortMessage = {
  requestId: string;
  slot: SlotKey;
  modelLabel?: string;
  detectedSourceLang?: string;
  event: SseEvent;
};

export type ContentCommand = {
  type: "TRIGGER_TRANSLATE";
  text: string;
  slot: SlotKey;
};

export type PopupRequest =
  | { type: "GET_HEALTH"; bridgeUrl?: string }
  | { type: "GET_MODELS"; bridgeUrl?: string; bridgeToken?: string; forceRefresh?: boolean };

export type PopupResponse<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; message: string };
