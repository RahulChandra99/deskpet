const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, session, systemPreferences, Notification, shell, powerMonitor, globalShortcut } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const Art = require('./art');
const Doom = require('./doomscroll');
const Input = require('./input');

// The pet's window. Small/Large scale the whole thing.
const SIZES = { small: 0.75, normal: 1, large: 1.35 };
const scale = () => SIZES[settings.size] || 1;
const winW = () => Math.round(150 * scale());
const winH = () => Math.round(170 * scale());
const isMac = process.platform === 'darwin';

const wins = [null, null]; // your pet, and the second pet
const petStates = ['sit', 'sit'];
let tray;

// ---------- features and settings, saved between launches ----------
// Every feature gets a switch in the tray menu, on by default (bar the second pet).
// To add one: add a line here, then check settings.<key> wherever the feature runs.
// `allow` runs before switching on and can refuse (e.g. mic permission).
const FEATURES = [
  { key: 'claudeNotes', label: 'Tell me when Claude is done', on: true },
  { key: 'typing', label: 'Type along with me', on: true, allow: () => keysAllowed() },
  { key: 'keySounds', label: 'Key sounds', on: true },
  { key: 'eyes', label: 'Eyes follow the mouse', on: true },
  { key: 'focus', label: 'Focus timer', on: true },
  { key: 'doomHealth', label: 'Doomscroll health', on: true },
  { key: 'swatTabs', label: 'Close doomscroll tabs', on: true },
  { key: 'roam', label: 'Wander anywhere', on: true },
  { key: 'chase', label: 'Chase the mouse', on: true },
  // The one switch that starts off: you asked for one pet by default.
  { key: 'secondPet', label: 'Bring a second pet', on: false },
  { key: 'allScreens', label: 'Walk across all screens', on: true },
  { key: 'sound', label: 'Sounds', on: true },
  { key: 'listen', label: 'Listen to mic', on: true, allow: () => micAllowed() },
];
const PET_DEFAULTS = [
  { petName: 'Mochi', species: 'puppy', coat: 'cream', hat: 'none', face: 'none', neck: 'bandana', accent: 'red' },
  { petName: 'Biscuit', species: 'cat', coat: 'tabby', hat: 'none', face: 'none', neck: 'collar', accent: 'blue' },
];
const DEFAULTS = {
  ...Object.fromEntries(FEATURES.map((f) => [f.key, f.on])),
  hideIdle: false, // an option of claudeNotes, not a feature of its own
  pets: PET_DEFAULTS,
  health: 100,
  // Plain settings, not features: they live in their own menu sections.
  locked: false, // clicks go straight through the pet
  size: 'normal',
  opacity: 1,
  greenScreen: false,
  focusMinutes: 25,
  breakMinutes: 5,
  dailyGoal: 50, // minutes of focus a day that keep your streak going
  stats: {}, // { 'YYYY-MM-DD': { focus: minutes, doom: minutes } }
};
// The options the Focus menu and Stats window may change, and what's valid.
const OPTIONS = {
  focusMinutes: (v) => Number.isInteger(v) && v >= 5 && v <= 120,
  breakMinutes: (v) => Number.isInteger(v) && v >= 1 && v <= 30,
  dailyGoal: (v) => Number.isInteger(v) && v >= 5 && v <= 600,
  size: (v) => v in SIZES,
  opacity: (v) => typeof v === 'number' && v >= 0.3 && v <= 1,
};

