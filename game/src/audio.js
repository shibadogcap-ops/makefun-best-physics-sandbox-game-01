// TOPPLEWORKS — WebAudio synth sound bank. No audio files, no network:
// every sound is oscillators + generated noise buffers. The AudioContext is
// created lazily on the first user gesture via resume(); every method is a
// safe no-op before that (and in environments without WebAudio, e.g. node).

const MASTER_GAIN = 0.35;

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this._whiteNoise = null;
    this._brownNoise = null;
  }

  // Create/resume the context. Call from a click or key handler.
  resume() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC =
      (typeof window !== 'undefined' && window.AudioContext) ||
      (typeof AudioContext !== 'undefined' ? AudioContext : null);
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER_GAIN;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_GAIN, this.ctx.currentTime, 0.01);
    }
  }

  // True only when a running context exists; every sound method guards on it.
  _ready() {
    return !!(this.ctx && this.master && this.ctx.state === 'running');
  }

  _noiseBuffer(kind) {
    const cacheKey = kind === 'brown' ? '_brownNoise' : '_whiteNoise';
    if (this[cacheKey]) return this[cacheKey];
    const seconds = kind === 'brown' ? 4 : 1;
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    if (kind === 'brown') {
      // Brown noise: integrated white noise, soft and rumbly.
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
    } else {
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    this[cacheKey] = buf;
    return buf;
  }

  _noiseSource(kind = 'white') {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(kind);
    src.loop = true;
    return src;
  }

  _env(gainNode, peak, attack, decay, when = 0) {
    const t = this.ctx.currentTime + when;
    gainNode.gain.setValueAtTime(0.0001, t);
    gainNode.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0001), t + attack);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  // Low sine thump + filtered noise burst. strength 0..1.
  thud(strength = 1) {
    if (!this._ready()) return;
    const s = Math.max(0, Math.min(1, strength));
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120 + 60 * s, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    const og = this.ctx.createGain();
    this._env(og, 0.55 * s, 0.005, 0.22);
    osc.connect(og).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.3);

    const noise = this._noiseSource('white');
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    const ng = this.ctx.createGain();
    this._env(ng, 0.3 * s, 0.003, 0.09);
    noise.connect(lp).connect(ng).connect(this.master);
    noise.start(t);
    noise.stop(t + 0.12);
  }

  // Short filtered sawtooth sweep — wood/metal strain.
  creak() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.26);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, t);
    bp.frequency.exponentialRampToValueAtTime(240, t + 0.26);
    bp.Q.value = 6;
    const g = this.ctx.createGain();
    this._env(g, 0.12, 0.02, 0.26);
    osc.connect(bp).connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  // Sharp crack: bright noise burst + high click transient.
  snap() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    const noise = this._noiseSource('white');
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;
    const ng = this.ctx.createGain();
    this._env(ng, 0.4, 0.001, 0.05);
    noise.connect(hp).connect(ng).connect(this.master);
    noise.start(t);
    noise.stop(t + 0.07);

    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(950, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.05);
    const og = this.ctx.createGain();
    this._env(og, 0.16, 0.001, 0.05);
    osc.connect(og).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  // Soft blip for placing parts.
  pop() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.07);
    const g = this.ctx.createGain();
    this._env(g, 0.22, 0.004, 0.09);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  // Little major arpeggio; more notes for more stars.
  chime(stars = 1) {
    if (!this._ready()) return;
    const scale = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568.0]; // C5 E5 G5 C6 E6 G6
    const count = Math.max(3, Math.min(scale.length, 2 + Math.floor(stars)));
    for (let i = 0; i < count; i++) {
      const t = this.ctx.currentTime + i * 0.085;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = scale[i % scale.length];
      const g = this.ctx.createGain();
      this._env(g, 0.2, 0.005, 0.5, i * 0.085);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.6);
    }
  }

  // Low brown-noise loop for the quake; gain ramps in and out over `duration`.
  rumble(duration = 2.0) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const src = this._noiseSource('brown');
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 130;
    const g = this.ctx.createGain();
    const fadeIn = 0.15;
    const fadeOut = Math.min(0.5, duration * 0.25);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + fadeIn);
    g.gain.setValueAtTime(0.5, t + Math.max(fadeIn, duration - fadeOut));
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.05);
  }

  // Quiet UI tick.
  click() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 1250;
    const g = this.ctx.createGain();
    this._env(g, 0.07, 0.001, 0.03);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.045);
  }
}
