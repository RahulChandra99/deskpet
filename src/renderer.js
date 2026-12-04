// The cat's brain and drawing. Runs at 30 ticks a second.
// The window is just big enough for the cat plus a speech bubble, and the whole
// window moves around the screen as the cat walks.
const S = window.Sprites;
const canvas = document.getElementById('cat');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

const FPS = 30;
const PX = 4; // screen pixels per sprite pixel
const SPR_W = S.WIDTH * PX;
const SX = Math.round((canvas.width - SPR_W) / 2);
// Top of the sprite. Animals have different heights (bunny ears), so draw() sets it per frame.
let SY = canvas.height - 15 * PX;
// Colours for the chosen coat and accessory; applySettings() swaps it.
let pal = S.palette();
const word = () => (S.SPECIES[prefs.species] || S.SPECIES.cat).word;
const speak = () => A.speak(prefs.species);
const WALK_SPEED = 1.5;
const GRAVITY = 1.2;
const RUN_SPEED = 6;

const cat = {
  x: 0, y: 0, w: 0, h: 0,
  dir: 1,
  state: 'sit',
  timer: 2 * FPS,
  tick: 0,
  vy: 0,
  area: null,
  bubble: null, // { kind: 'meow' | 'heart' | 'alert', ttl }
  listen: 0, // ticks left of looking at you because you spoke
  twitch: 0, // ticks left of an ear flick while asleep
  voice: 0, // how long you've been talking at a sleeping cat
  startleCool: 0,
};
const A = window.CatAudio;
const DEBUG = new URLSearchParams(location.search).has('debug');

const rand = (a, b) => a + Math.random() * (b - a);
const secs = (a, b) => Math.round(rand(a, b) * FPS);
const floorY = () => cat.area.y + cat.area.height - cat.h;

function setState(state, timer = 0) {
  cat.state = state;
  cat.timer = timer;
  desk.reportState(state);
}

// ---------- screens ----------
// Every monitor's usable area (minus the Dock, menu bar or taskbar), from the main process.
let displays = [];
async function loadDisplays() {
  displays = await desk.displays();
}

// Distance from a point to a rectangle, 0 if it's inside.
function distTo(a, x, y) {
  const dx = Math.max(a.x - x, 0, x - (a.x + a.width));
  const dy = Math.max(a.y - y, 0, y - (a.y + a.height));
  return dx * dx + dy * dy;
}

function nearest(list, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const a of list) {
    const d = distTo(a, x, y);
    if (d < bestD) { bestD = d; best = a; }
  }
  return best;
}

// Another screen that carries on at column x, if there is one.
function screenAcross(x) {
  if (!prefs.allScreens) return null;
  const beside = displays.filter((a) => a !== cat.area && x >= a.x && x < a.x + a.width);
  return nearest(beside, x, cat.y + cat.h);
}

// Work out which screen the cat is on. If that screen's floor is higher or
// lower than where the cat is standing, it hops up or drops down to it.
function updateArea() {
  // Pick by column first: the screen the cat's middle is above. Straight-line
  // distance got this wrong when the next screen's floor was higher, because
  // the cat was then below that screen's bottom edge.
  const cx = cat.x + cat.w / 2;
  const feet = cat.y + cat.h;
  const above = displays.filter((a) => cx >= a.x && cx < a.x + a.width);
  cat.area = nearest(above.length ? above : displays, cx, feet);
  const grounded = cat.state !== 'held' && cat.state !== 'fall';
  if (!grounded || Math.abs(cat.y - floorY()) <= 1) return;
  cat.keepWalking = cat.state === 'walk';
  if (cat.y > floorY()) {
    // Jump just high enough to clear the step, plus a little.
    const rise = cat.y - floorY() + 12;
    cat.vy = -Math.sqrt(2 * GRAVITY * rise);
  } else cat.vy = 0;
  setState('fall');
}

function say(kind, seconds = 1.5) {
  cat.bubble = { kind, ttl: Math.round(seconds * FPS), max: Math.round(seconds * FPS) };
}

// ---------- behaviour ----------

