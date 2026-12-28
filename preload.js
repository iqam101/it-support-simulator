// preload.js — the only bridge between the simulator page and the desktop app.
// The page gets exactly four functions, all about updating. Nothing else of
// Electron or Node.js is reachable from the page.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('simUpdater', {
  info: () => ipcRenderer.invoke('update:info'),          // { version, shell, repo }
  check: () => ipcRenderer.invoke('update:check'),        // ask GitHub for the latest release
  apply: () => ipcRenderer.invoke('update:apply'),        // download it and reload
  openDownloadPage: () => ipcRenderer.invoke('update:open')
});
