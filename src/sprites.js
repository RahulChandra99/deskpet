// Pixel art for the cat. Every frame is a grid of characters, one per pixel.
// Loaded by the main process (tray icon) and the renderer (the cat itself).
(function (root) {
  const COLORS = {
    o: '#3a2a22', // outline
    b: '#f6dcae', // body
    s: '#e2b878', // shade
    p: '#f2a0a8', // pink (ears, nose)
    e: '#241a14', // eyes
  };

  const WIDTH = 24;
  const HEIGHT = 14;

  // Head occupies the right 10 columns of rows 0-6.
  const EARS = {
    up: ['..o....o..', '.obo..obo.'],
    twitch: ['..o.......', '.obo..ooo.'], // right ear flicks flat
  };
  const HEAD_TOP = ['obpbbbbpbo', 'obbbbbbbbo'];
  const EYES = {
    open: ['obbebbbebo', 'obbebpbebo'],
    shut: ['obbbbbbbbo', 'obbobpbobo'],
    wide: ['obeebbeebo', 'obeebpeebo'], // listening
  };
  const HEAD_BOTTOM = ['obbbbbbbbo'];

  // Tail occupies the left 4 columns of rows 0-6.
  const TAILS = {
    up: ['....', '....', '.oo.', 'obbo', 'obo.', 'obo.', '.obo'],
    swish: ['....', 'oo..', 'obo.', '.obo', '.obo', '.obo', '..ob'],
  };

  const BODY = [
    '..ooooooooooooobbbbbbbo.',
    '..obbbbbbbbbbbbbbbbbbo..',
    '..obbbbbbbbbbbbbbbbbbo..',
    '..obssbbbbbbbbbbbbssbbo.',
    '..oooooooooooooooooooo..',
  ];

  const LEGS = {
    stepA: ['...obo..obo....obo..obo.', '...oo...oo.....oo...oo..'],
    stepB: ['....obo..obo..obo..obo..', '....oo....oo...oo....oo.'],
    loaf: ['..oooo..........oooo....', '........................'],
  };

  function build({ eyes = 'open', tail = 'up', legs = 'stepA', ears = 'up' } = {}) {
    const head = [...EARS[ears], ...HEAD_TOP, ...EYES[eyes], ...HEAD_BOTTOM];
    const rows = [];
    for (let r = 0; r < 7; r++) rows.push(TAILS[tail][r] + '.'.repeat(10) + head[r]);
    rows.push(...BODY, ...LEGS[legs]);
    // Loafing cats sit a row lower, so shift everything down.
    if (legs === 'loaf') {
      rows.unshift('.'.repeat(WIDTH));
      rows.pop();
    }
    return rows.map((row) => row.padEnd(WIDTH, '.').slice(0, WIDTH));
  }

  const HEART = ['.oo.oo.', 'oppoppo', 'opppppo', '.opppo.', '..opo..', '...o...'];

  const api = { COLORS, WIDTH, HEIGHT, build, HEART };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sprites = api;
})(this);
