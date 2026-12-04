// A pet's brain and drawing. Runs at 30 ticks a second.
// Each pet has its own small transparent window, and the whole window moves
// around the screen as the pet goes about its day. ?pet=0 is your main pet
// (it carries Claude news and draws the menu bar icon), ?pet=1 the second.
const canvas = document.getElementById('cat');
const query = new URLSearchParams(location.search);
const PET = Number(query.get('pet') || 0);
const DEBUG = query.has('debug');
const A = window.CatAudio;

const FPS = 30;
// The pet is drawn in a 150x170 space (DW, DH) and the window is that times
// S (Size in the menu). W, H and GROUND are the window's own size, used for
// moving around the screen.
const S = Number(query.get('scale')) || 1;
const DW = 150;
const DH = 170;
const DG = DH - 8; // where the feet touch, in drawing coordinates
const W = Math.round(DW * S);
const H = Math.round(DH * S);
const GROUND = DG * S;
const DPR = window.devicePixelRatio || 1;
canvas.width = W * DPR;
canvas.height = H * DPR;
canvas.style.width = `${W}px`;
canvas.style.height = `${H}px`;
const ctx = canvas.getContext('2d', { willReadFrequently: true });
ctx.scale(DPR * S, DPR * S);

const WALK_SPEED = 1.6;
const RUN_SPEED = 6;
const GRAVITY = 1.2;

const pet = {
  x: 0, y: 0, // window's top-left on screen
  dir: 1,
  state: 'sit',
  timer: 2 * FPS,
  tick: 0,
  vy: 0,
  landY: 0,
  area: null,
  tx: 0, ty: 0, // where it's walking to
  bubble: null, // { kind: 'meow' | 'heart' | 'alert' | 'text', text, ttl, max }
  listen: 0, // ticks left of looking at you because you spoke
  twitch: 0, // ticks left of an ear flick while asleep
  voice: 0, // how long you've been talking at a sleeping pet
  startleCool: 0,
  notes: [], // Claude news waiting for you, e.g. [{ kind: 'done', project: 'deskpet' }]
  onArrive: null, // what to do when a run ends
  head: { x: DW / 2, y: 60, top: 40 }, // filled in by draw(), for bubbles
  look: null, // where the eyes point, { x, y } from -1 to 1
  near: false, // the pointer is close: eyes go big
  // At the desk: which key each paw is on, how long it stays pressed, glowing keys.
  desk: { left: null, right: null, leftDown: 0, rightDown: 0, leftAge: 0, rightAge: 0, lit: [], wheel: 0, idle: 0 },
  nextHand: 'left', // the space bar is pressed by whichever thumb is free
  breakNag: 0,
};

let prefs = { pets: [{ petName: 'Mochi', species: 'puppy', coat: 'cream', accent: 'red' }], roam: true, chase: true, doomHealth: true, allScreens: true, claudeNotes: true, hideIdle: false };
let health = { health: 100, scrolling: false };
let focus = { phase: 'idle', endsAt: 0, total: 0 };
const me = () => prefs.pets[PET] || prefs.pets[0];
const speak = () => A.speak(me().species);
const word = () => (Art.SPECIES[me().species] || Art.SPECIES.puppy).word;
const roam = () => prefs.roam;

const rand = (a, b) => a + Math.random() * (b - a);
const secs = (a, b) => Math.round(rand(a, b) * FPS);

function setState(state, timer = 0) {
  pet.state = state;
  pet.timer = timer;
  desk.reportState(state);
}

function say(kind, seconds = 1.5, text = '') {
  pet.bubble = { kind, text, ttl: Math.round(seconds * FPS), max: Math.round(seconds * FPS) };
}

// ---------- health and mood ----------
// Health comes from main.js, which watches for doomscrolling.
function mood() {
  if (!prefs.doomHealth) return 'happy';
  const h = health.health;
  if (h >= 70) return 'happy';
  if (h >= 40) return 'ok';
  if (h >= 15) return 'sad';
  return 'sick';
}
const pace = () => ({ happy: 1, ok: 0.9, sad: 0.7, sick: 0.5 })[mood()];

// ---------- screens ----------
// Every monitor's usable area (minus the Dock, menu bar or taskbar), from the main process.
let displays = [];
async function loadDisplays() {
  displays = await desk.displays();
}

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

const floorY = (a = pet.area) => a.y + a.height - H;
const feet = () => ({ x: pet.x + W / 2, y: pet.y + GROUND });

// Keep the window's pet part on a screen.
function clampInto(a, x, y) {
  return {
    x: Math.max(a.x - W / 2 + 30, Math.min(a.x + a.width - W / 2 - 30, x)),
    y: Math.max(a.y, Math.min(floorY(a), y)),
  };
}

// Work out which screen the pet is on. Walking along the bottom, if that
// screen's floor is higher or lower, it hops up or drops down to it.
function updateArea() {
  // Pick by column first: the screen the pet is above. Straight-line distance
  // got this wrong when the next screen's floor was higher.
  const f = feet();
  const above = displays.filter((a) => f.x >= a.x && f.x < a.x + a.width);
  pet.area = nearest(above.length ? above : displays, f.x, f.y);
  if (roam()) return;
  const grounded = !['held', 'fall', 'hidden', 'leave'].includes(pet.state);
  if (!grounded || Math.abs(pet.y - floorY()) <= 1) return;
  pet.keepWalking = pet.state === 'walk' || pet.state === 'run';
  if (pet.y > floorY()) {
    // Jump just high enough to clear the step, plus a little.
    const rise = pet.y - floorY() + 12;
    pet.vy = -Math.sqrt(2 * GRAVITY * rise);
  } else pet.vy = 0;
  pet.resume = pet.state;
  setState('fall');
}

