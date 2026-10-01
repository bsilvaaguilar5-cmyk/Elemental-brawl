// Exposes a tiny, safe bridge from the game to the Electron main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ebNative', {
  isElectron: true,
  platform: process.platform,
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (data) => ipcRenderer.invoke('settings:save', data),
  setFullscreen: (value) => ipcRenderer.invoke('fullscreen:set', value),
  getFullscreen: () => ipcRenderer.invoke('fullscreen:get'),
  onFullscreenChange: (cb) => {
    const handler = (_e, value) => cb(value);
    ipcRenderer.on('fullscreen:changed', handler);
    return () => ipcRenderer.removeListener('fullscreen:changed', handler);
  },
  quit: () => ipcRenderer.send('app:quit'),
});
