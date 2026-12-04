// Every animal, drawn with smooth canvas shapes (no pixel art).
// Loaded by the main process (it only reads the option lists), the pet windows
// and the Customise window.
//
// Coordinates: the pet faces right and stands on y = 0 with its body centred
// near x = 0, so up is negative y. draw() flips the whole thing to face left.
// Paint order: shadow, far legs, tail, body, near legs, head. The head draws
// its upright ears first, then itself, then the face, floppy ears and accessory.
(function (root) {
  const OUT = '#4a3428'; // soft brown outline, kinder than black
  const LW = 2.2;

  // ---------- options ----------
  const SPECIES = {
    puppy: { label: 'Puppy', word: 'woof', coat: 'cream', earTop: -18, tail: 0.6, tailW: 6 },
    cat: { label: 'Cat', word: 'meow', coat: 'grey', earTop: -29, tail: 1, tailW: 6.5 },
    bunny: { label: 'Bunny', word: 'boop', coat: 'white', earTop: -50, tail: 0, tailW: 0 },
    fox: { label: 'Fox', word: 'yip!', coat: 'ginger', earTop: -34, tail: 1.05, tailW: 11 },
  };
  // b main coat, s shade, d dark (ears, floppy ears), l light (muzzle, belly)
  const COATS = {
    cream: { label: 'Cream', b: '#f6dcae', s: '#e3bd85', d: '#b98450', l: '#fff7ea' },
    ginger: { label: 'Ginger', b: '#f4a259', s: '#dd8236', d: '#8a4a1f', l: '#fff3e3' },
    brown: { label: 'Brown', b: '#b8835a', s: '#986742', d: '#5c3a24', l: '#f0dcc6' },
    grey: { label: 'Grey', b: '#c9ceda', s: '#a8aebd', d: '#6f7484', l: '#f4f5f9' },
    white: { label: 'White', b: '#fdfcf8', s: '#e6e2d8', d: '#d4c8b8', l: '#ffffff' },
    black: { label: 'Black', b: '#47444f', s: '#34323b', d: '#232128', l: '#77737f', eye: '#f2d16b' },
    pink: { label: 'Pink', b: '#f9cbdc', s: '#eca8c3', d: '#cf7fa1', l: '#fff2f7' },
  };
  const ACCENTS = { red: '#e2445c', blue: '#4a7bd9', green: '#3fae6a', purple: '#9b5de5', yellow: '#f2c230' };
  const ACCESSORIES = {
    none: { label: 'None' },
    bow: { label: 'Bow' },
    collar: { label: 'Collar' },
    flower: { label: 'Flower' },
  };
  const PINK = '#f6a9b8';
  const GOLD = '#f4c542';

  // ---------- small drawing helpers ----------
  const TAU = Math.PI * 2;

  function lighten(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const ch = (v) => Math.min(255, Math.round(v + (255 - v) * amt));
    return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
  }

  function blob(ctx, fill, path, lw = LW) {
    ctx.beginPath();
    path();
    ctx.fillStyle = fill;
    ctx.fill();
    if (lw) {
      ctx.lineWidth = lw;
      ctx.strokeStyle = OUT;
      ctx.stroke();
    }
  }

  const oval = (ctx, x, y, rx, ry, rot = 0) => ctx.ellipse(x, y, rx, ry, rot, 0, TAU);

  // A rounded stroke with an outline: legs and tails.
  function limb(ctx, color, w, path) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    path();
    ctx.strokeStyle = OUT;
    ctx.lineWidth = w + LW * 2;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();
  }

  // ---------- poses ----------
  // Where the body, head, legs and tail go for a pose at tick t.
  function rig(pose, t, mood) {
    const R = {
      body: { x: -6, y: -27, rx: 23, ry: 15, rot: 0 },
      head: { x: 20, y: -46, rot: 0 },
      legs: [], // { hx, hy, fx, fy, far }
      paws: [], // tucked front paws when lying down
      haunch: null,
      tail: { x: -26, y: -31, mode: 'up' },
      shadow: 28,
    };
    const leg = (hx, hy, fx, fy, far) => R.legs.push({ hx, hy, fx, fy, far });
    const hip = -18;

    switch (pose) {
      case 'walk':
      case 'run': {
        const run = pose === 'run';
        const p = t * (run ? 0.55 : 0.28);
        const stride = run ? 10 : 6;
        const bob = Math.abs(Math.sin(p)) * (run ? 2.5 : 1);
        R.body.y -= bob;
        R.head.y -= bob;
        R.tail.y -= bob;
        if (run) { R.body.rx = 25; R.head.x = 22; R.tail.mode = 'stream'; }
        const step = (ph) => [Math.sin(ph) * stride, -Math.max(0, Math.cos(ph)) * (run ? 5 : 3)];
        const [a1, b1] = step(p);
        const [a2, b2] = step(p + Math.PI);
        leg(-21, hip - bob, -21 + a2, b2, true);
        leg(7, hip - bob, 7 + a1, b1, true);
        leg(-15, hip - bob, -15 + a1, b1, false);
        leg(13, hip - bob, 13 + a2, b2, false);
        break;
      }
      case 'sit':
      case 'play': {
        R.body = { x: -7, y: -25, rx: 17, ry: 19, rot: -0.25 };
        R.haunch = { x: -13, y: -12, rx: 14, ry: 11 };
        R.head = { x: 9, y: -52, rot: 0 };
        R.tail = { x: -22, y: -7, mode: 'curl' };
        R.paws.push({ x: -5, y: -2.5, far: false });
        leg(3, -22, 4, 0, true);
        if (pose === 'play') {
          // Batting at something in the air.
          const a = t * 0.45;
          leg(9, -24, 19 + Math.sin(a) * 4, -31 + Math.cos(a) * 6, false);
          R.head.rot = 0.12;
        } else leg(9, -22, 10, 0, false);
        R.shadow = 22;
        break;
      }
      case 'sleep':
      case 'lie': {
        const breathe = Math.sin(t * 0.1) * 0.8;
        R.body = { x: -4, y: -14, rx: 28, ry: 14 + breathe, rot: 0 };
        R.head = pose === 'sleep' ? { x: 17, y: -19, rot: 0.18 } : { x: 17, y: -26, rot: 0 };
        R.tail = { x: -30, y: -10, mode: 'wrap' };
        R.paws.push({ x: 10, y: -3, far: true }, { x: 17, y: -2.5, far: false });
        R.shadow = 32;
        break;
      }
      case 'jump': {
        R.body = { x: -4, y: -40, rx: 26, ry: 13, rot: -0.3 };
        R.head = { x: 22, y: -59, rot: -0.1 };
        R.tail = { x: -26, y: -34, mode: 'stream' };
        leg(-20, -32, -36, -22, true);
        leg(8, -38, 22, -32, true);
        leg(-15, -32, -31, -18, false);
        leg(12, -37, 27, -29, false);
        R.shadow = 0; // the window itself is in the air
        break;
      }
      case 'stretch': {
        R.body = { x: -4, y: -22, rx: 24, ry: 13, rot: 0.32 };
        R.head = { x: 19, y: -27, rot: 0.1 };
        R.tail = { x: -26, y: -34, mode: 'up' };
        leg(-22, -28, -22, 0, true);
        leg(10, -11, 33, -1.5, true);
        leg(-16, -28, -16, 0, false);
        leg(14, -10, 37, -1, false);
        break;
      }
      case 'held': {
        R.body = { x: 0, y: -38, rx: 14, ry: 20, rot: 0 };
        R.head = { x: 3, y: -66, rot: 0 };
        R.tail = { x: -6, y: -24, mode: 'hang' };
        leg(-5, -26, -6, -7, true);
        leg(4, -46, 6, -30, true);
        leg(1, -26, 1, -6, false);
        leg(9, -46, 11, -29, false);
        R.shadow = 0;
        break;
      }
      default: // stand
        leg(-21, hip, -21, 0, true);
        leg(7, hip, 7, 0, true);
        leg(-15, hip, -15, 0, false);
        leg(13, hip, 13, 0, false);
    }
    if ((mood === 'sad' || mood === 'sick') && (R.tail.mode === 'up' || R.tail.mode === 'stream')) R.tail.mode = 'low';
    if (mood === 'sad' || mood === 'sick') R.head.y += 2;
    return R;
  }

  // ---------- tail ----------
  function drawTail(ctx, sp, c, tl, t, mood) {
    const { x, y } = tl;
    if (sp.tail === 0) {
      // Bunny: a fluffy pom-pom.
      blob(ctx, c.l, () => oval(ctx, x - 3, y + 1, 7, 6.5));
      return;
    }
    const happy = mood === 'happy';
    const k = sp.tail;
    let sw = Math.sin(t * 0.08) * 4;
    if (sp === SPECIES.puppy) sw = Math.sin(t * (happy ? 0.7 : 0.25)) * (happy ? 7 : 3);
    const pts = {
      up: [[-14, 2], [-20, -18 + sw], [-12 + sw * 0.3, -26]],
      stream: [[-14, 0], [-24, -2], [-32, -8 + sw * 0.5]],
      low: [[-10, 6], [-16, 14], [-20, 22]],
      curl: [[-16, -2], [-12, 8], [6, 6]],
      wrap: [[-10, 14], [20, 16], [38, 12]],
      hang: [[-4, 10], [2, 18], [-4, 27]],
    }[tl.mode] || [[-14, 2], [-20, -18], [-12, -26]];
    const scaleFor = tl.mode === 'wrap' || tl.mode === 'curl' ? Math.max(k, 0.8) : k;
    const P = pts.map(([px, py]) => [x + px * scaleFor, y + py * scaleFor]);
    limb(ctx, c.b, sp.tailW, () => {
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(P[0][0], P[0][1], P[1][0], P[1][1], P[2][0], P[2][1]);
    });
    if (sp === SPECIES.fox) blob(ctx, c.l, () => oval(ctx, P[2][0], P[2][1], 6.5, 6.5));
  }

  // ---------- head ----------
  // Ears that stand up get drawn behind the head. droop goes 0 (perky) to 1 (flat).
  function earsBehind(ctx, spKey, c, droop, twitch) {
    if (spKey === 'cat' || spKey === 'fox') {
      const fox = spKey === 'fox';
      for (const side of [-1, 1]) {
        const tip = fox ? [19 * side, -33] : [16 * side, -28];
        const b1 = [18 * side, -5];
        const b2 = [3 * side, -16];
        const mid = [(b1[0] + b2[0]) / 2, (b1[1] + b2[1]) / 2];
        ctx.save();
        ctx.translate(mid[0], mid[1]);
        ctx.rotate(side * (droop * 0.7 + (twitch && side > 0 ? 0.35 : 0)));
        ctx.translate(-mid[0], -mid[1]);
        const path = (s) => {
          const cx = (b1[0] + b2[0] + tip[0]) / 3;
          const cy = (b1[1] + b2[1] + tip[1]) / 3;
          const p = (q) => [cx + (q[0] - cx) * s, cy + (q[1] - cy) * s];
          const [B1, B2, T] = [p(b1), p(b2), p(tip)];
          ctx.moveTo(B1[0], B1[1]);
          ctx.lineTo(T[0] + (B1[0] - T[0]) * 0.15, T[1] + (B1[1] - T[1]) * 0.15);
          ctx.quadraticCurveTo(T[0], T[1], T[0] + (B2[0] - T[0]) * 0.15, T[1] + (B2[1] - T[1]) * 0.15);
          ctx.lineTo(B2[0], B2[1]);
          ctx.closePath();
        };
        blob(ctx, c.b, () => path(1));
        if (fox) {
          // Dark tips.
          ctx.save();
          ctx.beginPath();
          path(1);
          ctx.clip();
          ctx.fillStyle = c.d;
          ctx.beginPath();
          oval(ctx, tip[0], tip[1], 9, 9);
          ctx.fill();
          ctx.restore();
        }
        blob(ctx, fox ? c.l : PINK, () => path(0.5), 0);
        ctx.restore();
      }
    }
    if (spKey === 'bunny') {
      for (const side of [-1, 1]) {
        const flop = droop * 1.5 + (twitch && side > 0 ? 0.4 : 0);
        ctx.save();
        ctx.translate(6 * side, -14);
        ctx.rotate(side * (0.12 + flop));
        blob(ctx, c.b, () => oval(ctx, 0, -17, 6.5, 17));
        blob(ctx, PINK, () => oval(ctx, 0, -17, 3.2, 12), 0);
        ctx.restore();
      }
    }
  }

  function earsFront(ctx, spKey, c, droop, flap) {
    if (spKey !== 'puppy') return;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(15 * side, -12);
      ctx.rotate(-side * (0.45 - droop * 0.35 + flap * side));
      blob(ctx, c.d, () => oval(ctx, -2 * side, 11, 7.5, 13));
      ctx.restore();
    }
  }

  function eye(ctx, x, style, ink) {
    ctx.lineCap = 'round';
    if (style === 'shut' || style === 'happy') {
      ctx.beginPath();
      if (style === 'shut') ctx.arc(x, -1.5, 3.6, 0.15 * Math.PI, 0.85 * Math.PI);
      else ctx.arc(x, 2.5, 3.6, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.9;
      ctx.stroke();
      return;
    }
    if (style === 'sick') {
      ctx.beginPath();
      ctx.ellipse(x, 0, 3.3, 2.8, 0, 0, Math.PI);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 3.8, 0);
      ctx.lineTo(x + 3.8, 0);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      return;
    }
    const wide = style === 'wide';
    const rx = wide ? 3.8 : style === 'sad' ? 3.1 : 3.4;
    const ry = wide ? 5 : style === 'sad' ? 3.8 : 4.3;
    ctx.beginPath();
    oval(ctx, x, 0, rx, ry);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    oval(ctx, x - 1, -1.7, wide ? 1.7 : 1.4, wide ? 1.7 : 1.4);
    ctx.fill();
    ctx.beginPath();
    oval(ctx, x + 1.2, 1.5, 0.7, 0.7);
    ctx.fill();
  }

  function drawFace(ctx, spKey, c, o) {
    const ink = c.eye || '#2b1d16';
    const L = -7;
    const Rr = 8;
    eye(ctx, L, o.eyes, ink);
    eye(ctx, Rr, o.eyes, ink);
    if (o.eyes === 'sad') {
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(L - 3.5, -6.2);
      ctx.lineTo(L + 3, -8.6);
      ctx.moveTo(Rr - 3, -8.6);
      ctx.lineTo(Rr + 3.5, -6.2);
      ctx.stroke();
    }
    // Blush, or a sweat drop and a greenish tinge when poorly.
    if (o.mood === 'sick') {
      blob(ctx, '#bfe3f5', () => {
        ctx.moveTo(17, -13);
        ctx.quadraticCurveTo(21, -6, 17, -4.5);
        ctx.quadraticCurveTo(13, -6, 17, -13);
      }, 1.2);
    } else {
      ctx.fillStyle = 'rgba(247,140,160,0.55)';
      ctx.beginPath();
      oval(ctx, -13, 5.5, 3.6, 2.2);
      oval(ctx, 14, 5.5, 3.6, 2.2);
      ctx.fill();
    }
    // Nose and mouth.
    const nx = 1;
    const ny = 5;
    ctx.fillStyle = spKey === 'bunny' ? '#e98ca0' : OUT;
    ctx.beginPath();
    const big = spKey === 'puppy' ? 1.35 : 1;
    ctx.moveTo(nx - 2 * big, ny - 1);
    ctx.quadraticCurveTo(nx, ny - 2 * big, nx + 2 * big, ny - 1);
    ctx.quadraticCurveTo(nx + 0.5, ny + 1.6 * big, nx, ny + 1.6 * big);
    ctx.quadraticCurveTo(nx - 0.5, ny + 1.6 * big, nx - 2 * big, ny - 1);
    ctx.fill();
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    if (o.mouth === 'open') {
      blob(ctx, '#9b4148', () => oval(ctx, nx, ny + 4.6, 2.4, 2.8), 1.2);
    } else if (o.mood === 'sad' || o.mood === 'sick') {
      ctx.beginPath();
      ctx.arc(nx, ny + 6.5, 2.6, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(nx - 1.8, ny + 2, 1.8, 0.05 * Math.PI, 0.95 * Math.PI);
      ctx.moveTo(nx + 3.6, ny + 2);
      ctx.arc(nx + 1.8, ny + 2, 1.8, 0.05 * Math.PI, 0.95 * Math.PI);
      ctx.stroke();
      if (o.tongue) blob(ctx, '#f48a9b', () => oval(ctx, nx + 0.5, ny + 6, 2.3, 3), 1.1);
    }
  }

  function accessory(ctx, kind, accent) {
    if (kind === 'bow') {
      ctx.save();
      ctx.translate(11, -15);
      ctx.rotate(0.3);
      blob(ctx, accent, () => oval(ctx, -5.2, 0, 5.4, 3.9, 0.35));
      blob(ctx, accent, () => oval(ctx, 5.2, 0, 5.4, 3.9, -0.35));
      blob(ctx, accent, () => oval(ctx, 0, 0, 2.6, 2.6));
      ctx.restore();
    }
    if (kind === 'flower') {
      ctx.save();
      ctx.translate(-11, -14);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        blob(ctx, accent, () => oval(ctx, Math.cos(a) * 3.8, Math.sin(a) * 3.8, 3.2, 3.2), 1.4);
      }
      blob(ctx, GOLD, () => oval(ctx, 0, 0, 2.5, 2.5), 1.2);
      ctx.restore();
    }
    if (kind === 'collar') {
      limb(ctx, accent, 3.6, () => ctx.ellipse(1, 14, 13, 4.5, 0, 0.12 * Math.PI, 0.88 * Math.PI));
      blob(ctx, GOLD, () => oval(ctx, 1, 19.5, 3.2, 3.2), 1.5);
    }
  }

  function drawHead(ctx, o, c, accent) {
    const spKey = o.species;
    const droop = o.mood === 'sick' ? 1 : o.mood === 'sad' ? 0.55 : 0;
    earsBehind(ctx, spKey, c, droop, o.twitch);
    const shape = () => oval(ctx, 0, 0, 20, 18);
    // Fill with a soft top-left highlight, add markings inside, then outline.
    const g = ctx.createRadialGradient(-6, -8, 2, 0, 0, 24);
    g.addColorStop(0, lighten(c.b, 0.35));
    g.addColorStop(1, c.b);
    ctx.beginPath();
    shape();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    shape();
    ctx.clip();
    ctx.fillStyle = c.l;
    if (spKey === 'puppy') { ctx.beginPath(); oval(ctx, 2, 7.5, 9.5, 7); ctx.fill(); }
    if (spKey === 'bunny') { ctx.beginPath(); oval(ctx, 1, 7.5, 6.5, 5); ctx.fill(); }
    if (spKey === 'fox') { ctx.beginPath(); oval(ctx, 1, 11, 18, 9.5); ctx.fill(); }
    if (spKey === 'cat') {
      // Three little forehead stripes.
      ctx.strokeStyle = c.s;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const dx of [-4, 1, 6]) { ctx.moveTo(dx, -17); ctx.lineTo(dx * 0.8, -12); }
      ctx.stroke();
    }
    if (o.mood === 'sick') { ctx.fillStyle = 'rgba(140,190,120,0.2)'; ctx.fillRect(-22, -20, 44, 40); }
    ctx.restore();
    ctx.beginPath();
    shape();
    ctx.lineWidth = LW;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    drawFace(ctx, spKey, c, o);
    earsFront(ctx, spKey, c, droop, o.flap || 0);
    accessory(ctx, o.accessory, accent);
  }

  // ---------- whole pet ----------
  function defaults(o) {
    const sp = SPECIES[o.species] ? o.species : 'puppy';
    const mood = o.mood || 'happy';
    const pose = o.pose || 'stand';
    let eyes = o.eyes;
    if (!eyes) {
      if (pose === 'sleep') eyes = 'shut';
      else if (pose === 'stretch') eyes = 'happy';
      else if (mood === 'sick') eyes = 'sick';
      else if (mood === 'sad') eyes = 'sad';
      else eyes = 'open';
    }
    const moving = pose === 'walk' || pose === 'run';
    return {
      ...o,
      species: sp,
      mood,
      pose,
      eyes,
      t: o.t || 0,
      tongue: o.tongue ?? (sp === 'puppy' && mood === 'happy' && moving),
      flap: o.flap ?? (pose === 'run' ? Math.sin((o.t || 0) * 0.55) * 0.25 : 0),
    };
  }

  // Draws the pet standing at (x, y) on the canvas. Returns where its head is,
  // so speech bubbles can sit above it.
  function draw(ctx, opts) {
    const o = defaults(opts);
    const sp = SPECIES[o.species];
    const c = COATS[o.coat] || COATS[sp.coat];
    const accent = ACCENTS[o.accent] || ACCENTS.red;
    const s = o.s || 1;
    const dir = o.dir || 1;
    const R = rig(o.pose, o.t, o.mood);

    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.scale(s * dir, s);

    if (R.shadow && !o.noShadow) {
      ctx.fillStyle = 'rgba(60,40,30,0.13)';
      ctx.beginPath();
      oval(ctx, -2, 0, R.shadow, 3.5);
      ctx.fill();
    }
    const legColor = (far) => (far ? c.s : c.b);
    const drawLeg = (l) => limb(ctx, legColor(l.far), 8.5, () => { ctx.moveTo(l.hx, l.hy); ctx.lineTo(l.fx, l.fy); });
    R.legs.filter((l) => l.far).forEach(drawLeg);
    drawTail(ctx, sp, c, R.tail, o.t, o.mood);

    const b = R.body;
    const g = ctx.createLinearGradient(0, b.y - b.ry, 0, b.y + b.ry);
    g.addColorStop(0, lighten(c.b, 0.25));
    g.addColorStop(1, c.s);
    blob(ctx, g, () => oval(ctx, b.x, b.y, b.rx, b.ry, b.rot));
    if (o.species === 'puppy' || o.species === 'fox') {
      ctx.save();
      ctx.beginPath();
      oval(ctx, b.x, b.y, b.rx - 1, b.ry - 1, b.rot);
      ctx.clip();
      ctx.fillStyle = c.l;
      ctx.beginPath();
      oval(ctx, b.x + 6, b.y + b.ry * 0.75, b.rx * 0.6, b.ry * 0.45, b.rot);
      ctx.fill();
      ctx.restore();
    }
    if (R.haunch) {
      const h = R.haunch;
      blob(ctx, c.b, () => oval(ctx, h.x, h.y, h.rx, h.ry));
    }
    R.legs.filter((l) => !l.far).forEach(drawLeg);
    for (const p of R.paws) blob(ctx, p.far ? c.s : c.b, () => oval(ctx, p.x, p.y, 6.5, 3.6));

    ctx.save();
    ctx.translate(R.head.x, R.head.y);
    ctx.rotate(R.head.rot);
    drawHead(ctx, o, c, accent);
    ctx.restore();
    ctx.restore();

    return {
      headX: o.x + R.head.x * s * dir,
      headY: o.y + R.head.y * s,
      top: o.y + (R.head.y + Math.min(-18, sp.earTop)) * s,
    };
  }

  // Just the head, centred at (x, y). For the menu bar and app icons.
  function face(ctx, opts) {
    const o = defaults({ ...opts, pose: 'stand' });
    const sp = SPECIES[o.species];
    const c = COATS[o.coat] || COATS[sp.coat];
    ctx.save();
    ctx.translate(opts.x, opts.y);
    ctx.scale(opts.s || 1, opts.s || 1);
    drawHead(ctx, o, c, ACCENTS[o.accent] || ACCENTS.red);
    ctx.restore();
  }

  const api = { SPECIES, COATS, ACCENTS, ACCESSORIES, draw, face };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Art = api;
})(this);
