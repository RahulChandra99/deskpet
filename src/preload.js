const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  position: () => ipcRenderer.invoke('position'),
  displays: () => ipcRenderer.invoke('displays'),
  cursor: () => ipcRenderer.invoke('cursor'),
  move: (x, y) => ipcRenderer.send('move', x, y),
  clickThrough: (on) => ipcRenderer.send('click-through', on),
  reportState: (state) => ipcRenderer.send('state', state),
  onCommand: (cb) => ipcRenderer.on('command', (_e, cmd, arg) => cb(cmd, arg)),
  getSettings: () => ipcRenderer.invoke('settings'),
  onSettings: (cb) => ipcRenderer.on('settings', (_e, s) => cb(s)),
  micFailed: () => ipcRenderer.send('mic-failed'),
  setVisible: (on) => ipcRenderer.send('set-visible', on),
  focusClaude: () => ipcRenderer.send('focus-claude'),
  onClaude: (cb) => ipcRenderer.on('claude', (_e, note) => cb(note)),
  getHealth: () => ipcRenderer.invoke('health'),
  onHealth: (cb) => ipcRenderer.on('health', (_e, h) => cb(h)),
  trayIcon: (base64) => ipcRenderer.send('tray-icon', base64),
  greet: () => ipcRenderer.send('greet'),
});
