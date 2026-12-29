// preload.js — the only bridge between the simulator page and the desktop app.
// The page gets the functions below and nothing else of Electron or Node.js.
const { contextBridge, ipcRenderer } = require('electron');

// Updating (see main.js)
contextBridge.exposeInMainWorld('simUpdater', {
  info: () => ipcRenderer.invoke('update:info'),          // { version, shell, repo }
  check: () => ipcRenderer.invoke('update:check'),        // ask GitHub for the latest release
  apply: () => ipcRenderer.invoke('update:apply'),        // download it and reload
  openDownloadPage: () => ipcRenderer.invoke('update:open')
});

// AI features (see ai-main.js). The API key goes IN through setKey and never
// comes back out: status() only says whether one is saved and its last 4 characters.
contextBridge.exposeInMainWorld('simAI', {
  status: () => ipcRenderer.invoke('ai:status'),          // { hasKey, tail, model, encrypted }
  setKey: key => ipcRenderer.invoke('ai:setKey', key),
  clearKey: () => ipcRenderer.invoke('ai:clearKey'),
  setModel: id => ipcRenderer.invoke('ai:setModel', id),
  models: () => ipcRenderer.invoke('ai:models'),          // OpenRouter's public list of models
  chat: req => ipcRenderer.invoke('ai:chat', req),        // { messages, max } -> { ok, text } or { ok: false, error }
  openKeysPage: () => ipcRenderer.invoke('ai:openKeys')   // opens openrouter.ai/settings/keys in the browser
});