// Somewhere to wander to: this screen mostly, now and then another one.
function pickTarget() {
  let a = pet.area;
  if (prefs.allScreens && displays.length > 1 && Math.random() < 0.2) a = displays[Math.floor(Math.random() * displays.length)];
  const x = rand(a.x - W / 2 + 40, a.x + a.width - W / 2 - 40);
  pet.tx = x;
  pet.ty = roam() ? rand(a.y, floorY(a)) : floorY(a);
}

// Step toward (tx, ty). Returns true on arrival. Along the bottom the pet only
// moves sideways; updateArea() handles steps between screens.
function stepToward(speed) {
  const dx = pet.tx - pet.x;
  const dy = roam() ? pet.ty - pet.y : 0;
  const d = Math.hypot(dx, dy);
  if (Math.abs(dx) > 2) pet.dir = dx < 0 ? -1 : 1;
  if (d <= speed) {
    pet.x = pet.tx;
    if (roam()) pet.y = pet.ty;
    return true;
  }
  pet.x += (dx / d) * speed;
  pet.y += (dy / d) * speed;
  return false;
}

function hop(power = 9) {
  pet.landY = roam() ? pet.y : floorY();
  pet.vy = -power;
  pet.keepWalking = false;
  setState('fall');
}

// ---------- what to do next ----------
function chooseNext() {
  const m = mood();
  const r = Math.random();
  if (m === 'sick') {
    if (r < 0.65) setState('lie', secs(12, 25));
    else { pickTarget(); setState('walk', secs(4, 8)); }
    return;
  }
  const table = [
    ['walk', 45],
    ['sleep', m === 'sad' ? 25 : 10],
    ['play', m === 'happy' ? 12 : m === 'ok' ? 6 : 0],
    ['jump', m === 'happy' ? 6 : 0],
    ['stretch', 5],
    ['chase', prefs.chase && m !== 'sad' ? 12 : 0],
  ];
  let pick = Math.random() * table.reduce((s, [, w]) => s + w, 0);
  const [next] = table.find(([, w]) => (pick -= w) < 0) || table[0];
  if (next === 'walk') { pickTarget(); setState('walk', secs(6, 14)); }
  if (next === 'sleep') setState('sleep', secs(15, 30));
  if (next === 'play') setState('play', secs(2, 4));
  if (next === 'jump') hop();
  if (next === 'stretch') setState('stretch', secs(1.4, 2));
  if (next === 'chase') { pet.chaseReady = false; setState('chase', secs(4, 7)); }
}

// ---------- behaviour ----------
let cursorAsk = false;

function update() {
  pet.tick++;
  if (pet.state === 'hidden') return;
  if (pet.bubble && --pet.bubble.ttl <= 0) pet.bubble = null;
  // While leaving, the pet walks off the edge on purpose, so don't re-pick its screen.
  if (pet.state !== 'leave') updateArea();
  hearing();

  switch (pet.state) {
    case 'walk':
      if (stepToward(WALK_SPEED * pace()) || --pet.timer <= 0) setState('sit', secs(3, 7));
      break;
    case 'sit':
      if (--pet.timer <= 0) chooseNext();
      break;
    case 'sleep':
      if (--pet.timer <= 0) {
        // Waking up comes with a big stretch.
        if (Math.random() < 0.6) setState('stretch', secs(1.4, 2));
        else setState('sit', secs(2, 4));
      }
      break;
    case 'lie':
    case 'stretch':
      if (--pet.timer <= 0) setState('sit', secs(2, 4));
      break;
    case 'play':
      if (pet.timer % 25 === 0 && Math.random() < 0.3) A.mrrp(1.2);
      if (--pet.timer <= 0) setState('sit', secs(2, 4));
      break;
    case 'fall': {
      pet.vy += GRAVITY;
      pet.y += pet.vy;
      const land = roam() ? pet.landY : floorY();
      // Only land on the way down, so a hop up to a higher screen can rise past the floor first.
      if (pet.vy >= 0 && pet.y >= land) {
        pet.y = land;
        pet.vy = 0;
        if (pet.keepWalking && pet.resume === 'run') setState('run');
        else if (pet.keepWalking) setState('walk', secs(3, 6));
        else setState('sit', secs(2, 4));
        pet.keepWalking = false;
      }
      break;
    }
    case 'held':
      break;
    case 'run':
      // Dash somewhere (to you, to the other pet), then do whatever comes next.
      if (stepToward(RUN_SPEED)) {
        const next = pet.onArrive;
        pet.onArrive = null;
        if (next) next();
        else setState('sit', secs(2, 4));
      }
      break;
    case 'chase':
      chaseCursor();
      break;
    case 'notify':
      // Remind you now and then, but give up nagging after a few tries.
      if (--pet.timer <= 0 && pet.nags < 3) {
        pet.nags++;
        pet.timer = 25 * FPS;
        speak();
      }
      break;
    case 'watch':
      // Sitting by you, sadly, while you doomscroll. After a while (straight
      // away during focus) your first pet reaches out and closes the tab.
      if (pet.tick % 30 === 0) faceCursor();
      if (PET === 0 && prefs.swatTabs && ++pet.watched > (focus.phase === 'focus' ? 2 : SWAT_AFTER) * FPS) {
        setState('swat', SWAT_TICKS);
        say('text', 1, 'enough!');
        break;
      }
      if (--pet.timer <= 0) {
        pet.timer = secs(8, 14);
        A.whimper();
        say('text', 2.5, mood() === 'sick' ? 'i feel sick...' : mood() === 'sad' ? 'please stop...' : 'not again...');
      }
      break;
    case 'desk':
      atDesk();
      break;
    case 'swat':
      swat();
      break;
    case 'dream':
      // Sitting up, staring into the distance. Goes to sleep if you stay away.
      if (--pet.timer <= 0) setState('sleep', secs(30, 60));
      break;
    case 'break':
      // Napping in the basket until the break is over. main.js ends it.
      if (pet.tick % (12 * FPS) === 0) say('text', 4, BREAK_IDEAS[Math.floor(Math.random() * BREAK_IDEAS.length)]);
      if (pet.breakNag > 0) pet.breakNag--;
      break;
    case 'leave':
      pet.x += RUN_SPEED * pet.dir;
      if ((pet.dir < 0 && pet.x + W / 2 + 40 < pet.exitX) || (pet.dir > 0 && pet.x + W / 2 - 40 > pet.exitX)) hide();
      break;
  }

  desk.move(pet.x, pet.y);
  if (prefs.eyes && pet.tick % 4 === 0) watchPointer();
  if (pet.tick % FPS === 0) keepWatching();
  if (pet.tick % (5 * FPS) === 0) checkIdle();
}

