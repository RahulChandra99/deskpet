// Pixel art for every animal. Each frame is a grid of characters, one per pixel.
// Loaded by the main process (tray icon, setting checks), the pet window and
// the Customise window.
//
// A frame is put together from parts, painted in this order:
//   tail (left), body, legs, then the head (right) on top, then eyes, cheeks
//   and the accessory. The head faces you, so flipping the whole frame
//   left-right is enough to turn around.
//
// Colour keys:
//   o outline   b coat      s coat shade   d coat dark (ear tips, floppy ears)
//   w white     p pink      e eyes         h eye shine   c blush
//   a accessory y bell gold
(function (root) {
  const WIDTH = 25;
  const HEAD_X = 11; // head columns 11-24
  const HEAD_W = 14;

  // ---------- heads: ear rows, then 9 face rows ----------
  // Eyes and cheeks are painted on afterwards at eyeCols / cheekCols, on face rows 3-5.
  const SPECIES = {
    cat: {
      label: 'Cat',
      word: 'meow',
      coat: 'cream',
      eyeCols: [3, 9],
      cheekCols: [3, 10],
      head: [
        '.o..........o.',
        '.oo........oo.',
        '.opo......opo.',
        '.obboooooobbo.',
        '.obbbbbbbbbbo.',
        'obbbbbbbbbbbbo',
        'obbbbbbbbbbbbo',
        'obbbbbbbbbbbbo',
        'obbbbbppbbbbbo',
        'obbbbobbobbbbo',
        '.obbbbbbbbbbo.',
        '..oooooooooo..',
      ],
      tails: {
        up: ['..oo..', '.obbo.', '.obo..', 'obo...', 'obo...', '.obo..', '..obo.'],
        swish: ['oo....', 'obo...', '.obo..', '..obo.', '..obo.', '..obo.', '..obo.'],
      },
    },
    puppy: {
      label: 'Puppy',
      word: 'woof',
      coat: 'cream',
      eyeCols: [4, 8],
      cheekCols: [4, 9],
      head: [
        '.ooo......ooo.',
        'oddooooooooddo',
        'oddobbbbbboddo',
        'oddobbbbbboddo',
        'oddobbbbbboddo',
        'oddobbbbbboddo',
        '.oddbbbbbbddo.',
        '..oowwoowwoo..',
        '...owwppwwo...',
        '....oooooo....',
      ],
      tails: {
        up: ['.o....', 'obo...', '.obo..', '..obo.'],
        swish: ['...o..', '..obo.', '..obo.', '..obo.'],
      },
    },
    bunny: {
      label: 'Bunny',
      word: 'boop',
      coat: 'white',
      eyeCols: [3, 9],
      cheekCols: [3, 10],
      head: [
        '...oo....oo...',
        '..obbo..obbo..',
        '..obpo..opbo..',
        '..obpo..opbo..',
        '..obpo..opbo..',
        '..obbo..obbo..',
        '..oooooooooo..',
        '.obbbbbbbbbbo.',
        'obbbbbbbbbbbbo',
        'obbbbbbbbbbbbo',
        'obbbbbbbbbbbbo',
        'obbbbbppbbbbbo',
        'obbbbobbobbbbo',
        '.obbbbwwbbbbo.',
        '..oooooooooo..',
      ],
      tails: {
        up: ['..ooo.', '.owwwo', '.owwwo', '..ooo.'],
        swish: ['......', '..ooo.', '.owwwo', '.owwwo'],
      },
    },
    fox: {
      label: 'Fox',
      word: 'yip!',
      coat: 'ginger',
      eyeCols: [3, 9],
      cheekCols: [3, 10],
      head: [
        '.o..........o.',
        '.oo........oo.',
        '.odo......odo.',
        '.obboooooobbo.',
        '.obbbbbbbbbbo.',
        'obbbbbbbbbbbbo',
        'obbbbbbbbbbbbo',
        'obbbbbbbbbbbbo',
        'obbwwwoowwwbbo',
        'obwwwwwwwwwwbo',
        '.owwwwwwwwwwo.',
        '..oooooooooo..',
      ],
      tails: {
        up: ['.ww...', 'owwo..', 'obbbo.', 'obbbo.', '.obbbo', '..obbo', '...obo'],
        swish: ['ww....', 'owwo..', '.obbo.', '.obbbo', '..obbo', '..obbo', '...obo'],
      },
    },
  };
  for (const sp of Object.values(SPECIES)) sp.ears = sp.head.length - 9;

  // ---------- body and legs, shared ----------
  // The body's top row lines up with face row 5, so the head sits on the front of it.
  // Kept short on purpose: a long body reads as a dachshund, not a cute pet.
  const BODY = [
    '...ooooooooooooo.',
    '..obbbbbbbbbbbbbo',
    '..obbbbbbbbbbbbbo',
    '..obssssssssssbbo',
    '...ooooooooooooo.',
  ];
  const LEGS = {
    stepA: ['..obo.obo.obo.obo', '..oo..oo..oo..oo.'],
    stepB: ['.obo.obo.obo.obo.', '.oo..oo..oo..oo..'],
    loaf: ['..oooo.....oooo..', '.................'],
  };

  // ---------- colours ----------
  const COATS = {
    cream: { label: 'Cream', b: '#f8e2b8', s: '#e8c48c', d: '#c9955a' },
    ginger: { label: 'Ginger', b: '#f5a65b', s: '#df8840', d: '#7a3f1a' },
    brown: { label: 'Brown', b: '#b07a52', s: '#91603e', d: '#5c3a24' },
    grey: { label: 'Grey', b: '#c8ccd8', s: '#a6aab9', d: '#6b6f80' },
    white: { label: 'White', b: '#fdfcf8', s: '#e8e6de', d: '#cfcac0' },
    black: { label: 'Black', b: '#3d3b47', s: '#2e2c36', d: '#1e1d24', e: '#f2d16b' },
    pink: { label: 'Pink', b: '#f9cadc', s: '#eda8c4', d: '#c97a9c' },
  };
  const ACCENTS = {
    red: '#e2445c',
    blue: '#4a7bd9',
    green: '#3fae6a',
    purple: '#9b5de5',
    yellow: '#f2c230',
  };
  const BASE = { o: '#3a2a22', w: '#fffdf7', p: '#f49fb0', e: '#241a14', h: '#ffffff', c: '#f7a8b8', y: '#f4c542' };

  function palette(coat = 'cream', accent = 'red') {
    const c = COATS[coat] || COATS.cream;
    return { ...BASE, b: c.b, s: c.s, d: c.d, e: c.e || BASE.e, a: ACCENTS[accent] || ACCENTS.red };
  }

  // ---------- accessories ----------
  // Painted on in head coordinates (column 0 = left of the head, row 0 = first face row).
  const ACCESSORIES = {
    none: { label: 'None', paint() {} },
    bow: {
      label: 'Bow',
      paint(put) {
        const bow = ['aa.aa', 'aaaaa', 'aa.aa'];
        bow.forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && put(9 + x, -1 + y, ch)));
      },
    },
    collar: {
      label: 'Collar',
      paint(put, sp) {
        // A band along the chin line with a little bell in the middle.
        const row = 8;
        const line = sp.head[sp.ears + row];
        for (let x = 0; x < HEAD_W; x++) if (line[x] === 'o') put(x, row, 'a');
        put(6, row + 1, 'y');
        put(7, row + 1, 'y');
      },
    },
    flower: {
      label: 'Flower',
      paint(put) {
        const f = ['.a.', 'aya', '.a.'];
        f.forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && put(10 + x, -1 + y, ch)));
      },
    },
  };

  // ---------- frame builder ----------
  function build({ species = 'cat', eyes = 'open', tail = 'up', legs = 'stepA', ears = 'up', accessory = 'none' } = {}) {
    const sp = SPECIES[species] || SPECIES.cat;
    const E = sp.ears;
    const height = E + 12;
    const grid = Array.from({ length: height }, () => Array(WIDTH).fill('.'));
    const paint = (rows, x0, y0) =>
      rows.forEach((r, y) =>
        [...r].forEach((ch, x) => {
          const gy = y0 + y;
          const gx = x0 + x;
          if (ch !== '.' && gy >= 0 && gy < height && gx >= 0 && gx < WIDTH) grid[gy][gx] = ch;
        })
      );

    const tailRows = sp.tails[tail] || sp.tails.up;
    paint(tailRows, 0, E + 6 - tailRows.length + 1);
    paint(BODY, 0, E + 5);
    paint(LEGS[legs] || LEGS.stepA, 0, E + 10);

    let head = sp.head;
    if (ears === 'twitch') {
      // Flick the right ear flat: blank its ear rows on that side.
      head = head.map((r, y) => (y < E ? r.slice(0, 7) + '.'.repeat(7) : r));
    }
    paint(head, HEAD_X, 0);

    // Face: eyes on face rows 3-4, blush on row 5. Face row r is grid row E + r.
    const put = (x, y, ch) => {
      const gy = E + y;
      const gx = HEAD_X + x;
      if (gy >= 0 && gy < height && gx >= 0 && gx < WIDTH) grid[gy][gx] = ch;
    };
    for (const ex of sp.eyeCols) {
      if (eyes === 'shut') {
        put(ex, 4, 'o');
        put(ex + 1, 4, 'o');
      } else {
        const top = eyes === 'wide' ? 2 : 3;
        for (let y = top; y <= 4; y++) {
          put(ex, y, 'e');
          put(ex + 1, y, 'e');
        }
        put(ex, top, 'h'); // the shine that makes it look cute
      }
    }
    for (const cx of sp.cheekCols) put(cx, 5, 'c');
    (ACCESSORIES[accessory] || ACCESSORIES.none).paint(put, sp);

    let rows = grid.map((r) => r.join(''));
    // Loafing pets sit a row lower, so shift everything down.
    if (legs === 'loaf') rows = ['.'.repeat(WIDTH), ...rows.slice(0, -1)];
    return rows;
  }

  // Just the head (ears, face, accessory), cut out of a full frame. Used for
  // the menu bar and app icons, where body bits under the chin would leak in.
  function face({ species = 'cat', accessory = 'none' } = {}) {
    const sp = SPECIES[species] || SPECIES.cat;
    const rows = build({ species, accessory, legs: 'stepA' });
    return rows.slice(0, sp.ears + 9).map((r, y) =>
      [...r.slice(HEAD_X)].map((ch, x) => (sp.head[y][x] !== '.' || ch === 'a' || ch === 'y' ? ch : '.')).join('')
    );
  }

  const HEART = ['.oo.oo.', 'oppoppo', 'opppppo', '.opppo.', '..opo..', '...o...'];

  const api = { WIDTH, HEAD_X, HEAD_W, SPECIES, COATS, ACCENTS, ACCESSORIES, palette, build, face, HEART };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sprites = api;
})(this);
