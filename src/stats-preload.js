const { contextBridge, ipcRenderer } = require('electron');

// The Stats window reads your focus history and can change three numbers.
// main.js checks every value before saving it.
contextBridge.exposeInMainWorld('desk', {
  getStats: () => ipcRenderer.invoke('stats'),
  onSettings: (cb) => ipcRenderer.on('settings', () => cb()),
  onFocus: (cb) => ipcRenderer.on('focus', () => cb()),
  set: (key, value) => ipcRenderer.send('option:set', key, value),
  close: () => window.close(),
});
