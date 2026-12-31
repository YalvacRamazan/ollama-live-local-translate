export interface BrowserPort {
  name: string;
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: {
    addListener(cb: (message: unknown) => void): void;
    removeListener(cb: (message: unknown) => void): void;
  };
  onDisconnect: {
    addListener(cb: () => void): void;
    removeListener(cb: () => void): void;
  };
}

export interface DetectedLanguageResult {
  isReliable: boolean;
  languages: Array<{ language: string; percentage: number }>;
}

export interface MessageSender {
  tab?: { id?: number };
  url?: string;
  id?: string;
}

export interface BrowserApi {
  storage: {
    local: {
      get(keys?: string | string[] | Record<string, unknown>): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };
    onChanged: {
      addListener(
        cb: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void,
      ): void;
    };
  };
  runtime: {
    getURL(path?: string): string;
    connect(connectInfo: { name: string }): BrowserPort;
    sendMessage<T = unknown>(message: unknown): Promise<T>;
    onConnect: {
      addListener(cb: (port: BrowserPort) => void): void;
    };
    onMessage: {
      addListener(
        cb: (message: unknown, sender: MessageSender) => Promise<unknown> | unknown | void,
      ): void;
    };
    onInstalled: {
      addListener(cb: (details: { reason: string }) => void): void;
    };
    onStartup: {
      addListener(cb: () => void): void;
    };
  };
  contextMenus: {
    removeAll(): Promise<void>;
    create(createProperties: {
      id: string;
      parentId?: string;
      title: string;
      contexts: string[];
    }): void;
    onClicked: {
      addListener(
        cb: (
          info: { menuItemId: string | number; selectionText?: string; frameId?: number },
          tab?: { id?: number },
        ) => void,
      ): void;
    };
  };
  tabs: {
    sendMessage(tabId: number, message: unknown, options?: { frameId?: number }): Promise<unknown>;
  };
  scripting: {
    executeScript(injection: {
      target: { tabId: number; frameIds?: number[] };
      files: string[];
    }): Promise<unknown>;
  };
  i18n: {
    detectLanguage(text: string): Promise<DetectedLanguageResult>;
  };
}

export function getBrowser(): BrowserApi {
  const api = (globalThis as unknown as { browser?: BrowserApi; chrome?: BrowserApi }).browser
    ?? (globalThis as unknown as { chrome?: BrowserApi }).chrome;
  if (!api) {
    throw new Error("WebExtension browser API is unavailable in this environment.");
  }
  return api;
}
