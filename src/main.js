const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, session, systemPreferences, Notification, shell } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const Sprites = require('./sprites');

const WIN_W = 128;
const WIN_H = 130;
const isMac = process.platform === 'darwin';

let win;
let tray;
let napping = false;

// ---------- features and settings, saved between launches ----------
// Every feature gets a switch in the tray menu, on by default.
// To add one: add a line here, then check settings.<key> wherever the feature runs.
// `allow` runs before switching on and can refuse (e.g. mic permission).
const FEATURES = [
  { key: 'claudeNotes', label: 'Tell me when Claude is done', on: true },
  { key: 'allScreens', label: 'Walk across all screens', on: true },
  { key: 'sound', label: 'Sounds', on: true },
  { key: 'listen', label: 'Listen to mic', on: true, allow: () => micAllowed() },
];
const DEFAULTS = {
  ...Object.fromEntries(FEATURES.map((f) => [f.key, f.on])),
  hideIdle: false, // an option of claudeNotes, not a feature of its own
  // Look and name, set in the Customise window.
  petName: 'Mochi',
  species: 'cat',
  coat: 'cream',
  accessory: 'none',
  accent: 'red',
};

// What the Customise window may change, and what counts as a valid value.
const LOOK = {
  petName: (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 20,
  species: (v) => v in Sprites.SPECIES,
  coat: (v) => v in Sprites.COATS,
  accessory: (v) => v in Sprites.ACCESSORIES,
  accent: (v) => v in Sprites.ACCENTS,
};
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { ...DEFAULTS };

function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch {
    settings = { ...DEFAULTS };
  }
}

function setSetting(key, value) {
  settings[key] = value;
  if (tray && key in LOOK) {
    tray.setImage(trayIcon());
    tray.setToolTip(settings.petName);
  }
  if (customiseWin && !customiseWin.isDestroyed()) customiseWin.webContents.send('settings', settings);
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  if (win && !win.isDestroyed()) win.webContents.send('settings', settings);
  if (tray) tray.setContextMenu(buildMenu());
}

// macOS asks the user once. Windows handles it in Settings > Privacy > Microphone.
async function micAllowed() {
  if (!isMac) return true;
  if (systemPreferences.getMediaAccessStatus('microphone') === 'granted') return true;
  return systemPreferences.askForMediaAccess('microphone');
}

// One settings folder whether it runs from source (npm start) or as DeskPet.app.
app.setName('DeskPet');
app.setPath('userData', path.join(app.getPath('appData'), 'DeskPet'));
// Carry settings over from before the rename to DeskPet.
const oldSettings = path.join(app.getPath('appData'), 'desk-cat', 'settings.json');
if (!fs.existsSync(settingsFile()) && fs.existsSync(oldSettings)) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.copyFileSync(oldSettings, settingsFile());
}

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
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Start click-through; the renderer turns it off while the mouse is over the cat.
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'index.html'), process.env.DESKPET_DEBUG ? { query: { debug: '1' } } : {});
  // DESKPET_DEBUG=1 npm start prints the renderer's console (mic levels) to the terminal.
  if (process.env.DESKPET_DEBUG) win.webContents.on('console-message', (e) => console.log('[cat]', e.message));
}

// Tray icon: the cat's face drawn from the sprite at 2x.
// Tray icon: your pet's face, drawn from its sprite at 2x for sharp Retina menus.
function trayIcon() {
  const rows = Sprites.face({ species: settings.species, accessory: settings.accessory });
  const pal = Sprites.palette(settings.coat, settings.accent);
  const size = 36; // 18pt at scale factor 2
  const headRows = rows.length;
  const scale = headRows * 2 > size ? 1 : 2;
  const top = Math.round((size - headRows * scale) / 2);
  const left = Math.round((size - Sprites.HEAD_W * scale) / 2);
  const buf = Buffer.alloc(size * size * 4);
  for (let r = 0; r < headRows; r++) {
    for (let c = 0; c < Sprites.HEAD_W; c++) {
      const ch = rows[r][c];
      if (ch === '.') continue;
      const [R, G, B] = [1, 3, 5].map((i) => parseInt(pal[ch].slice(i, i + 2), 16));
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const i = ((top + r * scale + dy) * size + left + c * scale + dx) * 4;
          buf[i] = B; buf[i + 1] = G; buf[i + 2] = R; buf[i + 3] = 255; // BGRA
        }
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 2 });
}

// ---------- Customise window ----------
let customiseWin = null;

function openCustomise() {
  if (customiseWin && !customiseWin.isDestroyed()) {
    customiseWin.show();
    customiseWin.focus();
    return;
  }
  customiseWin = new BrowserWindow({
    width: 380,
    height: 640,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: `Customise ${settings.petName}`,
    backgroundColor: '#fbf6ee',
    webPreferences: { preload: path.join(__dirname, 'customise-preload.js') },
  });
  customiseWin.setMenuBarVisibility(false);
  customiseWin.loadFile(path.join(__dirname, 'customise.html'));
  if (isMac) app.focus({ steal: true });
  customiseWin.on('closed', () => { customiseWin = null; });
}

ipcMain.on('customise:set', (_e, key, value) => {
  if (!(key in LOOK) || !LOOK[key](value)) return; // ignore anything unexpected
  setSetting(key, key === 'petName' ? value.trim() : value);
  if (key === 'petName' && customiseWin) customiseWin.setTitle(`Customise ${settings.petName}`);
});