// ---------- typing along ----------
// main.js sends where on the keyboard you pressed ({ row, col }), or that you
// used the mouse. The pet sits at its own little desk and copies you.
const DESK_FROM = ['sit', 'walk', 'stretch', 'play', 'chase', 'desk', 'dream', 'sleep'];
const LEFT_COLS = 6; // columns 0-5 are the left hand

function onInput(kind, data) {
  if (!prefs.typing) return;
  if (pet.state === 'break') {
    // Working through the break: the pet opens one eye and says so, now and then.
    if (pet.breakNag === 0) { pet.breakNag = 20 * FPS; say('text', 2, 'break time!'); }
    return;
  }
  if (!DESK_FROM.includes(pet.state)) return;
  if (prefs.doomHealth && health.scrolling) return; // scrolling a feed isn't work
  if (pet.state === 'sleep') { say('alert', 0.6); A.mrrp(); }
  if (pet.state !== 'desk') {
    pet.desk.lit = [];
    pet.bubble = null;
    setState('desk');
  }
  const d = pet.desk;
  d.idle = 0;
  if (kind === 'key') {
    let hand = data.col < LEFT_COLS ? 'left' : 'right';
    if (data.row === 4) { hand = pet.nextHand; pet.nextHand = hand === 'left' ? 'right' : 'left'; }
    d[hand] = data;
    d[hand + 'Down'] = 3;
    d[hand + 'Age'] = 0;
    d.lit = d.lit.filter((l) => l.row !== data.row || l.col !== data.col);
    d.lit.push({ row: data.row, col: data.col, a: 1 });
    if (prefs.keySounds && PET === 0) A.tap(data.row === 4);
    return;
  }
  // Mouse: the right paw goes to the mouse, unless it's busy typing.
  if (d.right && d.right !== 'mouse' && d.rightAge < FPS) return;
  d.right = 'mouse';
  d.rightAge = 0;
  if (kind === 'click') d.rightDown = 3;
  if (kind === 'scroll') d.wheel = 4;
}

function atDesk() {
  const d = pet.desk;
  for (const l of d.lit) l.a -= 0.07;
  d.lit = d.lit.filter((l) => l.a > 0);
  for (const h of ['left', 'right']) {
    if (d[h + 'Down'] > 0) d[h + 'Down']--;
    d[h + 'Age']++;
    // A paw goes back to resting after a second off the keys (the mouse hand stays longer).
    if (d[h] && d[h + 'Age'] > (d[h] === 'mouse' ? 4 : 1) * FPS) d[h] = null;
  }
  if (d.wheel > 0) d.wheel--;
  // Stop typing along a while after you do.
  if (++d.idle > 8 * FPS) setState('sit', secs(2, 4));
}

// ---------- eyes ----------
let lookAsk = false;
function watchPointer() {
  if (lookAsk || ['hidden', 'sleep', 'break'].includes(pet.state)) return;
  lookAsk = true;
  desk.cursor().then((p) => {
    lookAsk = false;
    const dir = pet.state === 'desk' ? 1 : pet.dir;
    const hx = pet.x + pet.head.x * S;
    const hy = pet.y + pet.head.y * S;
    const dx = p.x - hx;
    const dy = p.y - hy;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    pet.look = { x: clamp(dx / 160) * dir, y: clamp(dy / 160) };
    pet.near = Math.hypot(dx, dy) < 110 * S;
  });
}

// ---------- idle: daydreams and dozing ----------
let idleAsk = false;
function checkIdle() {
  if (idleAsk) return;
  idleAsk = true;
  desk.idle().then((sec) => {
    idleAsk = false;
    onIdle(sec);
  });
}

