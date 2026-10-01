// Thin wrapper over the Electron preload bridge with browser fallbacks.

interface NativeBridge {
  isElectron: boolean;
  platform: string;
  loadSettings(): Promise<Record<string, unknown>>;
  saveSettings(data: unknown): Promise<boolean>;
  setFullscreen(value: boolean): Promise<boolean>;
  getFullscreen(): Promise<boolean>;
  onFullscreenChange(cb: (value: boolean) => void): () => void;
  quit(): void;
}

declare global {
  interface Window {
    ebNative?: NativeBridge;
  }
}

const LS_KEY = 'elemental-brawl-settings';

export const native = {
  get isElectron(): boolean {
    return !!window.ebNative?.isElectron;
  },

  async loadSettings(): Promise<Record<string, unknown>> {
    if (window.ebNative) {
      try {
        return (await window.ebNative.loadSettings()) || {};
      } catch {
        return {};
      }
    }
    try {
      return JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    } catch {
      return {};
    }
  },

  async saveSettings(data: unknown): Promise<void> {
    if (window.ebNative) {
      try {
        await window.ebNative.saveSettings(data);
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data));
    } catch {
      /* storage may be blocked */
    }
  },

  async setFullscreen(value: boolean): Promise<void> {
    if (window.ebNative) {
      await window.ebNative.setFullscreen(value);
      return;
    }
    try {
      if (value && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      else if (!value && document.fullscreenElement) await document.exitFullscreen();
    } catch {
      /* needs user gesture in browsers */
    }
  },

  onFullscreenChange(cb: (value: boolean) => void): void {
    if (window.ebNative) {
      window.ebNative.onFullscreenChange(cb);
    } else {
      document.addEventListener('fullscreenchange', () => cb(!!document.fullscreenElement));
    }
  },

  quit(): void {
    if (window.ebNative) window.ebNative.quit();
    else window.close();
  },
};