function buildMenu() {
  const login = app.getLoginItemSettings().openAtLogin;
  return Menu.buildFromTemplate([
    { label: settings.petName, enabled: false },
    { label: `Customise ${settings.petName}...`, click: openCustomise },
    { type: 'separator' },
    { label: napping ? 'Wake up' : 'Take a nap', click: () => send(napping ? 'wake' : 'nap') },
    { label: 'Call cat here', click: () => send('come') },
    { type: 'separator' },
    ...FEATURES.map((f) => ({
      label: f.label,
      type: 'checkbox',
      checked: settings[f.key],
      click: async (i) => setSetting(f.key, i.checked && (!f.allow || (await f.allow()))),
    })),
    {
      label: 'Hide until Claude needs me',
      type: 'checkbox',
      checked: settings.hideIdle,
      enabled: settings.claudeNotes,
      click: (i) => setSetting('hideIdle', i.checked),
    },
    { type: 'separator' },
    {
      label: 'Open at login',
      type: 'checkbox',
      checked: login,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: 'Quit DeskPet', click: () => app.quit() },
  ]);
}

function send(cmd) {
  if (win && !win.isDestroyed()) win.webContents.send('command', cmd);
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip(settings.petName);
  tray.setContextMenu(buildMenu());
}

ipcMain.handle('position', () => {
  const [x, y] = win.getPosition();
  return { x, y, w: WIN_W, h: WIN_H };
});

ipcMain.handle('displays', () => {
  const areas = screen.getAllDisplays().map((d) => d.workArea);
  // DESKPET_FAKE_SCREENS=1 splits one screen into two with different floors,
  // for testing the walk between monitors without a second monitor.
  if (process.env.DESKPET_FAKE_SCREENS && areas.length === 1) {
    const a = areas[0];
    const half = Math.floor(a.width / 2);
    return [
      { x: a.x, y: a.y, width: half, height: a.height },
      { x: a.x + half, y: a.y, width: a.width - half, height: a.height - 200 },
    ];
  }
  return areas;
});

ipcMain.handle('cursor', () => screen.getCursorScreenPoint());

ipcMain.on('move', (_e, x, y) => {
  if (win && !win.isDestroyed()) win.setPosition(Math.round(x), Math.round(y));
});

ipcMain.on('click-through', (_e, on) => {
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(on, { forward: true });
});

ipcMain.handle('settings', () => settings);

ipcMain.on('set-visible', (_e, on) => {
  if (!win || win.isDestroyed()) return;
  if (on) {
    win.showInactive(); // don't steal focus from whatever you're typing in
    win.setAlwaysOnTop(true, 'screen-saver');
    if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } else win.hide();
});

// Clicking the cat while it's holding a Claude message brings the Claude app forward.
ipcMain.on('focus-claude', () => {
  shell.openExternal('claude://').catch(() => {});
});

// ---------- Claude Code hooks ----------
// Claude Code's Stop and Notification hooks POST their JSON here (see README).
// Only listens on 127.0.0.1, so nothing outside this computer can reach it.
const HOOK_PORT = 47321;

function hookToNote(body) {
  const project = body.cwd ? path.basename(body.cwd) : 'Claude';
  if (body.hook_event_name === 'Notification') return { kind: 'needs', project, message: body.message || '' };
  if (body.hook_event_name === 'Stop') return { kind: 'done', project };
  return null;
}

function startHookServer() {
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/claude') {
      res.writeHead(404).end();
      return;
    }
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 256 * 1024) req.destroy(); // hook payloads are small
    });
    req.on('end', () => {
      res.writeHead(204).end();
      let body;
      try { body = JSON.parse(raw); } catch { return; }
      const note = hookToNote(body);
      if (note && settings.claudeNotes && win && !win.isDestroyed()) win.webContents.send('claude', note);
    });
  });
  server.on('error', (err) => console.warn(`Hook listener on port ${HOOK_PORT} failed: ${err.message}`));
  server.listen(HOOK_PORT, '127.0.0.1');
}

ipcMain.on('mic-failed', () => {
  setSetting('listen', false);
  new Notification({
    title: `${settings.petName} can't hear you`,
    body: isMac
      ? 'Allow microphone access in System Settings > Privacy & Security > Microphone, then turn on Listen to mic.'
      : 'Allow microphone access in Settings > Privacy & security > Microphone, then turn on Listen to mic.',
  }).show();
});

ipcMain.on('state', (_e, state) => {
  const next = state === 'sleep';
  if (next !== napping) {
    napping = next;
    tray.setContextMenu(buildMenu());
  }
});

app.whenReady().then(async () => {
  if (isMac) app.dock.hide();
  loadSettings();
  // The cat's page is the only thing we load, so it may use the mic and nothing else.
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media'));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => perm === 'media');
  // Start everything before asking about the mic. On first launch macOS shows a
  // prompt and askForMediaAccess waits for it, so asking first left the pet
  // and the Claude listener dead until someone clicked Allow.
  const askMic = settings.listen && isMac && systemPreferences.getMediaAccessStatus('microphone') !== 'granted';
  if (askMic) settings.listen = false; // paused in memory only, not saved
  createWindow();
  createTray();
  startHookServer();
  if (askMic) setSetting('listen', await micAllowed());
  if (process.env.DESKPET_CUSTOMISE) openCustomise(); // for testing without clicking the tray
  screen.on('display-metrics-changed', () => send('screens-changed'));
  screen.on('display-removed', () => send('screens-changed'));
  screen.on('display-added', () => send('screens-changed'));
});

app.on('window-all-closed', () => app.quit());