// sec: how long since you last touched the keyboard or mouse.
// A minute away: it sits and daydreams. Two minutes: it falls asleep wherever
// it is, and stays asleep until you come back.
const DOZE_AFTER = 120;
const CAN_DOZE = ['sit', 'walk', 'play', 'stretch', 'dream', 'desk', 'chase', 'lie'];
function onIdle(sec) {
  if (pet.idleNap && pet.state === 'sleep') {
    if (sec < 5) { pet.idleNap = false; wake(); }
    else pet.timer = Math.max(pet.timer, 10 * FPS); // don't wake up by itself
    return;
  }
  pet.idleNap = false;
  if (pet.state === 'dream' && sec < 5) { setState('sit', secs(2, 4)); return; }
  if (sec >= DOZE_AFTER && CAN_DOZE.includes(pet.state)) {
    pet.onArrive = null;
    pet.idleNap = true;
    setState('sleep', 10 * FPS);
    return;
  }
  if (pet.state === 'sit' && sec >= 60 && mood() !== 'sick') setState('dream', secs(40, 90));
}

// ---------- focus timer ----------
const BREAK_IDEAS = ['stretch your legs', 'drink some water', 'look out a window', 'roll your shoulders', 'rest your eyes', 'get a snack'];

function onFocus(f) {
  const was = focus.phase;
  focus = { phase: f.phase, endsAt: Date.now() + f.left * 1000, total: f.total };
  if (!prefs.focus) return;
  const free = !['hidden', 'leave', 'notify', 'held'].includes(pet.state);
  if (f.phase === 'focus' && was !== 'focus' && free) {
    say('text', 2, "let's focus!");
    speak();
  }
  if (f.phase === 'break' && free) {
    A.chime(false);
    pet.onArrive = null;
    pet.bubble = null;
    setState('break');
    say('text', 3, 'nap time. you too!');
  }
  if (f.phase === 'idle' && pet.state === 'break') {
    A.chime(true);
    setState('stretch', secs(1.4, 2));
    say('text', 2.5, 'back to it?');
  }
}

// Run after the mouse pointer and pounce when it gets there.
function chaseCursor() {
  if (pet.tick % 3 === 0 && !cursorAsk) {
    cursorAsk = true;
    desk.cursor().then((p) => {
      cursorAsk = false;
      pet.chaseReady = true;
      // Stop with the pet's nose at the pointer.
      const side = p.x < pet.x + W / 2 ? 1 : -1;
      pet.tx = p.x - W / 2 + side * 34;
      pet.ty = roam() ? Math.min(floorY(), Math.max(pet.area.y, p.y - GROUND + 30)) : floorY();
    });
  }
  const got = stepToward(RUN_SPEED * 0.8 * pace());
  if (got && pet.chaseReady) {
    say('heart', 1.2);
    A.mrrp(1.3);
    hop(8);
    return;
  }
  if (--pet.timer <= 0) setState('sit', secs(2, 4));
}

// ---------- hiding and coming out ----------
// Hiding only makes sense while there's Claude news to come out for.
const hiding = (p = prefs) => p.hideIdle && p.claudeNotes;

function hide() {
  setState('hidden');
  pet.bubble = null;
  setHover(false);
  desk.setVisible(false);
}

// Walk off whichever side of this screen is closer.
function goHide() {
  const left = pet.area.x;
  const right = pet.area.x + pet.area.width;
  const cx = pet.x + W / 2;
  pet.dir = cx - left < right - cx ? -1 : 1;
  pet.exitX = pet.dir < 0 ? left : right;
  setState('leave');
}

// A spot near the mouse pointer: beside it when wandering anywhere, or on the
// floor under it. The two pets take opposite sides.
async function spotNearYou() {
  const p = await desk.cursor();
  const above = displays.filter((a) => p.x >= a.x && p.x < a.x + a.width);
  const area = nearest(above.length ? above : displays, p.x, p.y);
  const side = PET === 0 ? -1 : 1;
  const want = roam() ? { x: p.x - W / 2 + side * 80, y: p.y - GROUND + 50 } : { x: p.x - W / 2 + side * 60, y: floorY(area) };
  return { area, p, ...clampInto(area, want.x, want.y) };
}

// Pop in from the edge of the screen you're on, nearest side first.
function popIn(spot) {
  const fromLeft = spot.p.x - spot.area.x < spot.area.x + spot.area.width - spot.p.x;
  pet.area = spot.area;
  pet.x = fromLeft ? spot.area.x - W : spot.area.x + spot.area.width;
  pet.y = spot.y;
  pet.vy = 0;
  desk.move(pet.x, pet.y);
  desk.setVisible(true);
}

async function runToYou(then) {
  const spot = await spotNearYou();
  if (pet.state === 'hidden' || pet.state === 'leave' || spot.area !== pet.area) popIn(spot);
  pet.tx = spot.x;
  pet.ty = spot.y;
  pet.onArrive = then;
  setState('run');
}

// ---------- Claude Code notes (pet 0 only) ----------
async function claudeNote(note) {
  if (!prefs.claudeNotes) return;
  const same = pet.notes.find((n) => n.kind === note.kind && n.project === note.project);
  if (!same) pet.notes.push(note);
  if (pet.state === 'held') return; // you're already holding it
  if (pet.state === 'notify') { A.mrrp(); return; }
  if (pet.state === 'sleep') say('alert', 0.6);
  runToYou(arrived);
}