function update() {
  cat.tick++;
  if (cat.state === 'hidden') return;
  if (cat.bubble && --cat.bubble.ttl <= 0) cat.bubble = null;
  // While leaving, the cat walks off the edge on purpose, so don't re-pick its screen.
  if (cat.state !== 'leave') updateArea();
  hearing();

  switch (cat.state) {
    case 'walk': {
      cat.x += WALK_SPEED * cat.dir;
      // The window has a transparent margin of SX on each side, so measure
      // from the cat's body. At a screen edge it turns around, unless another
      // monitor carries on from there, in which case it walks straight across.
      const left = cat.area.x;
      const right = cat.area.x + cat.area.width;
      if (cat.dir < 0 && cat.x + SX <= left && !screenAcross(left - 1)) {
        cat.x = left - SX;
        cat.dir = 1;
      }
      if (cat.dir > 0 && cat.x + cat.w - SX >= right && !screenAcross(right)) {
        cat.x = right - cat.w + SX;
        cat.dir = -1;
      }
      if (--cat.timer <= 0) setState('sit', secs(3, 7));
      break;
    }
    case 'sit':
      if (--cat.timer <= 0) {
        if (Math.random() < 0.25) setState('sleep', secs(15, 30));
        else {
          cat.dir = Math.random() < 0.5 ? -1 : 1;
          setState('walk', secs(4, 10));
        }
      }
      break;
    case 'sleep':
      if (--cat.timer <= 0) setState('sit', secs(2, 4));
      break;
    case 'fall':
      cat.vy += GRAVITY;
      cat.y += cat.vy;
      // Only land on the way down, so a hop up to a higher screen can rise past the floor first.
      if (cat.vy >= 0 && cat.y >= floorY()) {
        cat.y = floorY();
        cat.vy = 0;
        if (cat.keepWalking) setState('walk', secs(3, 6));
        else setState('sit', secs(2, 4));
        cat.keepWalking = false;
      }
      break;
    case 'held':
      break;
    case 'run': {
      // Dash over to where you are, then sit and hold up the note.
      const dx = cat.runTo - cat.x;
      cat.dir = dx < 0 ? -1 : 1;
      if (Math.abs(dx) <= RUN_SPEED) {
        cat.x = cat.runTo;
        arrived();
      } else cat.x += RUN_SPEED * cat.dir;
      break;
    }
    case 'notify':
      // Remind you now and then, but give up nagging after a few tries.
      if (--cat.timer <= 0 && cat.nags < 3) {
        cat.nags++;
        cat.timer = 25 * FPS;
        speak();
      }
      break;
    case 'leave':
      cat.x += RUN_SPEED * cat.dir;
      if ((cat.dir < 0 && cat.x + cat.w - SX < cat.exitX) || (cat.dir > 0 && cat.x + SX > cat.exitX)) hide();
      break;
  }

  desk.move(cat.x, cat.y);
}

// ---------- Claude Code notes ----------
// cat.notes holds what's waiting for you, e.g. [{ kind: 'done', project: 'desk-cat' }].
cat.notes = [];
let prefs = { hideIdle: false, claudeNotes: true, allScreens: true, species: 'cat', coat: 'cream', accessory: 'none', accent: 'red', petName: 'Mochi' };
// Hiding only makes sense while the cat has Claude news to come out for.
const hiding = (p = prefs) => p.hideIdle && p.claudeNotes;

function hide() {
  setState('hidden');
  cat.bubble = null;
  setHover(false);
  desk.setVisible(false);
}

// Walk off whichever edge of this screen is closer.
function goHide() {
  const left = cat.area.x;
  const right = cat.area.x + cat.area.width;
  const cx = cat.x + cat.w / 2;
  cat.dir = cx - left < right - cx ? -1 : 1;
  cat.exitX = cat.dir < 0 ? left : right;
  setState('leave');
}

// Pick the screen the mouse is on, and a spot on its floor under the mouse.
async function spotNearYou() {
  const p = await desk.cursor();
  const above = displays.filter((a) => p.x >= a.x && p.x < a.x + a.width);
  const area = nearest(above.length ? above : displays, p.x, p.y);
  const lo = area.x - SX + 20;
  const hi = area.x + area.width - cat.w + SX - 20;
  return { area, p, x: Math.max(lo, Math.min(hi, p.x - cat.w / 2)) };
}

async function claudeNote(note) {
  if (!prefs.claudeNotes) return;
  const same = cat.notes.find((n) => n.kind === note.kind && n.project === note.project);
  if (!same) cat.notes.push(note);
  if (cat.state === 'held') return; // you're already holding it
  if (cat.state === 'notify') { A.mrrp(); return; }

  const spot = await spotNearYou();
  if (cat.state === 'hidden' || cat.state === 'leave' || spot.area !== cat.area) {
    // Pop in from the edge of the screen you're on, nearest side first.
    const fromLeft = spot.p.x - spot.area.x < spot.area.x + spot.area.width - spot.p.x;
    cat.area = spot.area;
    cat.x = fromLeft ? spot.area.x - cat.w + SX : spot.area.x + spot.area.width - SX;
    cat.y = floorY();
    cat.vy = 0;
    desk.move(cat.x, cat.y);
    desk.setVisible(true);
  } else if (cat.state === 'sleep') {
    say('alert', 0.6);
  }
  cat.runTo = spot.x;
  setState('run');
}

