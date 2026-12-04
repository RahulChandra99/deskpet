// The cat's brain and drawing. Runs at 30 ticks a second.
// The window is just big enough for the cat plus a speech bubble, and the whole
// window moves around the screen as the cat walks.
const S = window.Sprites;
const canvas = document.getElementById('cat');
const ctx = canvas.getContext('2d');

const FPS = 30;
const PX = 4; // screen pixels per sprite pixel
const SPR_W = S.WIDTH * PX;
const SPR_H = S.HEIGHT * PX;
const SX = Math.round((canvas.width - SPR_W) / 2);
const SY = canvas.height - SPR_H;
const WALK_SPEED = 1.5;
const GRAVITY = 1.2;

const cat = {
  x: 0, y: 0, w: 0, h: 0,
  dir: 1,
  state: 'sit',
  timer: 2 * FPS,
  tick: 0,
  vy: 0,
  area: null,
  bubble: null, // { kind: 'meow' | 'heart' | 'alert', ttl }
};

const rand = (a, b) => a + Math.random() * (b - a);
const secs = (a, b) => Math.round(rand(a, b) * FPS);
const floorY = () => cat.area.y + cat.area.height - cat.h;

function setState(state, timer = 0) {
  cat.state = state;
  cat.timer = timer;
  desk.reportState(state);
}

async function refreshArea() {
  cat.area = await desk.workArea(cat.x + cat.w / 2, cat.y + cat.h / 2);
  const grounded = cat.state !== 'held' && cat.state !== 'fall';
  if (grounded && Math.abs(cat.y - floorY()) > 1) {
    if (cat.y > floorY()) cat.y = floorY();
    else { cat.vy = 0; setState('fall'); }
  }
}

function say(kind, seconds = 1.5) {
  cat.bubble = { kind, ttl: Math.round(seconds * FPS), max: Math.round(seconds * FPS) };
}

// ---------- behaviour ----------

function update() {
  cat.tick++;
  if (cat.bubble && --cat.bubble.ttl <= 0) cat.bubble = null;
  if (cat.tick % 60 === 0) refreshArea();

  switch (cat.state) {
    case 'walk': {
      cat.x += WALK_SPEED * cat.dir;
      // Let the transparent margin of the window hang off the edge, so the
      // cat's own body touches the screen edge before it turns.
      const minX = cat.area.x - SX;
      const maxX = cat.area.x + cat.area.width - cat.w + SX;
      if (cat.x <= minX) { cat.x = minX; cat.dir = 1; }
      if (cat.x >= maxX) { cat.x = maxX; cat.dir = -1; }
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
      if (cat.y >= floorY()) {
        cat.y = floorY();
        cat.vy = 0;
        setState('sit', secs(2, 4));
      }
      break;
    case 'held':
      break;
  }

  desk.move(cat.x, cat.y);
}

function pet() {
  if (cat.state === 'sleep') {
    say('alert', 1);
    setState('sit', secs(2, 4));
    return;
  }
  say(Math.random() < 0.5 ? 'heart' : 'meow');
  if (cat.state === 'walk') setState('sit', secs(2, 4));
}

// ---------- drawing ----------

const frameCache = new Map();
function frame(opts) {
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
        eyes: t % 110 < 4 ? 'shut' : 'open',
      });
    case 'sleep':
      return frame({ legs: 'loaf', tail: 'up', eyes: 'shut' });
    case 'held':
      return frame({ legs: 'stepA', tail: 'swish', eyes: 'open' });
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
      ctx.fillStyle = S.COLORS[ch];
      const col = flip ? w - 1 - c : c;
      ctx.fillRect(x0 + col * scale, y0 + r * scale, scale, scale);
    }
  }
}

// Middle of the cat's head in canvas coordinates (head is on the right of the sprite).
function headX() {
  const headCol = 19;
  return cat.dir > 0 ? SX + headCol * PX : SX + (S.WIDTH - 1 - headCol) * PX;
}

function drawBubble() {
  const hx = headX();
  if (cat.state === 'sleep') {
    ctx.fillStyle = S.COLORS.o;
    ctx.font = 'bold 12px monospace';
    const phase = (cat.tick % 60) / 60;
    ctx.globalAlpha = 1 - phase * 0.6;
    ctx.fillText('z', hx + 6, SY - 2 - phase * 10);
    ctx.font = 'bold 16px monospace';
    ctx.fillText('Z', hx + 14, SY - 14 - phase * 10);
    ctx.globalAlpha = 1;
    return;
  }
  if (!cat.bubble) return;
  const rise = Math.min(8, (cat.bubble.max - cat.bubble.ttl) * 0.3);
  if (cat.bubble.kind === 'heart') {
    drawPixels(S.HEART, hx - 10, SY - 22 - rise, 3, false);
    return;
  }
  const text = cat.bubble.kind === 'meow' ? 'meow' : '!';
  ctx.font = 'bold 12px monospace';
  const tw = ctx.measureText(text).width;
  const bw = tw + 12;
  const bx = Math.max(2, Math.min(canvas.width - bw - 2, hx - bw / 2));
  const by = SY - 26;
  ctx.fillStyle = '#fffaf0';
  ctx.strokeStyle = S.COLORS.o;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 20, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = S.COLORS.o;
  ctx.fillText(text, bx + 6, by + 14);
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Slow breathing while asleep.
  const breathe = cat.state === 'sleep' && Math.floor(cat.tick / 30) % 2 ? 1 : 0;
  drawPixels(currentFrame(), SX, SY + breathe, PX, cat.dir < 0);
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
  await refreshArea();
  setState(cat.y < floorY() ? 'fall' : 'sit', secs(2, 4));
});

// ---------- tray menu commands ----------

desk.onCommand(async (cmd) => {
  if (cmd === 'nap') setState('sleep', secs(60, 120));
  if (cmd === 'wake') { say('alert', 1); setState('sit', secs(2, 4)); }
  if (cmd === 'screens-changed') await refreshArea();
  if (cmd === 'come') {
    // Drop the cat from just above the mouse pointer.
    const p = await desk.cursor();
    cat.x = p.x - cat.w / 2;
    cat.y = p.y - cat.h;
    await refreshArea();
    cat.vy = 0;
    setState('fall');
    say('meow');
  }
});

// ---------- start ----------

(async () => {
  const pos = await desk.position();
  Object.assign(cat, pos);
  await refreshArea();
  cat.y = floorY();
  setInterval(() => { update(); draw(); }, 1000 / FPS);
})();
