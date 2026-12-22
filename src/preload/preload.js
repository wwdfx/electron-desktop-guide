const { contextBridge, ipcRenderer } = require('electron');

/**
 * The preload script runs in an isolated world with access to a narrow slice
 * of Node/Electron. It exposes a fixed, named API to the page. The renderer
 * never gets `require`, `ipcRenderer`, or filesystem access.
 */
contextBridge.exposeInMainWorld('electronGuide', {
  getInfo: () => ipcRenderer.invoke('app:info'),
  openFile: () => ipcRenderer.invoke('dialog:openFile'),
  saveSecret: (value) => ipcRenderer.invoke('keychain:save', value),
  readSecret: () => ipcRenderer.invoke('keychain:read'),
  notify: (body) => ipcRenderer.invoke('notify:show', body),
  setBadge: (text) => ipcRenderer.invoke('dock:badge', text),
  setTheme: (dark) => ipcRenderer.invoke('theme:set', dark),
  openUserData: () => ipcRenderer.invoke('shell:openUserData'),
  quit: () => ipcRenderer.invoke('app:quit'),
  onThemeChanged: (callback) => {
    const listener = (_event, dark) => callback(dark);
    ipcRenderer.on('theme:changed', listener);
    return () => ipcRenderer.removeListener('theme:changed', listener);
  }
});