// What the Customise window may change for each pet, and what counts as valid.
const LOOK = {
  petName: (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 20,
  species: (v) => v in Art.SPECIES,
  coat: (v) => v in Art.COATS,
  hat: (v) => v in Art.HATS,
  face: (v) => v in Art.FACES,
  neck: (v) => v in Art.NECKS,
  accent: (v) => v in Art.ACCENTS,
};
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = structuredClone(DEFAULTS);

function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch {}
  // Older versions kept one pet's look at the top level. Those were the pixel
  // cat's defaults, so they're dropped in favour of the new pets.
  for (const k of Object.keys(LOOK)) delete saved[k];
  const pets = PET_DEFAULTS.map((d, i) => {
    const p = { ...d, ...(saved.pets?.[i] || {}) };
    // One accessory became three slots.
    if (p.accessory) {
      if (p.accessory === 'bow' || p.accessory === 'flower') p.hat = p.accessory;
      if (p.accessory === 'collar') p.neck = 'collar';
      delete p.accessory;
    }
    for (const [k, ok] of Object.entries(LOOK)) if (!ok(p[k])) p[k] = d[k];
    return p;
  });
  settings = { ...structuredClone(DEFAULTS), ...saved, pets };
  if (typeof settings.health !== 'number') settings.health = 100;
  for (const [k, ok] of Object.entries(OPTIONS)) if (!ok(settings[k])) settings[k] = DEFAULTS[k];
  if (!settings.stats || typeof settings.stats !== 'object') settings.stats = {};
}

function save() {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
}

function broadcast(channel, data) {
  for (const w of [...wins, customiseWin, statsWin]) if (w && !w.isDestroyed()) w.webContents.send(channel, data);
}

function setSetting(key, value) {
  settings[key] = value;
  save();
  broadcast('settings', settings);
  if (key === 'secondPet') value ? createPet(1) : closePet(1);
  if (key === 'doomHealth') value ? Doom.start(onDoomTick) : Doom.stop();
  if (key === 'typing') value ? startTyping() : Input.stop();
  if (key === 'focus' && !value) stopFocus();
  if (key === 'size') { closePet(0); closePet(1); createPet(0); if (settings.secondPet) createPet(1); }
  if (key === 'opacity') for (const w of wins) if (w && !w.isDestroyed()) w.setOpacity(value);
  if (tray) tray.setContextMenu(buildMenu());
}

function setPetLook(i, key, value) {
  settings.pets[i] = { ...settings.pets[i], [key]: value };
  save();
  broadcast('settings', settings);
  if (tray) {
    tray.setToolTip(settings.pets[0].petName);
    tray.setContextMenu(buildMenu());
  }
}

// macOS asks the user once. Windows handles it in Settings > Privacy > Microphone.
async function micAllowed() {
  if (!isMac) return true;
  if (systemPreferences.getMediaAccessStatus('microphone') === 'granted') return true;
  return systemPreferences.askForMediaAccess('microphone');
}

// ---------- typing along ----------
// macOS only shows other apps' keys to apps you've allowed under Accessibility.
// Asking opens System Settings; then we wait for you to tick DeskPet.
let axWait = null;
function keysAllowed() {
  if (!isMac || systemPreferences.isTrustedAccessibilityClient(false)) return true;
  systemPreferences.isTrustedAccessibilityClient(true); // shows the prompt
  if (!axWait) {
    // Keep checking however long it takes; it's one cheap call every 2 seconds.
    axWait = setInterval(() => {
      if (systemPreferences.isTrustedAccessibilityClient(false) || !settings.typing) {
        clearInterval(axWait);
        axWait = null;
        if (settings.typing) startTyping();
      }
    }, 2000);
  }
  return true; // stays on; the hook starts once you've allowed it
}

function startTyping() {
  if (isMac && !systemPreferences.isTrustedAccessibilityClient(false)) return;
  const ok = Input.start((kind, data) => {
    for (const w of wins) if (w && !w.isDestroyed()) w.webContents.send('input', kind, data);
  });
  if (process.env.DESKPET_DEBUG) console.log(`[input] hook ${ok ? 'running' : 'failed'}`);
}

// One settings folder whether it runs from source (npm start) or as DeskPet.app.
app.setName('DeskPet');
app.setPath('userData', path.join(app.getPath('appData'), 'DeskPet'));

if (!app.requestSingleInstanceLock()) app.quit();

