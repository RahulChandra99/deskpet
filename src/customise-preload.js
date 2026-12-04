const { contextBridge, ipcRenderer } = require('electron');

// The Customise window can read settings and change only each pet's look and name.
// main.js checks every value before saving it.
contextBridge.exposeInMainWorld('desk', {
  getSettings: () => ipcRenderer.invoke('settings'),
  onSettings: (cb) => ipcRenderer.on('settings', (_e, s) => cb(s)),
  set: (pet, key, value) => ipcRenderer.send('customise:set', pet, key, value),
  close: () => window.close(),
});
