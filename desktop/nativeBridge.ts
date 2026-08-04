import { invoke, isTauri } from "@tauri-apps/api/core";

export type ExportKind = "screenshots" | "videos";

export interface NativeBridge {
  readonly available: boolean;
  readSavedGame(slot: string): Promise<string | null>;
  writeSavedGame(slot: string, contents: string): Promise<void>;
  getExportDirectory(kind: ExportKind): Promise<string | null>;
  setFullscreen(enabled: boolean): Promise<void>;
  getDiagnosticLogPath(): Promise<string | null>;
  appendDiagnosticLog(message: string): Promise<void>;
}

declare global {
  interface Window {
    __GLOAM_NATIVE__?: NativeBridge;
  }
}

function browserStorageKey(slot: string): string {
  return `gloam-coast-desktop-save:${slot}`;
}

function createBrowserFallback(): NativeBridge {
  return Object.freeze({
    available: false,
    async readSavedGame(slot: string) {
      return window.localStorage.getItem(browserStorageKey(slot));
    },
    async writeSavedGame(slot: string, contents: string) {
      window.localStorage.setItem(browserStorageKey(slot), contents);
    },
    async getExportDirectory() {
      return null;
    },
    async setFullscreen(enabled: boolean) {
      if (enabled && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!enabled && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    },
    async getDiagnosticLogPath() {
      return null;
    },
    async appendDiagnosticLog(message: string) {
      console.error(message);
    },
  });
}

function createTauriBridge(): NativeBridge {
  return Object.freeze({
    available: true,
    readSavedGame(slot: string) {
      return invoke<string | null>("read_saved_game", { slot });
    },
    writeSavedGame(slot: string, contents: string) {
      return invoke<void>("write_saved_game_atomic", { slot, contents });
    },
    getExportDirectory(kind: ExportKind) {
      return invoke<string>("export_directory", { kind });
    },
    setFullscreen(enabled: boolean) {
      return invoke<void>("set_fullscreen", { enabled });
    },
    getDiagnosticLogPath() {
      return invoke<string>("diagnostic_log_path");
    },
    appendDiagnosticLog(message: string) {
      return invoke<void>("append_diagnostic_log", { message });
    },
  });
}

export function installNativeBridge(): NativeBridge {
  const bridge = isTauri() ? createTauriBridge() : createBrowserFallback();
  Object.defineProperty(window, "__GLOAM_NATIVE__", {
    configurable: false,
    enumerable: false,
    writable: false,
    value: bridge,
  });
  return bridge;
}
