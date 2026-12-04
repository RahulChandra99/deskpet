// The Customise window. Every change is saved straight away and the pets on
// your desktop update live, so there's no Save button, only Done.
let prefs = null;
let which = 0; // which pet you're editing
const look = () => prefs.pets[which];

// A canvas sized for the screen's pixel density, so the drawing stays sharp.
function sharp(canvas, w, h) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  return ctx;
}

// ---------- big preview: walks, sits, plays, naps ----------
const preview = document.getElementById('preview');
const pctx = sharp(preview, 200, 128);
let tick = 0;
setInterval(() => {
  if (!prefs) return;
  tick++;
  const phase = tick % 360; // 12 seconds at 30fps
  const pose = phase < 110 ? 'walk' : phase < 200 ? 'sit' : phase < 260 ? 'play' : phase < 330 ? 'sleep' : 'stretch';
  const eyes = pose === 'sit' && phase % 70 < 4 ? 'shut' : undefined;
  pctx.clearRect(0, 0, 200, 128);
  Art.draw(pctx, { ...look(), x: 100, y: 118, s: 1.25, t: tick, pose, eyes });
}, 1000 / 30);

// ---------- pickers ----------
function pressed(container, value) {
  for (const el of container.children) el.setAttribute('aria-pressed', String(el.dataset.value === value));
}

const tabs = document.getElementById('tabs');
const speciesRow = document.getElementById('species');
const coatsRow = document.getElementById('coats');
const accessoriesRow = document.getElementById('accessories');
const accentsRow = document.getElementById('accents');
const nameInput = document.getElementById('name');
const set = (key, value) => desk.set(which, key, value);

function buildPickers() {
  speciesRow.replaceChildren(
    ...Object.entries(Art.SPECIES).map(([key, sp]) => {
      const b = document.createElement('button');
      b.className = 'tile';
      b.dataset.value = key;
      const c = document.createElement('canvas');
      sharp(c, 64, 56);
      b.append(c, sp.label);
      // Switching animal also switches to that animal's usual coat; you can change it after.
      b.onclick = () => {
        set('species', key);
        set('coat', sp.coat);
      };
      return b;
    })
  );

  coatsRow.replaceChildren(
    ...Object.entries(Art.COATS).map(([key, c]) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.value = key;
      b.title = c.label;
      b.style.background = c.b;
      b.onclick = () => set('coat', key);
      return b;
    })
  );

  accessoriesRow.replaceChildren(
    ...Object.entries(Art.ACCESSORIES).map(([key, a]) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.value = key;
      b.textContent = a.label;
      b.onclick = () => set('accessory', key);
      return b;
    })
  );

  accentsRow.replaceChildren(
    ...Object.entries(Art.ACCENTS).map(([key, hex]) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.value = key;
      b.title = key[0].toUpperCase() + key.slice(1);
      b.style.background = hex;
      b.onclick = () => set('accent', key);
      return b;
    })
  );
}

function render(s) {
  prefs = s;
  if (!s.secondPet) which = 0;
  // One tab per pet, only when there are two.
  tabs.style.display = s.secondPet ? 'flex' : 'none';
  tabs.replaceChildren(
    ...s.pets.map((p, i) => {
      const b = document.createElement('button');
      b.textContent = p.petName;
      b.setAttribute('aria-pressed', String(i === which));
      b.onclick = () => {
        which = i;
        nameInput.value = look().petName;
        render(prefs);
      };
      return b;
    })
  );
  const l = look();
  document.title = `Customise ${l.petName}`;
  // Each animal tile shows that animal in your current coat and accessory.
  for (const tile of speciesRow.children) {
    const key = tile.dataset.value;
    const ctx = tile.querySelector('canvas').getContext('2d');
    ctx.clearRect(0, 0, 64, 56);
    const coat = key === l.species ? l.coat : Art.SPECIES[key].coat;
    const s = key === 'bunny' ? 0.5 : 0.62; // bunny ears are tall
    Art.draw(ctx, { ...l, species: key, coat, x: 34, y: 54, s, pose: 'sit', noShadow: true });
  }
  pressed(speciesRow, l.species);
  pressed(coatsRow, l.coat);
  pressed(accessoriesRow, l.accessory);
  pressed(accentsRow, l.accent);
  accentsRow.style.display = l.accessory === 'none' ? 'none' : 'flex';
  if (document.activeElement !== nameInput) nameInput.value = l.petName;
}

// Save the name as you type, but only once it isn't empty.
nameInput.addEventListener('input', () => {
  const v = nameInput.value.trim();
  if (v) set('petName', v);
});
nameInput.addEventListener('blur', () => { nameInput.value = look().petName; });
document.getElementById('done').onclick = () => desk.close();

buildPickers();
desk.onSettings(render);
desk.getSettings().then(render);