function arrived() {
  // Came back out because hiding was switched off, not for a note.
  if (!pet.notes.length) { setState('sit', secs(2, 4)); return; }
  pet.nags = 0;
  setState('notify', 25 * FPS);
  if (pet.notes.some((n) => n.kind === 'needs')) { A.mrrp(); setTimeout(speak, 250); }
  else { speak(); setTimeout(speak, 700); }
}

// You clicked the pet while it was holding a note.
function acknowledge() {
  pet.notes = [];
  desk.focusClaude();
  say('heart', 1);
  if (hiding()) setTimeout(goHide, 600);
  else setState('sit', secs(2, 4));
}

// ---------- doomscrolling ----------
// States the pet drops to come and watch you doomscroll. Anything else
// (holding a Claude note, being carried, on a break) finishes first, and
// keepWatching() picks it up once it's free.
const WATCH_FROM = ['sit', 'walk', 'play', 'stretch', 'chase', 'desk', 'dream', 'sleep', 'lie'];

function comeWatch() {
  // Come and sit by you looking sad. In the middle of a focus session, it's cross too.
  if (focus.phase === 'focus') say('text', 2, 'focus!');
  else say('alert', 0.8);
  runToYou(() => {
    faceCursor();
    A.whimper();
    pet.watched = 0;
    setState('watch', secs(3, 5));
  });
}

// Checked once a second: still on a feed and the pet's free? Over it comes.
// Reacting only when scrolling started missed it whenever the pet was busy at
// that moment, and scrolling a feed then looked like "using the mouse".
function keepWatching() {
  if (prefs.doomHealth && health.scrolling && WATCH_FROM.includes(pet.state)) comeWatch();
}

function onHealth(h) {
  const was = health.scrolling;
  health = h;
  if (!prefs.doomHealth) return;
  if (h.scrolling && !was) keepWatching();
  if (h.swatted) return; // swat() does its own celebrating
  if (!h.scrolling && was && (pet.state === 'watch' || pet.state === 'run')) {
    // You stopped. Happy hop.
    pet.onArrive = null;
    say('heart', 1.5);
    speak();
    hop(8);
  }
}

// ---------- swatting the tab shut ----------
const SWAT_AFTER = 8; // seconds of watching you scroll before it does something about it
const SWAT_TICKS = 30;

// Wind up for half a second, swing the paw out, close the tab at full stretch.
function swat() {
  const n = SWAT_TICKS - pet.timer;
  pet.reach = n < 14 ? 0 : Math.min(1, (n - 14) / 3);
  if (n === 17) {
    A.mrrp(1.5);
    desk.closeTab().then((closed) => {
      if (closed) {
        say('text', 1.6, 'bap!');
        setTimeout(() => { say('heart', 1.5); speak(); }, 1300);
      } else {
        // Already gone, or it couldn't reach it: go back to watching.
        pet.watched = 0;
      }
    });
  }
  if (--pet.timer <= 0) {
    pet.reach = 0;
    if (health.scrolling && prefs.doomHealth) { pet.watched = 0; setState('watch', secs(3, 5)); }
    else setState('sit', secs(2, 4));
  }
}

// ---------- two pets ----------
function playdate(at) {
  if (!['sit', 'walk'].includes(pet.state)) return;
  const side = pet.x < at.x ? -1 : 1;
  pet.tx = at.x + side * 75;
  pet.ty = roam() ? at.y : floorY();
  pet.onArrive = () => {
    pet.dir = side < 0 ? 1 : -1; // face your friend
    say('heart', 1.4);
    desk.greet();
    setState('play', secs(2, 3));
  };
  setState('run');
}

function greet(from) {
  if (!['sit', 'walk', 'play'].includes(pet.state)) return;
  pet.dir = from.x > pet.x ? 1 : -1;
  say('heart', 1.4);
  speak();
  hop(7);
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
  if (pet.startleCool > 0) pet.startleCool--;
  if (pet.listen > 0) pet.listen--;
  if (pet.twitch > 0) pet.twitch--;
  const rel = A.mic.read();
  if (DEBUG && pet.tick % 15 === 0) console.log(`mic ${A.mic.db.toFixed(1)} dB, room ${(A.mic.ambient ?? 0).toFixed(1)}, +${rel.toFixed(1)}, ${pet.state}${pet.listen ? ' listening' : ''} x=${Math.round(pet.x)} y=${Math.round(pet.y)} health=${Math.round(health.health)}`);
  // Only react while it's idling. Running to you or holding a note comes first.
  if (!['sit', 'walk', 'sleep'].includes(pet.state)) return;

  if (rel > LOUD_DB && A.mic.db > LOUD_ABS && pet.startleCool === 0) {
    startle();
    return;
  }
  heard = rel >= VOICE_DB ? heard + 1 : 0;
  if (heard < VOICE_TICKS) {
    pet.voice = Math.max(0, pet.voice - 1);
    return;
  }
  if (pet.state === 'sleep') {
    // Talking near a sleeping pet makes its ear flick, and keeping it up wakes it.
    pet.voice++;
    if (pet.twitch === 0 && Math.random() < 0.1) pet.twitch = 8;
    if (pet.voice > 2 * FPS) { pet.voice = 0; wake(); }
    return;
  }
  if (pet.listen === 0) faceCursor();
  pet.listen = Math.round(1.5 * FPS);
  // Stop and look at you, and don't wander off mid-sentence.
  if (pet.state === 'walk') setState('sit', secs(2, 3));
  else if (pet.state === 'sit') pet.timer = Math.max(pet.timer, FPS);
}