// ---------- pet windows ----------
function createPet(i) {
  if (wins[i] && !wins[i].isDestroyed()) return;
  const { workArea } = screen.getPrimaryDisplay();
  const w = new BrowserWindow({
    width: winW(),
    height: winH(),
    x: Math.round(workArea.x + workArea.width / 2 - winW() / 2 + (i ? winW() + 20 : 0)),
    y: workArea.y + workArea.height - winH(),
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
  wins[i] = w;
  w.setAlwaysOnTop(true, 'screen-saver');
  if (isMac) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Start click-through; the renderer turns it off while the mouse is over the pet.
  w.setIgnoreMouseEvents(true, { forward: true });
  if (settings.opacity < 1) w.setOpacity(settings.opacity);
  const query = { pet: String(i), scale: String(scale()) };
  if (process.env.DESKPET_DEBUG) query.debug = '1';
  w.loadFile(path.join(__dirname, 'index.html'), { query });
  // DESKPET_DEBUG=1 npm start prints the pets' console (mic levels) to the terminal.
  if (process.env.DESKPET_DEBUG) w.webContents.on('console-message', (e) => console.log(`[pet${i}]`, e.message));
  w.on('closed', () => { if (wins[i] === w) wins[i] = null; });
}

function closePet(i) {
  if (wins[i] && !wins[i].isDestroyed()) wins[i].close();
  wins[i] = null;
}

const petOf = (e) => wins.findIndex((w) => w && !w.isDestroyed() && w.webContents === e.sender);
const winOf = (e) => wins[petOf(e)];

// ---------- Customise window ----------
let customiseWin = null;

function openCustomise() {
  if (customiseWin && !customiseWin.isDestroyed()) {
    customiseWin.show();
    customiseWin.focus();
    return;
  }
  customiseWin = new BrowserWindow({
    width: 400,
    height: 870,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: 'Customise',
    backgroundColor: '#fbf6ee',
    webPreferences: { preload: path.join(__dirname, 'customise-preload.js') },
  });
  customiseWin.setMenuBarVisibility(false);
  customiseWin.loadFile(path.join(__dirname, 'customise.html'));
  if (isMac) app.focus({ steal: true });
  customiseWin.on('closed', () => { customiseWin = null; });
}

ipcMain.on('customise:set', (_e, i, key, value) => {
  if (i !== 0 && i !== 1) return;
  if (!(key in LOOK) || !LOOK[key](value)) return; // ignore anything unexpected
  setPetLook(i, key, key === 'petName' ? value.trim() : value);
});

// ---------- tray ----------
// The menu bar icon is your pet's face. Only the pet windows can draw, so
// pet 0 renders it and sends a PNG over.
ipcMain.on('tray-icon', (e, base64) => {
  if (petOf(e) !== 0 || !tray || typeof base64 !== 'string') return;
  const img = nativeImage.createFromBuffer(Buffer.from(base64, 'base64'), { scaleFactor: 2 });
  if (!img.isEmpty()) tray.setImage(img);
});

function healthLabel() {
  const h = Math.round(settings.health);
  const mood = h >= 70 ? 'happy' : h >= 40 ? 'okay' : h >= 15 ? 'sad' : 'poorly';
  return `Health ${h}% (${mood})`;
}

function buildMenu() {
  const login = app.getLoginItemSettings().openAtLogin;
  const [a, b] = settings.pets;
  const napping = petStates[0] === 'sleep';
  return Menu.buildFromTemplate([
    { label: settings.secondPet ? `${a.petName} and ${b.petName}` : a.petName, enabled: false },
    ...(settings.doomHealth ? [{ label: healthLabel(), enabled: false }] : []),
    { label: 'Customise...', click: openCustomise },
    { type: 'separator' },
    ...(settings.focus ? focusMenu() : []),
    { label: napping ? 'Wake up' : 'Take a nap', click: () => send(napping ? 'wake' : 'nap') },
    { label: settings.secondPet ? 'Call them here' : `Call ${a.petName} here`, click: () => send('come') },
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
      label: 'Lock in place',
      type: 'checkbox',
      checked: settings.locked,
      accelerator: 'CommandOrControl+Alt+L',
      click: (i) => setSetting('locked', i.checked),
    },
    {
      label: 'Size',
      submenu: Object.keys(SIZES).map((k) => ({
        label: k[0].toUpperCase() + k.slice(1), type: 'radio', checked: settings.size === k, click: () => setSetting('size', k),
      })),
    },
    {
      label: 'Opacity',
      submenu: [1, 0.8, 0.6, 0.4].map((v) => ({
        label: `${v * 100}%`, type: 'radio', checked: Math.abs(settings.opacity - v) < 0.01, click: () => setSetting('opacity', v),
      })),
    },
    { label: 'Green screen (for streaming)', type: 'checkbox', checked: settings.greenScreen, click: (i) => setSetting('greenScreen', i.checked) },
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

// Send a command to both pets, or just one.
function send(cmd, arg, only) {
  wins.forEach((w, i) => {
    if (w && !w.isDestroyed() && (only === undefined || only === i)) w.webContents.send('command', cmd, arg);
  });
}

function createTray() {
  tray = new Tray(nativeImage.createEmpty()); // pet 0 sends its face once it has drawn
  tray.setToolTip(settings.pets[0].petName);
  tray.setContextMenu(buildMenu());
}

// ---------- IPC from the pets ----------
ipcMain.handle('position', (e) => {
  const [x, y] = winOf(e).getPosition();
  return { x, y, w: winW(), h: winH() };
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

ipcMain.on('move', (e, x, y) => {
  const w = winOf(e);
  if (w) w.setPosition(Math.round(x), Math.round(y));
});

ipcMain.on('click-through', (e, on) => {
  const w = winOf(e);
  // Locked: the pet never catches the mouse, so clicks always reach what's under it.
  if (w) w.setIgnoreMouseEvents(on || settings.locked, { forward: true });
});

ipcMain.handle('settings', () => settings);
ipcMain.handle('health', () => ({ health: settings.health, scrolling: doomNow }));
ipcMain.handle('idle', () => powerMonitor.getSystemIdleTime());
// Your first pet swats the tab shut. Only while you're actually on a feed.
ipcMain.handle('close-tab', async (e) => {
  if (petOf(e) !== 0 || !settings.doomHealth || !settings.swatTabs || !doomNow) return false;
  const closed = await Doom.closeTab();
  if (closed) {
    doomNow = false;
    broadcast('health', { health: settings.health, scrolling: false, swatted: true });
  }
  return closed;
});
ipcMain.handle('focus', () => focusState());

ipcMain.on('set-visible', (e, on) => {
  const w = winOf(e);
  if (!w) return;
  if (on) {
    w.showInactive(); // don't steal focus from whatever you're typing in
    w.setAlwaysOnTop(true, 'screen-saver');
    if (isMac) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } else w.hide();
});

// Clicking the pet while it's holding a Claude message brings the Claude app forward.
ipcMain.on('focus-claude', () => {
  shell.openExternal('claude://').catch(() => {});
});

ipcMain.on('mic-failed', () => {
  if (!settings.listen) return; // the other pet already reported it
  setSetting('listen', false);
  new Notification({
    title: `${settings.pets[0].petName} can't hear you`,
    body: isMac
      ? 'Allow microphone access in System Settings > Privacy & Security > Microphone, then turn on Listen to mic.'
      : 'Allow microphone access in Settings > Privacy & security > Microphone, then turn on Listen to mic.',
  }).show();
});

ipcMain.on('state', (e, state) => {
  const i = petOf(e);
  if (i < 0) return;
  const wasNapping = petStates[0] === 'sleep';
  petStates[i] = state;
  if (i === 0 && (state === 'sleep') !== wasNapping && tray) tray.setContextMenu(buildMenu());
});

// ---------- the two pets playing together ----------
// Every so often, if both are idle, the second pet trots over to the first.
const IDLE = ['sit', 'walk'];
setInterval(() => {
  if (!settings.secondPet || !wins[0] || !wins[1] || wins[0].isDestroyed() || wins[1].isDestroyed()) return;
  if (!wins[0].isVisible() || !wins[1].isVisible()) return;
  if (!IDLE.includes(petStates[0]) || !IDLE.includes(petStates[1]) || Math.random() > 0.35) return;
  const [x, y] = wins[0].getPosition();
  send('playdate', { x, y }, 1);
}, 15000);

// The second pet arrived; the first one says hello back.
ipcMain.on('greet', (e) => {
  if (petOf(e) !== 1 || !wins[1]) return;
  const [x] = wins[1].getPosition();
  send('greet', { x }, 0);
});

// ---------- doomscroll health ----------
// Every few seconds: if you're on a doomscroll site and actually using the
// computer, the pets lose health. Otherwise they slowly get it back.
let doomNow = false;
let lastSaved = 0;
const DRAIN_PER_SEC = 1 / 6; // full to empty in 10 minutes of scrolling
const HEAL_PER_SEC = 1 / 30; // empty to full in 50 minutes off it

function onDoomTick(scrolling, seconds) {
  // DESKPET_FAKE_DOOM also pretends you're at the keyboard, so it can be tested hands-off.
  const now = scrolling && (process.env.DESKPET_FAKE_DOOM || powerMonitor.getSystemIdleTime() < 60);
  const before = settings.health;
  // Doomscrolling in the middle of a focus session hurts twice as much.
  if (now) settings.health = Math.max(0, settings.health - DRAIN_PER_SEC * seconds * (focus.phase === 'focus' ? 2 : 1));
  if (now) addStat('doom', seconds / 60);
  else settings.health = Math.min(100, settings.health + HEAL_PER_SEC * seconds);
  const changed = now !== doomNow;
  doomNow = now;
  if (changed || Math.round(before) !== Math.round(settings.health)) broadcast('health', { health: settings.health, scrolling: doomNow });
  if (changed || Math.round(before / 5) !== Math.round(settings.health / 5)) tray?.setContextMenu(buildMenu());
  if (changed || Date.now() - lastSaved > 30000) {
    lastSaved = Date.now();
    save();
  }
}

// ---------- focus timer and stats ----------
// Focus for focusMinutes, then a break of breakMinutes, when your pet naps in
// its basket. The menu bar shows the time left on a Mac.
let focus = { phase: 'idle', endsAt: 0, startedAt: 0 };
// DESKPET_FAST_FOCUS=1 makes a "minute" one second, for testing a whole cycle.
const MINUTE = process.env.DESKPET_FAST_FOCUS ? 1000 : 60000;
let focusTimer = null;

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function addStat(kind, minutes) {
  const day = (settings.stats[today()] ||= { focus: 0, doom: 0 });
  day[kind] = Math.round((day[kind] + minutes) * 100) / 100;
  // Keep about two months.
  const keys = Object.keys(settings.stats).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 62))) delete settings.stats[k];
}

function focusState() {
  return { phase: focus.phase, left: Math.max(0, Math.round((focus.endsAt - Date.now()) / 1000)), total: focus.total || 0 };
}

const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

function setPhase(phase, minutes) {
  focus = { phase, startedAt: Date.now(), endsAt: Date.now() + minutes * MINUTE, total: (minutes * MINUTE) / 1000 };
  clearInterval(focusTimer);
  focusTimer = phase === 'idle' ? null : setInterval(focusTick, 1000);
  broadcast('focus', focusState());
  if (phase === 'idle' && tray && isMac) tray.setTitle('');
  tray?.setContextMenu(buildMenu());
}

function startFocus() { setPhase('focus', settings.focusMinutes); }

function stopFocus() {
  if (focus.phase === 'focus') addStat('focus', Math.floor((Date.now() - focus.startedAt) / MINUTE));
  if (focus.phase !== 'idle') { setPhase('idle', 0); save(); }
}

function notify(title, body) {
  new Notification({ title, body, silent: true }).show();
}

function focusTick() {
  const { left } = focusState();
  if (isMac && tray) tray.setTitle(` ${mmss(left)}`, { fontType: 'monospacedDigit' });
  if (left > 0) return;
  const name = settings.pets[0].petName;
  if (focus.phase === 'focus') {
    addStat('focus', settings.focusMinutes);
    save();
    notify('Focus done', `${name} is napping. Take ${settings.breakMinutes} minutes off too.`);
    setPhase('break', settings.breakMinutes);
  } else {
    notify("Break's over", `${name} is up again. Start another focus from the menu when you're ready.`);
    setPhase('idle', 0);
  }
}

function focusMenu() {
  const { phase, left } = focusState();
  const items = [];
  if (phase === 'idle') items.push({ label: `Start focus (${settings.focusMinutes} min)`, click: startFocus });
  if (phase === 'focus') items.push({ label: `Stop focus (${mmss(left)} left)`, click: stopFocus });
  if (phase === 'break') items.push({ label: 'Skip break', click: () => setPhase('idle', 0) });
  items.push({
    label: 'Focus settings',
    submenu: [
      { label: 'Focus length', enabled: false },
      ...[15, 25, 45, 60].map((m) => ({ label: `${m} minutes`, type: 'radio', checked: settings.focusMinutes === m, click: () => setSetting('focusMinutes', m) })),
      { type: 'separator' },
      { label: 'Break length', enabled: false },
      ...[5, 10, 15].map((m) => ({ label: `${m} minutes`, type: 'radio', checked: settings.breakMinutes === m, click: () => setSetting('breakMinutes', m) })),
    ],
  });
  items.push({ label: 'Stats...', click: openStats }, { type: 'separator' });
  return items;
}

// ---------- Stats window ----------
let statsWin = null;
function openStats() {
  if (statsWin && !statsWin.isDestroyed()) { statsWin.show(); statsWin.focus(); return; }
  statsWin = new BrowserWindow({
    width: 420,
    height: 590,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: 'Stats',
    backgroundColor: '#fbf6ee',
    webPreferences: { preload: path.join(__dirname, 'stats-preload.js') },
  });
  statsWin.setMenuBarVisibility(false);
  statsWin.loadFile(path.join(__dirname, 'stats.html'));
  if (isMac) app.focus({ steal: true });
  statsWin.on('closed', () => { statsWin = null; });
}

ipcMain.handle('stats', () => ({
  stats: settings.stats,
  goal: settings.dailyGoal,
  today: today(),
  options: { dailyGoal: settings.dailyGoal, focusMinutes: settings.focusMinutes, breakMinutes: settings.breakMinutes },
}));
ipcMain.on('option:set', (_e, key, value) => {
  if (!(key in OPTIONS) || !OPTIONS[key](value)) return;
  setSetting(key, value);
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
      // Only your first pet carries Claude news.
      if (note && settings.claudeNotes && wins[0] && !wins[0].isDestroyed()) wins[0].webContents.send('claude', note);
    });
  });
  server.on('error', (err) => console.warn(`Hook listener on port ${HOOK_PORT} failed: ${err.message}`));
  server.listen(HOOK_PORT, '127.0.0.1');
}

