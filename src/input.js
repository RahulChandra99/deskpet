// Notices that you pressed a key or used the mouse, so the pet can type along.
//
// What leaves this file is only *where* on a little keyboard to light up
// ({ row, col }), or "mouse", "click", "scroll". Never which key it was by name,
// never anything kept: no buffer, no history, no log. A key code is turned into
// a grid position inside onKey() and then forgotten.
//
// Uses uiohook-napi, a global keyboard and mouse hook with prebuilt binaries
// for Mac and Windows. macOS only lets it see keys once you allow DeskPet under
// System Settings > Privacy & Security > Accessibility.
let hook = null;
try { hook = require('uiohook-napi'); } catch (err) { console.warn(`Typing along is off: ${err.message}`); }

// Scan codes (US layout) to rows and columns of the pet's tiny keyboard.
// 4 rows of 12 keys, then a space bar (row 4).
const ROWS = [
  [41, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14], // ` 1-0 backspace
  [15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26], // tab q-p [
  [58, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 28], // caps a-; enter
  [42, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54], // shift z-/ shift
];
const GRID = new Map();
ROWS.forEach((row, r) => row.forEach((code, c) => GRID.set(code, { row: r, col: c })));
GRID.set(57, { row: 4, col: 6 }); // space
// Everything else (arrows, F-keys, modifiers) lights a key on the side it lives on.
const RIGHT_SIDE = new Set([3655, 3657, 3663, 3665, 3666, 3667, 57416, 57419, 57421, 57424, 27, 40, 12, 13, 43, 3613, 3640]);

function place(code) {
  return GRID.get(code) || (RIGHT_SIDE.has(code) ? { row: 3, col: 11 } : { row: 3, col: 0 });
}

let started = false;
let lastMove = 0;

// emit(kind, data): kind is 'key' | 'mouse' | 'click' | 'scroll'.
function start(emit) {
  if (!hook || started) return !!hook;
  const { uIOhook } = hook;
  uIOhook.on('keydown', (e) => emit('key', place(e.keycode)));
  uIOhook.on('mousedown', () => emit('click'));
  uIOhook.on('wheel', (e) => emit('scroll', { down: e.rotation > 0 }));
  uIOhook.on('mousemove', () => {
    // Fires hundreds of times a second; the pet only needs to know you're on the mouse.
    const now = Date.now();
    if (now - lastMove < 250) return;
    lastMove = now;
    emit('mouse');
  });
  try {
    uIOhook.start();
    started = true;
  } catch (err) {
    console.warn(`Couldn't start the keyboard hook: ${err.message}`);
    return false;
  }
  return true;
}

function stop() {
  if (!hook || !started) return;
  hook.uIOhook.removeAllListeners();
  hook.uIOhook.stop();
  started = false;
}

module.exports = { start, stop };
