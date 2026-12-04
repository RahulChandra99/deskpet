const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  position: () => ipcRenderer.invoke('position'),
  workArea: (x, y) => ipcRenderer.invoke('work-area', x, y),
  cursor: () => ipcRenderer.invoke('cursor'),
  move: (x, y) => ipcRenderer.send('move', x, y),
  clickThrough: (on) => ipcRenderer.send('click-through', on),
  reportState: (state) => ipcRenderer.send('state', state),
  onCommand: (cb) => ipcRenderer.on('command', (_e, cmd) => cb(cmd)),
});