function arrived() {
  // Came back out because hiding was switched off, not for a note.
  if (!cat.notes.length) { setState('sit', secs(2, 4)); return; }
  cat.nags = 0;
  setState('notify', 25 * FPS);
  if (cat.notes.some((n) => n.kind === 'needs')) { A.mrrp(); setTimeout(speak, 250); }
  else { speak(); setTimeout(speak, 700); }
}

// You clicked the cat while it was holding a note.
function acknowledge() {
  cat.notes = [];
  desk.focusClaude();
  say('heart', 1);
  if (hiding()) setTimeout(goHide, 600);
  else setState('sit', secs(2, 4));
}

// ---------- hearing ----------
// "Voice" is anything clearly above the room's background noise.
// "Loud" also has to be loud in absolute terms, like a clap or a dropped mug.
// Measured on a MacBook mic with noise suppression on: a quiet room sits near
// -80 dB and talking peaks around -40 dB.
const VOICE_DB = 18;
const VOICE_TICKS = 4; // must last ~130ms, so single key clicks don't count
const LOUD_DB = 40;
const LOUD_ABS = -22;
let heard = 0;

function hearing() {
  if (cat.startleCool > 0) cat.startleCool--;
  if (cat.listen > 0) cat.listen--;
  if (cat.twitch > 0) cat.twitch--;
  const rel = A.mic.read();
  if (DEBUG && cat.tick % 15 === 0) console.log(`mic ${A.mic.db.toFixed(1)} dB, room ${(A.mic.ambient ?? 0).toFixed(1)}, +${rel.toFixed(1)}, ${cat.state}${cat.listen ? ' listening' : ''} x=${Math.round(cat.x)} y=${Math.round(cat.y)} dir=${cat.dir}`);
  // Only react while it's idling. Running to you or holding a note comes first.
  if (cat.state !== 'sit' && cat.state !== 'walk' && cat.state !== 'sleep') return;

  if (rel > LOUD_DB && A.mic.db > LOUD_ABS && cat.startleCool === 0) {
    startle();
    return;
  }
  heard = rel >= VOICE_DB ? heard + 1 : 0;
  if (heard < VOICE_TICKS) {
    cat.voice = Math.max(0, cat.voice - 1);
    return;
  }
  if (cat.state === 'sleep') {
    // Talking near a sleeping cat makes its ear flick, and keeping it up wakes it.
    cat.voice++;
    if (cat.twitch === 0 && Math.random() < 0.1) cat.twitch = 8;
    if (cat.voice > 2 * FPS) { cat.voice = 0; wake(); }
    return;
  }
  if (cat.listen === 0) faceCursor();
  cat.listen = Math.round(1.5 * FPS);
  // Stop and look at you, and don't wander off mid-sentence.
  if (cat.state === 'walk') setState('sit', secs(2, 3));
  else if (cat.state === 'sit') cat.timer = Math.max(cat.timer, FPS);
}

function startle() {
  cat.startleCool = 3 * FPS;
  cat.listen = 0;
  cat.vy = -12;
  say('alert', 1);
  A.mrrp(1.4);
  setState('fall');
}

function wake() {
  say('alert', 1);
  A.mrrp();
  setState('sit', secs(2, 4));
}

// The cat can't see you, so it looks toward the mouse pointer instead.
async function faceCursor() {
  const p = await desk.cursor();
  cat.dir = p.x < cat.x + cat.w / 2 ? -1 : 1;
}

function pet() {
  if (cat.state === 'notify' || cat.state === 'run') { acknowledge(); return; }
  if (cat.state === 'sleep') { wake(); return; }
  if (Math.random() < 0.5) { say('heart', 1.6); A.purr(1.6); }
  else { say('meow'); speak(); }
  if (cat.state === 'walk') setState('sit', secs(2, 4));
}

// ---------- drawing ----------

const frameCache = new Map();
function frame(opts) {
  opts = { ...opts, species: prefs.species, accessory: prefs.accessory };
  const key = JSON.stringify(opts);
  if (!frameCache.has(key)) frameCache.set(key, S.build(opts));
  return frameCache.get(key);
}

