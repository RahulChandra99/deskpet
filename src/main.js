const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage } = require('electron');
const path = require('path');
const Sprites = require('./sprites');

const WIN_W = 120;
const WIN_H = 110;
const isMac = process.platform === 'darwin';

let win;
let tray;
let napping = false;

if (!app.requestSingleInstanceLock()) app.quit();

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x: Math.round(workArea.x + workArea.width / 2 - WIN_W / 2),
    y: workArea.y + workArea.height - WIN_H,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    // A panel on macOS can float over full-screen apps.
    ...(isMac ? { type: 'panel' } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Start click-through; the renderer turns it off while the mouse is over the cat.
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'index.html'));
}

// Tray icon: the cat's face drawn from the sprite at 2x.
function trayIcon() {
  const rows = Sprites.build({ legs: 'loaf' });
  const size = 22;
  const scale = 2;
  const buf = Buffer.alloc(size * size * 4);
  // Face is columns 14-23, rows 1-8 of the loaf frame.
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 10; c++) {
      const ch = rows[r + 1][c + 14];
      if (ch === '.') continue;
      const hex = Sprites.COLORS[ch];
      const [R, G, B] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const x = 1 + c * scale + dx;
          const y = 3 + r * scale + dy;
          const i = (y * size + x) * 4;
          buf[i] = B; buf[i + 1] = G; buf[i + 2] = R; buf[i + 3] = 255; // BGRA
        }
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function buildMenu() {
  const login = app.getLoginItemSettings().openAtLogin;
  return Menu.buildFromTemplate([
    { label: napping ? 'Wake up' : 'Take a nap', click: () => send(napping ? 'wake' : 'nap') },
    { label: 'Call cat here', click: () => send('come') },
    { type: 'separator' },
    {
      label: 'Open at login',
      type: 'checkbox',
      checked: login,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: 'Quit DeskCat', click: () => app.quit() },
  ]);
}

function send(cmd) {
  if (win && !win.isDestroyed()) win.webContents.send('command', cmd);
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip('DeskCat');
  tray.setContextMenu(buildMenu());
}

ipcMain.handle('position', () => {
  const [x, y] = win.getPosition();
  return { x, y, w: WIN_W, h: WIN_H };
});

ipcMain.handle('work-area', (_e, x, y) => screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea);

ipcMain.handle('cursor', () => screen.getCursorScreenPoint());

ipcMain.on('move', (_e, x, y) => {
  if (win && !win.isDestroyed()) win.setPosition(Math.round(x), Math.round(y));
});

ipcMain.on('click-through', (_e, on) => {
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(on, { forward: true });
});

ipcMain.on('state', (_e, state) => {
  const next = state === 'sleep';
  if (next !== napping) {
    napping = next;
    tray.setContextMenu(buildMenu());
  }
});

app.whenReady().then(() => {
  if (isMac) app.dock.hide();
  createWindow();
  createTray();
  screen.on('display-metrics-changed', () => send('screens-changed'));
  screen.on('display-removed', () => send('screens-changed'));
});

app.on('window-all-closed', () => app.quit());