app.whenReady().then(async () => {
  if (isMac) app.dock.hide();
  loadSettings();
  // The pet pages are the only thing we load, so they may use the mic and nothing else.
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media'));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => perm === 'media');
  // Start everything before asking about the mic. On first launch macOS shows a
  // prompt and askForMediaAccess waits for it, so asking first left the pet
  // and the Claude listener dead until someone clicked Allow.
  const askMic = settings.listen && isMac && systemPreferences.getMediaAccessStatus('microphone') !== 'granted';
  if (askMic) settings.listen = false; // paused in memory only, not saved
  createTray();
  createPet(0);
  if (settings.secondPet) createPet(1);
  startHookServer();
  if (settings.doomHealth) Doom.start(onDoomTick);
  if (settings.typing) keysAllowed() && startTyping();
  globalShortcut.register('CommandOrControl+Alt+L', () => setSetting('locked', !settings.locked));
  if (process.env.DESKPET_STATS) openStats();
  if (process.env.DESKPET_FAST_FOCUS) startFocus();
  if (askMic) setSetting('listen', await micAllowed());
  if (process.env.DESKPET_CUSTOMISE) openCustomise(); // for testing without clicking the tray
  const changed = () => send('screens-changed');
  screen.on('display-metrics-changed', changed);
  screen.on('display-removed', changed);
  screen.on('display-added', changed);
});

app.on('before-quit', () => { stopFocus(); Doom.stop(); Input.stop(); save(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