function startle() {
  pet.startleCool = 3 * FPS;
  pet.listen = 0;
  say('alert', 1);
  A.mrrp(1.4);
  hop(12);
}

function wake() {
  say('alert', 1);
  A.mrrp();
  setState('stretch', secs(1.2, 1.6));
}

// The pet can't see you, so it looks toward the mouse pointer instead.
async function faceCursor() {
  const p = await desk.cursor();
  pet.dir = p.x < pet.x + W / 2 ? -1 : 1;
}

function patted() {
  if (pet.state === 'notify' || (pet.state === 'run' && pet.notes.length)) { acknowledge(); return; }
  if (pet.state === 'sleep' || pet.state === 'lie') { wake(); return; }
  if (pet.state === 'watch') { say('text', 2, 'close it?'); A.whimper(); return; }
  if (pet.state === 'break') { say('heart', 1.4); A.purr(1.4); return; }
  if (pet.state === 'dream') { say('alert', 0.6); setState('sit', secs(2, 4)); return; }
  if (Math.random() < 0.5) { say('heart', 1.6); A.purr(1.6); }
  else { say('meow'); speak(); }
  if (['walk', 'chase', 'play'].includes(pet.state)) setState('sit', secs(2, 4));
}

// ---------- drawing ----------
const POSES = {
  walk: 'walk', run: 'run', chase: 'run', leave: 'run',
  sit: 'sit', notify: 'sit', watch: 'sit', play: 'play',
  sleep: 'sleep', lie: 'lie', fall: 'jump', stretch: 'stretch', held: 'held',
  desk: 'desk', dream: 'sit', break: 'sleep', swat: 'swat',
};

function drawPet() {
  const appearance = me();
  let eyes;
  const t = pet.tick;
  let look = prefs.eyes ? pet.look : null;
  if (pet.state === 'dream') { eyes = 'open'; look = { x: 0.2, y: -1 }; }
  else if (['sit', 'walk', 'watch', 'desk'].includes(pet.state) && mood() !== 'sick' && t % 120 < 4) eyes = 'shut';
  else if (pet.state === 'notify' || pet.listen > 0 || (prefs.eyes && pet.near && mood() !== 'sick')) eyes = 'wide';
  else if (pet.state === 'play' || pet.state === 'chase') eyes = mood() === 'happy' ? 'wide' : undefined;
  const d = pet.desk;
  const r = Art.draw(ctx, {
    x: pet.state === 'desk' ? DW / 2 - 8 : DW / 2, // leave room for the mouse
    y: DG,
    look,
    reach: pet.reach || 0,
    basket: pet.state === 'break',
    desk: {
      left: d.left, right: d.right, leftDown: d.leftDown > 0, rightDown: d.rightDown > 0,
      lit: d.lit, wheel: d.wheel > 0 ? (d.wheel % 2) + 1 : 0,
    },
    dir: pet.dir,
    t,
    pose: POSES[pet.state] || 'stand',
    mood: mood(),
    eyes,
    twitch: pet.twitch > 0 && t % 4 < 2,
    mouth: pet.bubble && pet.bubble.kind === 'meow' ? 'open' : undefined,
    ...appearance,
  });
  pet.head = { x: r.headX, y: r.headY, top: r.top };
}

const FONT = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

function roundBox(x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = '#4a3428';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 7);
  ctx.fill();
  ctx.stroke();
}

// The health bar: shows while you hover, while you're doomscrolling, and
// whenever health is low.
function showBar() {
  return prefs.doomHealth && (hovering || health.scrolling || health.health < 40 || pet.state === 'watch');
}

function drawHealth(top) {
  const h = Math.max(0, Math.min(100, health.health));
  const bw = 54;
  const x = Math.round(pet.head.x - bw / 2 + 6);
  const y = top - 12;
  const color = h > 60 ? '#5cc46e' : h > 30 ? '#f2b33d' : '#e5554f';
  ctx.fillStyle = 'rgba(255,250,240,0.95)';
  ctx.strokeStyle = '#4a3428';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, bw, 8, 4);
  ctx.fill();
  ctx.stroke();
  const pulse = health.scrolling && Math.floor(pet.tick / 8) % 2 ? 0.55 : 1;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 1.5, y + 1.5, Math.max(0, (bw - 3) * (h / 100)), 5, 2.5);
  ctx.fill();
  ctx.globalAlpha = 1;
  // A little heart on the left.
  ctx.fillStyle = '#e5554f';
  ctx.beginPath();
  const hx = x - 9;
  const hy = y + 3;
  ctx.moveTo(hx, hy + 5);
  ctx.bezierCurveTo(hx - 6, hy + 1, hx - 4, hy - 4, hx, hy - 1);
  ctx.bezierCurveTo(hx + 4, hy - 4, hx + 6, hy + 1, hx, hy + 5);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.stroke();
  return y;
}

// Two-line bubble: "done!" or "psst!" on top, the project underneath.
function drawNote(bottom) {
  const done = !pet.notes.some((n) => n.kind === 'needs');
  const top = done ? 'done!' : 'psst!';
  let sub = pet.notes.length ? pet.notes[0].project : '';
  if (pet.notes.length > 1) sub = `${pet.notes.length} chats`;
  if (sub.length > 16) sub = sub.slice(0, 15) + '.';
  ctx.font = FONT;
  const bw = Math.max(ctx.measureText(top).width, ctx.measureText(sub).width) + 14;
  const bx = Math.max(2, Math.min(DW - bw - 2, pet.head.x - bw / 2));
  const by = bottom - 38 + (Math.floor(pet.tick / 15) % 2);
  roundBox(bx, by, bw, 34, done ? '#fffaf0' : '#fff1c9');
  ctx.fillStyle = '#4a3428';
  ctx.fillText(top, bx + 7, by + 15);
  ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(sub, bx + 7, by + 28);
}

