// Tiny Web Audio synth: bell chimes, gift arpeggio and sleigh-bell jingle.
// Muted by default; the AudioContext is only created after the user opts in.

const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

export class Sfx {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }

  setEnabled(on) {
    this.enabled = on;
    if (on && !this.ctx) this.#init();
    if (on && this.ctx?.state === 'suspended') this.ctx.resume();
  }

  #init() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    this.master.gain.value = 0.45;
    // simple generated-impulse reverb for a little sparkle
    const len = ctx.sampleRate * 2.2;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    const verb = ctx.createConvolver();
    verb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    this.bus = ctx.createGain();
    this.bus.connect(this.master);
    this.bus.connect(verb);
    verb.connect(wet);
    wet.connect(this.master);
    this.master.connect(ctx.destination);
  }

  #bell(freq, when = 0, gain = 0.22, decay = 1.8) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const partials = [
      [1, 1, 1],
      [2.0, 0.5, 0.7],
      [2.76, 0.35, 0.5],
      [5.4, 0.18, 0.3],
      [8.93, 0.08, 0.2],
    ];
    for (const [ratio, amp, dec] of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * ratio;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(gain * amp, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay * dec);
      osc.connect(g).connect(this.bus);
      osc.start(t0);
      osc.stop(t0 + decay * dec + 0.05);
    }
  }

  chime(seed = Math.random()) {
    if (!this.enabled || !this.ctx) return;
    const note = PENTATONIC[Math.floor(seed * PENTATONIC.length) % PENTATONIC.length];
    this.#bell(659.25 * Math.pow(2, note / 12), 0, 0.2, 2.0);
  }

  giftOpen() {
    if (!this.enabled || !this.ctx) return;
    [0, 4, 7, 12, 16].forEach((n, i) => this.#bell(523.25 * Math.pow(2, n / 12), i * 0.08, 0.14, 1.6));
  }

  jingle() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    for (let i = 0; i < 18; i++) {
      const when = Math.random() * 0.9;
      const t0 = ctx.currentTime + when;
      // metallic ping
      this.#bell(2200 + Math.random() * 1800, when, 0.05, 0.35);
      // shimmering noise burst
      const buf = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let j = 0; j < d.length; j++) d[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / d.length, 4);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 5000 + Math.random() * 3000;
      bp.Q.value = 6;
      const g = ctx.createGain();
      g.gain.value = 0.12;
      src.connect(bp).connect(g).connect(this.bus);
      src.start(t0);
    }
  }
}
