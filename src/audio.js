// Cat noises made with Web Audio (no sound files), and a mic level meter.
(function (root) {
  let ctx;
  function ac() {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  let muted = false;
  let busyUntil = 0; // the mic ignores sound while the cat itself is making noise

  function out(volume) {
    const a = ac();
    const g = a.createGain();
    g.gain.value = volume;
    g.connect(a.destination);
    return g;
  }

  function markBusy(seconds) {
    busyUntil = Math.max(busyUntil, performance.now() + seconds * 1000 + 300);
  }

  // A soft key tap: a very short filtered click, quiet enough to sit under real typing.
  let noise = null;
  function tap(space) {
    if (muted) return;
    const a = ac();
    if (!noise) {
      noise = a.createBuffer(1, Math.round(a.sampleRate * 0.03), a.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
    }
    const src = a.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = (space ? 0.7 : 1) * (0.9 + Math.random() * 0.2);
    const f = a.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = space ? 1400 : 2600;
    f.Q.value = 1.2;
    src.connect(f).connect(out(0.09));
    src.start();
  }

  // Two soft notes: focus over, or break over.
  function chime(up = true) {
    if (muted) return;
    const a = ac();
    const notes = up ? [660, 880] : [880, 660];
    notes.forEach((hz, i) => {
      const t = a.currentTime + i * 0.18;
      const o = a.createOscillator();
      o.type = 'sine';
      o.frequency.value = hz;
      const g = a.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
    markBusy(1);
  }

  // A sad little whine: a soft tone that slides down, with a wobble.
  function whimper() {
    if (muted) return;
    const a = ac();
    const t = a.currentTime;
    const len = 0.7;
    const osc = a.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(900, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + len);
    const vib = a.createOscillator();
    const vibAmt = a.createGain();
    vib.frequency.value = 7;
    vibAmt.gain.value = 18;
    vib.connect(vibAmt).connect(osc.frequency);
    const env = a.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.08);
    env.gain.linearRampToValueAtTime(0.6, t + len * 0.6);
    env.gain.linearRampToValueAtTime(0, t + len);
    osc.connect(env).connect(out(0.12));
    osc.start(t);
    vib.start(t);
    osc.stop(t + len);
    vib.stop(t + len);
    markBusy(len);
  }

  // A meow is a buzzy tone that rises then falls, pushed through two
  // band-pass filters that sweep like a mouth opening ("mee-ow").
  function meow() {
    if (muted) return;
    const a = ac();
    const t = a.currentTime;
    const len = 0.45 + Math.random() * 0.25;
    const base = 480 + Math.random() * 160;

    const osc = a.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.linearRampToValueAtTime(base * 1.5, t + len * 0.3);
    osc.frequency.linearRampToValueAtTime(base * 0.85, t + len);

    const vib = a.createOscillator();
    const vibAmt = a.createGain();
    vib.frequency.value = 6;
    vibAmt.gain.value = 12;
    vib.connect(vibAmt).connect(osc.frequency);

    const f1 = a.createBiquadFilter();
    f1.type = 'bandpass';
    f1.Q.value = 6;
    f1.frequency.setValueAtTime(700, t);
    f1.frequency.linearRampToValueAtTime(1400, t + len * 0.35);
    f1.frequency.linearRampToValueAtTime(900, t + len);

    const f2 = a.createBiquadFilter();
    f2.type = 'bandpass';
    f2.Q.value = 8;
    f2.frequency.setValueAtTime(2200, t);
    f2.frequency.linearRampToValueAtTime(3000, t + len * 0.4);

    const env = a.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.06);
    env.gain.setValueAtTime(1, t + len * 0.6);
    env.gain.linearRampToValueAtTime(0, t + len);

    const dest = out(0.35);
    osc.connect(f1).connect(env);
    osc.connect(f2).connect(env);
    env.connect(dest);
    osc.start(t);
    vib.start(t);
    osc.stop(t + len + 0.05);
    vib.stop(t + len + 0.05);
    markBusy(len);
  }

  // A bark: a low buzzy tone that drops fast, with a puff of noise at the start. Twice.
  function woof() {
    if (muted) return;
    const a = ac();
    [0, 0.22].forEach((offset) => {
      const t = a.currentTime + offset;
      const len = 0.16;
      const osc = a.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, t);
      osc.frequency.exponentialRampToValueAtTime(150, t + len);
      const lp = a.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(500, t + len);
      const env = a.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(1, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.01, t + len);
      osc.connect(lp).connect(env).connect(out(0.45));
      osc.start(t);
      osc.stop(t + len + 0.02);
    });
    markBusy(0.45);
  }

  // Bunnies are mostly quiet, so a soft little "boop".
  function boop() {
    if (muted) return;
    const a = ac();
    const t = a.currentTime;
    const osc = a.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(900, t);
    osc.frequency.exponentialRampToValueAtTime(1500, t + 0.09);
    const env = a.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.01, t + 0.14);
    osc.connect(env).connect(out(0.3));
    osc.start(t);
    osc.stop(t + 0.15);
    markBusy(0.15);
  }

  // A fox yip: a high, sharp rising cry.
  function yip() {
    if (muted) return;
    const a = ac();
    const t = a.currentTime;
    const len = 0.2;
    const osc = a.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(650, t);
    osc.frequency.linearRampToValueAtTime(1150, t + len * 0.5);
    osc.frequency.linearRampToValueAtTime(900, t + len);
    const bp = a.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 4;
    bp.frequency.value = 1800;
    const env = a.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.02);
    env.gain.linearRampToValueAtTime(0, t + len);
    osc.connect(bp).connect(env).connect(out(0.5));
    osc.start(t);
    osc.stop(t + len);
    markBusy(len);
  }

  const VOICES = { cat: meow, puppy: woof, bunny: boop, fox: yip };
  const speak = (species) => (VOICES[species] || meow)();

  // Short rolled "mrrp", for waking up or being startled.
  function mrrp(pitch = 1) {
    if (muted) return;
    const a = ac();
    const t = a.currentTime;
    const len = 0.22;
    const osc = a.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(380 * pitch, t);
    osc.frequency.linearRampToValueAtTime(620 * pitch, t + len);

    const trill = a.createOscillator();
    const trillAmt = a.createGain();
    trill.type = 'square';
    trill.frequency.value = 32;
    trillAmt.gain.value = 0.5;
    const env = a.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.5, t + 0.03);
    env.gain.linearRampToValueAtTime(0, t + len);
    trill.connect(trillAmt).connect(env.gain);

    osc.connect(env).connect(out(0.5));
    osc.start(t);
    trill.start(t);
    osc.stop(t + len);
    trill.stop(t + len);
    markBusy(len);
  }

  // A purr is low noise pulsed about 25 times a second.
  function purr(seconds = 1.6) {
    if (muted) return;
    const a = ac();
    const t = a.currentTime;
    const buf = a.createBuffer(1, Math.ceil(a.sampleRate * seconds), a.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = a.createBufferSource();
    noise.buffer = buf;

    const lp = a.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 280;

    const pulse = a.createGain();
    pulse.gain.value = 0.5;
    const lfo = a.createOscillator();
    const lfoAmt = a.createGain();
    lfo.frequency.value = 25;
    lfoAmt.gain.value = 0.5;
    lfo.connect(lfoAmt).connect(pulse.gain);

    const env = a.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.2);
    env.gain.setValueAtTime(1, t + seconds - 0.3);
    env.gain.linearRampToValueAtTime(0, t + seconds);

    noise.connect(lp).connect(pulse).connect(env).connect(out(0.9));
    noise.start(t);
    lfo.start(t);
    lfo.stop(t + seconds);
    markBusy(seconds);
  }

  // ---------- mic ----------
  // Tracks the room's background level and reports how far above it you are,
  // so a noisy fan doesn't count as talking.
  const mic = {
    on: false,
    stream: null,
    analyser: null,
    buf: null,
    ambient: null,
    db: -100,

    async start() {
      if (this.on) return true;
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
        });
      } catch (err) {
        console.warn('Mic unavailable:', err.message);
        return false;
      }
      const a = ac();
      this.analyser = a.createAnalyser();
      this.analyser.fftSize = 1024;
      this.buf = new Float32Array(this.analyser.fftSize);
      a.createMediaStreamSource(this.stream).connect(this.analyser);
      this.on = true;
      return true;
    },

    stop() {
      if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      this.analyser = null;
      this.on = false;
      this.ambient = null;
      this.reads = 0;
    },

    // Returns decibels above the room's background, or 0 while the cat is talking.
    read() {
      if (!this.on) return 0;
      this.analyser.getFloatTimeDomainData(this.buf);
      let sum = 0;
      for (const v of this.buf) sum += v * v;
      const db = 20 * Math.log10(Math.sqrt(sum / this.buf.length) + 1e-9);
      this.db = db;
      // The first buffers after the mic opens are digital silence (around -180 dB).
      // Seeding the room level from those made everything look like shouting.
      if (db < -120) return 0;
      if (this.ambient === null) this.ambient = db;
      this.reads = (this.reads || 0) + 1;
      // Background drops fast and rises slowly, so speech doesn't become "background".
      if (db < this.ambient) this.ambient += (db - this.ambient) * 0.1;
      // Settle fast for the first ~2 seconds, then slowly.
      else this.ambient += (db - this.ambient) * (this.reads < 60 ? 0.05 : 0.002);
      if (performance.now() < busyUntil) return 0;
      return Math.max(0, db - this.ambient);
    },
  };

  root.CatAudio = {
    speak,
    meow,
    mrrp,
    purr,
    whimper,
    tap,
    chime,
    mic,
    setMuted: (m) => { muted = m; },
  };
})(this);