function drawHeart(cx, cy, r) {
  ctx.fillStyle = '#f2667f';
  ctx.strokeStyle = '#4a3428';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy + r);
  ctx.bezierCurveTo(cx - r * 1.6, cy, cx - r, cy - r * 1.2, cx, cy - r * 0.35);
  ctx.bezierCurveTo(cx + r, cy - r * 1.2, cx + r * 1.6, cy, cx, cy + r);
  ctx.fill();
  ctx.stroke();
}

function drawBubble(bottom) {
  if (pet.state === 'notify' || (pet.state === 'run' && pet.notes.length)) { drawNote(bottom); return; }
  const hx = pet.head.x;
  if (pet.state === 'dream' && !pet.bubble) {
    // A thought cloud with three dots drifting in.
    const n = Math.floor(pet.tick / 20) % 4;
    const cx = hx + 16;
    const cy = bottom - 14;
    roundBox(cx - 15, cy - 9, 30, 17, '#fffaf0');
    ctx.fillStyle = '#4a3428';
    for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.arc(cx - 7 + i * 7, cy - 0.5, 1.8, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.arc(cx - 12, cy + 12, 2.6, 0, Math.PI * 2); ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.strokeStyle = '#4a3428'; ctx.lineWidth = 1.4; ctx.stroke();
    return;
  }
  if ((pet.state === 'sleep' || pet.state === 'break') && !pet.bubble) {
    ctx.fillStyle = '#4a3428';
    const phase = (pet.tick % 60) / 60;
    ctx.globalAlpha = 1 - phase * 0.6;
    ctx.font = '700 12px -apple-system, sans-serif';
    ctx.fillText('z', hx + 14 * pet.dir, bottom + 10 - phase * 10);
    ctx.font = '700 16px -apple-system, sans-serif';
    ctx.fillText('Z', hx + 24 * pet.dir, bottom - 2 - phase * 10);
    ctx.globalAlpha = 1;
    return;
  }
  if (pet.listen > 0 && !pet.bubble) {
    // Little sound waves by the ear.
    ctx.strokeStyle = '#4a3428';
    ctx.lineWidth = 2;
    const ex = hx + pet.dir * 26;
    const ey = bottom + 26;
    for (let i = 0; i < 3; i++) {
      if ((pet.tick >> 2) % 3 < i) continue;
      ctx.beginPath();
      const r = 5 + i * 5;
      if (pet.dir > 0) ctx.arc(ex, ey, r, -0.6, 0.6);
      else ctx.arc(ex, ey, r, Math.PI - 0.6, Math.PI + 0.6);
      ctx.stroke();
    }
    return;
  }
  if (!pet.bubble) return;
  const rise = Math.min(8, (pet.bubble.max - pet.bubble.ttl) * 0.3);
  if (pet.bubble.kind === 'heart') {
    drawHeart(hx, bottom - 10 - rise, 7);
    return;
  }
  const text = pet.bubble.kind === 'meow' ? word() : pet.bubble.kind === 'text' ? pet.bubble.text : '!';
  ctx.font = FONT;
  const bw = ctx.measureText(text).width + 14;
  const bx = Math.max(2, Math.min(DW - bw - 2, hx - bw / 2));
  const by = bottom - 26;
  roundBox(bx, by, bw, 21, '#fffaf0');
  ctx.fillStyle = '#4a3428';
  ctx.fillText(text, bx + 7, by + 15);
}

// The focus clock: a little pill with the time left and a filling bar.
function drawClock(top) {
  const left = Math.max(0, Math.round((focus.endsAt - Date.now()) / 1000));
  const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const bw = ctx.measureText(text).width + 22;
  const x = Math.round(Math.max(2, Math.min(DW - bw - 2, pet.head.x - bw / 2)));
  const y = top - 17;
  roundBox(x, y, bw, 15, '#fffaf0');
  const done = focus.total ? 1 - left / focus.total : 0;
  ctx.fillStyle = 'rgba(92,184,122,0.35)';
  ctx.beginPath();
  ctx.roundRect(x + 1.5, y + 1.5, (bw - 3) * done, 12, 6);
  ctx.fill();
  // A tiny clock face.
  ctx.strokeStyle = '#4a3428';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(x + 8.5, y + 7.5, 3.6, 0, Math.PI * 2);
  ctx.moveTo(x + 8.5, y + 7.5);
  ctx.lineTo(x + 8.5, y + 5);
  ctx.moveTo(x + 8.5, y + 7.5);
  ctx.lineTo(x + 10.3, y + 7.5);
  ctx.stroke();
  ctx.fillStyle = '#4a3428';
  ctx.fillText(text, x + 15, y + 11.5);
  return y;
}

function draw() {
  ctx.clearRect(0, 0, DW, DH);
  // A solid green box behind the pet, for keying it out in OBS.
  if (prefs.greenScreen) { ctx.fillStyle = '#00ff00'; ctx.fillRect(0, 0, DW, DH); }
  drawPet();
  let bottom = pet.head.top;
  if (showBar()) bottom = drawHealth(bottom) - 2;
  if (prefs.focus && focus.phase === 'focus' && pet.state !== 'notify') bottom = drawClock(bottom) - 2;
  drawBubble(bottom);
}

// The menu bar icon: the main pet's face, 18pt at 2x.
function sendTrayIcon() {
  if (PET !== 0) return;
  const look = me();
  const sp = Art.SPECIES[look.species];
  const c = document.createElement('canvas');
  c.width = c.height = 36;
  const g = c.getContext('2d');
  const tall = 18 - sp.earTop + 2;
  const s = Math.min(34 / 52, 34 / tall);
  Art.face(g, { ...look, x: 18, y: 18 - ((sp.earTop + 18) / 2) * s, s, eyes: 'open' });
  desk.trayIcon(c.toDataURL('image/png').split(',')[1]);
}

// ---------- mouse: hover, click to pat, drag to carry ----------
// The window ignores the mouse everywhere except over the pet's own pixels,
// so clicks on the transparent parts land on whatever is underneath.
let hovering = false;
let drag = null;

function opaqueAt(x, y) {
  if (prefs.locked) return false; // locked: never catch the mouse
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  return ctx.getImageData(Math.floor(x * DPR), Math.floor(y * DPR), 1, 1).data[3] > 0;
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
  drag = { sx: e.screenX, sy: e.screenY, offX: e.screenX - pet.x, offY: e.screenY - pet.y, moved: false };
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.screenX - drag.sx, e.screenY - drag.sy) > 4) {
    drag.moved = true;
    pet.onArrive = null;
    setState('held');
  }
  if (drag.moved) {
    pet.x = e.screenX - drag.offX;
    pet.y = e.screenY - drag.offY;
  }
});