function currentFrame() {
  const t = cat.tick;
  switch (cat.state) {
    case 'walk':
      return frame({
        legs: Math.floor(t / 6) % 2 ? 'stepA' : 'stepB',
        tail: Math.floor(t / 12) % 2 ? 'up' : 'swish',
        eyes: 'open',
      });
    case 'sit':
      return frame({
        legs: 'loaf',
        tail: Math.floor(t / 20) % 2 ? 'up' : 'swish',
        eyes: cat.listen > 0 ? 'wide' : t % 110 < 4 ? 'shut' : 'open',
      });
    case 'sleep':
      return frame({ legs: 'loaf', tail: 'up', eyes: 'shut', ears: cat.twitch > 0 && t % 4 < 2 ? 'twitch' : 'up' });
    case 'held':
      return frame({ legs: 'stepA', tail: 'swish', eyes: 'open' });
    case 'run':
    case 'leave':
      return frame({ legs: Math.floor(t / 3) % 2 ? 'stepA' : 'stepB', tail: 'swish', eyes: 'open' });
    case 'notify':
      return frame({ legs: 'loaf', tail: Math.floor(t / 8) % 2 ? 'up' : 'swish', eyes: t % 90 < 4 ? 'shut' : 'wide' });
    default:
      return frame({ legs: 'stepB', tail: 'up', eyes: 'open' });
  }
}

function drawPixels(rows, x0, y0, scale, flip) {
  const w = rows[0].length;
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < w; c++) {
      const ch = rows[r][c];
      if (ch === '.') continue;
      ctx.fillStyle = pal[ch];
      const col = flip ? w - 1 - c : c;
      ctx.fillRect(x0 + col * scale, y0 + r * scale, scale, scale);
    }
  }
}

// Middle of the cat's head in canvas coordinates (head is on the right of the sprite).
function headX() {
  const headCol = S.HEAD_X + 7;
  return cat.dir > 0 ? SX + headCol * PX : SX + (S.WIDTH - 1 - headCol) * PX;
}

// Two-line bubble: "done!" or "psst!" on top, the project underneath.
function drawNote() {
  const done = !cat.notes.some((n) => n.kind === 'needs');
  const top = done ? 'done!' : 'psst!';
  let bottom = cat.notes.length ? cat.notes[0].project : '';
  if (cat.notes.length > 1) bottom = `${cat.notes.length} chats`;
  if (bottom.length > 16) bottom = bottom.slice(0, 15) + '.';
  ctx.font = 'bold 11px monospace';
  const bw = Math.max(ctx.measureText(top).width, ctx.measureText(bottom).width) + 12;
  const bx = Math.max(2, Math.min(canvas.width - bw - 2, headX() - bw / 2));
  const bob = Math.floor(cat.tick / 15) % 2;
  const by = SY - 40 + bob;
  ctx.fillStyle = done ? '#fffaf0' : '#fff1c9';
  ctx.strokeStyle = pal.o;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 34, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.o;
  ctx.fillText(top, bx + 6, by + 14);
  ctx.font = '10px monospace';
  ctx.fillText(bottom, bx + 6, by + 27);
}

function drawBubble() {
  if (cat.state === 'notify' || (cat.state === 'run' && cat.notes.length)) { drawNote(); return; }
  const hx = headX();
  if (cat.state === 'sleep') {
    ctx.fillStyle = pal.o;
    ctx.font = 'bold 12px monospace';
    const phase = (cat.tick % 60) / 60;
    ctx.globalAlpha = 1 - phase * 0.6;
    ctx.fillText('z', hx + 6, SY - 2 - phase * 10);
    ctx.font = 'bold 16px monospace';
    ctx.fillText('Z', hx + 14, SY - 14 - phase * 10);
    ctx.globalAlpha = 1;
    return;
  }
  if (cat.listen > 0 && !cat.bubble) {
    // Little sound waves by the cat's ear.
    ctx.strokeStyle = pal.o;
    ctx.lineWidth = 2;
    const side = cat.dir > 0 ? 1 : -1;
    const ex = hx + side * 20;
    const ey = SY + 8;
    for (let i = 0; i < 3; i++) {
      if ((cat.tick >> 2) % 3 < i) continue;
      ctx.beginPath();
      const r = 5 + i * 5;
      if (side > 0) ctx.arc(ex, ey, r, -0.6, 0.6);
      else ctx.arc(ex, ey, r, Math.PI - 0.6, Math.PI + 0.6);
      ctx.stroke();
    }
    return;
  }
  if (!cat.bubble) return;
  const rise = Math.min(8, (cat.bubble.max - cat.bubble.ttl) * 0.3);
  if (cat.bubble.kind === 'heart') {
    drawPixels(S.HEART, hx - 10, SY - 22 - rise, 3, false);
    return;
  }
  const text = cat.bubble.kind === 'meow' ? word() : '!';
  ctx.font = 'bold 12px monospace';
  const tw = ctx.measureText(text).width;
  const bw = tw + 12;
  const bx = Math.max(2, Math.min(canvas.width - bw - 2, hx - bw / 2));
  const by = SY - 26;
  ctx.fillStyle = '#fffaf0';
  ctx.strokeStyle = pal.o;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 20, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.o;
  ctx.fillText(text, bx + 6, by + 14);
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Slow breathing while asleep.
  const breathe = cat.state === 'sleep' && Math.floor(cat.tick / 30) % 2 ? 1 : 0;
  const rows = currentFrame();
  SY = canvas.height - rows.length * PX;
  drawPixels(rows, SX, SY + breathe, PX, cat.dir < 0);
  drawBubble();
}

