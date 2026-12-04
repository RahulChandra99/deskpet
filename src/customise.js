// The Customise window. Every change is saved straight away and the pet on
// your desktop updates live, so there's no Save button, only Done.
const S = window.Sprites;
let prefs = null;

function draw(canvas, rows, px, palette, flip = false) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const w = rows[0].length;
  const x0 = Math.round((canvas.width - w * px) / 2);
  const y0 = canvas.height - rows.length * px;
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (ch === '.') return;
      ctx.fillStyle = palette[ch];
      ctx.fillRect(x0 + (flip ? w - 1 - x : x) * px, y0 + y * px, px, px);
    })
  );
}

// ---------- big preview: walks in place, then sits and blinks ----------
const preview = document.getElementById('preview');
let tick = 0;
setInterval(() => {
  if (!prefs) return;
  tick++;
  const phase = tick % 180; // 6 seconds at 30fps
  const look = { species: prefs.species, accessory: prefs.accessory };
  const opts =
    phase < 100
      ? { legs: Math.floor(tick / 6) % 2 ? 'stepA' : 'stepB', tail: Math.floor(tick / 12) % 2 ? 'up' : 'swish' }
      : { legs: 'loaf', tail: Math.floor(tick / 20) % 2 ? 'up' : 'swish', eyes: phase % 60 < 4 ? 'shut' : 'open' };
  draw(preview, S.build({ ...look, ...opts }), 6, S.palette(prefs.coat, prefs.accent));
}, 1000 / 30);

// ---------- pickers ----------
function pressed(container, value) {
  for (const el of container.children) el.setAttribute('aria-pressed', String(el.dataset.value === value));
}

const speciesRow = document.getElementById('species');
const coatsRow = document.getElementById('coats');
const accessoriesRow = document.getElementById('accessories');
const accentsRow = document.getElementById('accents');
const nameInput = document.getElementById('name');

function buildPickers() {
  speciesRow.replaceChildren(
    ...Object.entries(S.SPECIES).map(([key, sp]) => {
      const b = document.createElement('button');
      b.className = 'tile';
      b.dataset.value = key;
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 48;
      b.append(c, sp.label);
      // Switching animal also switches to that animal's usual coat; you can change it after.
      b.onclick = () => {
        desk.set('species', key);
        desk.set('coat', sp.coat);
      };
      return b;
    })
  );

  coatsRow.replaceChildren(
    ...Object.entries(S.COATS).map(([key, c]) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.value = key;
      b.title = c.label;
      b.style.background = c.b;
      b.onclick = () => desk.set('coat', key);
      return b;
    })
  );

  accessoriesRow.replaceChildren(
    ...Object.entries(S.ACCESSORIES).map(([key, a]) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.value = key;
      b.textContent = a.label;
      b.onclick = () => desk.set('accessory', key);
      return b;
    })
  );

  accentsRow.replaceChildren(
    ...Object.entries(S.ACCENTS).map(([key, hex]) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.value = key;
      b.title = key[0].toUpperCase() + key.slice(1);
      b.style.background = hex;
      b.onclick = () => desk.set('accent', key);
      return b;
    })
  );
}

function render(s) {
  prefs = s;
  document.title = `Customise ${s.petName}`;
  // Each animal tile shows that animal in your current coat and accessory.
  for (const tile of speciesRow.children) {
    const sp = S.SPECIES[tile.dataset.value];
    const coat = tile.dataset.value === s.species ? s.coat : sp.coat;
    draw(tile.querySelector('canvas'), S.build({ species: tile.dataset.value, legs: 'loaf' }), 2, S.palette(coat, s.accent));
  }
  pressed(speciesRow, s.species);
  pressed(coatsRow, s.coat);
  pressed(accessoriesRow, s.accessory);
  pressed(accentsRow, s.accent);
  accentsRow.style.display = s.accessory === 'none' ? 'none' : 'flex';
  if (document.activeElement !== nameInput) nameInput.value = s.petName;
}

// Save the name as you type, but only once it isn't empty.
nameInput.addEventListener('input', () => {
  const v = nameInput.value.trim();
  if (v) desk.set('petName', v);
});
nameInput.addEventListener('blur', () => { nameInput.value = prefs.petName; });
document.getElementById('done').onclick = () => desk.close();

buildPickers();
desk.onSettings(render);
desk.getSettings().then(render);