canvas.addEventListener('pointerup', () => {
  if (!drag) return;
  const moved = drag.moved;
  drag = null;
  if (!moved) { patted(); return; }
  pet.vy = 0;
  pet.keepWalking = false;
  updateArea();
  if (roam()) {
    // Set down right where you let go.
    Object.assign(pet, clampInto(pet.area, pet.x, pet.y));
    setState('sit', secs(2, 4));
  } else setState('fall');
});

// ---------- commands from the tray menu and the other pet ----------
desk.onClaude((note) => { if (PET === 0) claudeNote(note); });
desk.onHealth(onHealth);
desk.onInput(onInput);
desk.onFocus(onFocus);

desk.onCommand(async (cmd, arg) => {
  if (cmd === 'screens-changed') { await loadDisplays(); updateArea(); return; }
  if (pet.state === 'hidden' && cmd !== 'come') return;
  if (cmd === 'nap') setState('sleep', secs(60, 120));
  if (cmd === 'wake') wake();
  if (cmd === 'playdate') playdate(arg);
  if (cmd === 'greet') greet(arg);
  if (cmd === 'come') {
    // Drop in from just above the mouse pointer.
    const p = await desk.cursor();
    if (pet.state === 'hidden') desk.setVisible(true);
    pet.x = p.x - W / 2 + (PET === 0 ? -40 : 40);
    pet.y = p.y - GROUND - 40;
    updateArea();
    pet.landY = Math.min(floorY(), pet.y + 70);
    pet.vy = 0;
    pet.keepWalking = false;
    setState('fall');
    say('meow');
    speak();
  }
});

async function applySettings(s) {
  const wasHiding = hiding();
  const wasRoaming = prefs.roam;
  prefs = s;
  canvas.title = me().petName; // shows the name when you hover over the pet
  sendTrayIcon();
  if (!s.claudeNotes && pet.notes.length) {
    // Switched off while holding a note: drop it.
    pet.notes = [];
    if (pet.state === 'notify' || pet.state === 'run') setState('sit', secs(2, 4));
  }
  if (!s.doomHealth && pet.state === 'watch') setState('sit', secs(2, 4));
  if (!s.typing && pet.state === 'desk') setState('sit', secs(2, 4));
  if (!s.focus && pet.state === 'break') setState('sit', secs(2, 4));
  if (s.locked) setHover(false);
  // Wandering switched off: drop back down to the bottom.
  if (wasRoaming && !s.roam && !['hidden', 'leave', 'held'].includes(pet.state)) {
    pet.vy = 0;
    setState('fall');
  }
  if (hiding(s) && !wasHiding && !['hidden', 'leave', 'notify', 'run'].includes(pet.state)) goHide();
  if (!hiding(s) && wasHiding && (pet.state === 'hidden' || pet.state === 'leave')) runToYou(null);
  A.setMuted(!s.sound);
  // Don't wait for the mic: getUserMedia can sit on a permission prompt for
  // ages, and waiting here once kept the pets frozen until it was answered.
  if (s.listen) A.mic.start().then((ok) => { if (!ok) desk.micFailed(); });
  else A.mic.stop();
}
desk.onSettings(applySettings);

// ---------- start ----------
(async () => {
  const pos = await desk.position();
  pet.x = pos.x;
  pet.y = pos.y;
  await loadDisplays();
  updateArea();
  pet.y = floorY();
  health = await desk.getHealth();
  const f = await desk.getFocus();
  focus = { phase: f.phase, endsAt: Date.now() + f.left * 1000, total: f.total };
  await applySettings(await desk.getSettings());
  if (hiding()) hide();
  setInterval(() => {
    update();
    if (pet.state !== 'hidden') draw();
  }, 1000 / FPS);
})();