// ---------- mouse: hover, click to pet, drag to carry ----------

// The window ignores the mouse everywhere except over the cat's own pixels,
// so clicks on the transparent parts land on whatever is underneath.
let hovering = false;
let drag = null;

function opaqueAt(x, y) {
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return false;
  return ctx.getImageData(x, y, 1, 1).data[3] > 0;
}

function setHover(on) {
  if (on === hovering) return;
  hovering = on;
  desk.clickThrough(!on);
}

window.addEventListener('mousemove', (e) => {
  if (!drag) setHover(opaqueAt(e.clientX, e.clientY));
});
document.addEventListener('mouseleave', () => { if (!drag) setHover(false); });

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = { sx: e.screenX, sy: e.screenY, offX: e.screenX - cat.x, offY: e.screenY - cat.y, moved: false };
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.screenX - drag.sx, e.screenY - drag.sy) > 4) {
    drag.moved = true;
    setState('held');
  }
  if (drag.moved) {
    cat.x = e.screenX - drag.offX;
    cat.y = e.screenY - drag.offY;
  }
});

canvas.addEventListener('pointerup', async () => {
  if (!drag) return;
  const moved = drag.moved;
  drag = null;
  if (!moved) { pet(); return; }
  cat.vy = 0;
  cat.keepWalking = false;
  setState('sit', secs(2, 4));
  updateArea();
});

// ---------- tray menu commands ----------

desk.onClaude(claudeNote);

desk.onCommand(async (cmd) => {
  if (cat.state === 'hidden' && cmd !== 'come') return;
  if (cmd === 'nap') setState('sleep', secs(60, 120));
  if (cmd === 'wake') wake();
  if (cmd === 'screens-changed') { await loadDisplays(); updateArea(); }
  if (cmd === 'come') {
    // Drop the cat from just above the mouse pointer.
    const p = await desk.cursor();
    if (cat.state === 'hidden') desk.setVisible(true);
    cat.x = p.x - cat.w / 2;
    cat.y = p.y - cat.h;
    cat.vy = 0;
    cat.keepWalking = false;
    setState('fall');
    updateArea();
    say('meow');
    speak();
  }
});

async function applySettings(s) {
  const wasHiding = hiding();
  prefs = s;
  pal = S.palette(s.coat, s.accent);
  frameCache.clear();
  canvas.title = s.petName; // shows the name when you hover over the pet
  if (!s.claudeNotes && cat.notes.length) {
    // Switched off while holding a note: drop it.
    cat.notes = [];
    if (cat.state === 'notify' || cat.state === 'run') setState('sit', secs(2, 4));
  }
  if (hiding(s) && !wasHiding && !['hidden', 'leave', 'notify', 'run'].includes(cat.state)) goHide();
  if (!hiding(s) && wasHiding && (cat.state === 'hidden' || cat.state === 'leave')) {
    // Come back out and wander in from the edge.
    const spot = await spotNearYou();
    cat.area = spot.area;
    cat.x = spot.area.x - cat.w + SX;
    cat.y = floorY();
    desk.move(cat.x, cat.y);
    desk.setVisible(true);
    cat.runTo = spot.x;
    setState('run');
  }
  A.setMuted(!s.sound);
  if (s.listen) {
    const ok = await A.mic.start();
    if (!ok) desk.micFailed();
  } else A.mic.stop();
}
desk.onSettings(applySettings);

// ---------- start ----------

(async () => {
  const pos = await desk.position();
  Object.assign(cat, pos);
  await loadDisplays();
  updateArea();
  cat.y = floorY();
  await applySettings(await desk.getSettings());
  if (hiding()) hide();
  setInterval(() => {
    update();
    if (cat.state !== 'hidden') draw();
  }, 1000 / FPS);
})();
