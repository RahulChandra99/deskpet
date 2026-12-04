const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  position: () => ipcRenderer.invoke('position'),
  displays: () => ipcRenderer.invoke('displays'),
  cursor: () => ipcRenderer.invoke('cursor'),
  move: (x, y) => ipcRenderer.send('move', x, y),
  clickThrough: (on) => ipcRenderer.send('click-through', on),
  reportState: (state) => ipcRenderer.send('state', state),
  onCommand: (cb) => ipcRenderer.on('command', (_e, cmd) => cb(cmd)),
  getSettings: () => ipcRenderer.invoke('settings'),
  onSettings: (cb) => ipcRenderer.on('settings', (_e, s) => cb(s)),
  micFailed: () => ipcRenderer.send('mic-failed'),
});
