// Cobalt synth voice (Cluster engine) in JavaScript.
// Port of src/cluster_engine.h and src/synth_voice.h, GPL-3.0.
// Every operation is rounded to float32 in the C++ evaluation order, so the
// output matches the C++ bit for bit. Keep the f() calls when editing.
import { waves, pitchHigh, pitchLow, sine } from './tables.js';

const f = Math.fround;
const OSCS = 4, WAVES = 16, STRIDE = 257, SUB = 24;
export const BLOCK = 32;

const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const lcg = x => (Math.imul(x, 1664525) + 1013904223) >>> 0;
const bounded = x => x >= -1 && x <= 1 ? x : x > 1 ? 1 : x < -1 ? -1 : 0;

function semitonesToRatio(semitones) {
  const pitch = f(semitones + 128), i = Math.trunc(pitch);
  return f(pitchHigh[i] * pitchLow[Math.trunc(f(f(pitch - i) * 256))]);
}
const A0_QUARTER = f(f(55 / 48000) * 0.25);
const noteToFrequency = note => f(A0_QUARTER * semitonesToRatio(clamp(f(note - 9), -128, 127)));

const C016 = f(0.16), COFF = f(2.5 / 16777216), C999 = f(9.99), C002 = f(0.02), C102 = f(1.02);
const C045 = f(0.45), DC = f(0.9987), TOP = f(15 - f(0.001));
const E1 = f(0.6951786), E2 = f(0.2261898), E3 = f(0.0782315);
const POW2 = Float32Array.from({ length: 33 }, (_, i) => 2 ** (i - 16));
const FREE = [0, 1, -1, 0.5];
const SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19, 20, 22, 24];

class ClusterEngine {
  constructor(seed) {
    this.phase = new Uint32Array(OSCS);
    this.sample = new Float32Array(OSCS);
    this.freq = new Float32Array(OSCS);
    this.detune = new Float32Array(OSCS);
    this.waveOffset = new Float32Array(OSCS);
    this.target = new Float32Array(OSCS);
    this.inc = new Float32Array(OSCS);
    this.blend = new Float32Array(OSCS);
    this.wa = new Int32Array(OSCS);
    this.wb = new Int32Array(OSCS);
    this.pm = this.xm = this.ring = this.morph = this.dcIn = this.dcOut = 0;
    this.seed = -1;
    this.setSeed(seed);
  }

  setSeed(seed) {
    if (seed === this.seed) return;
    this.seed = seed;
    let x = (Math.imul(seed, 2654435761) + 0x9e3779b9) >>> 0;
    for (let i = 0; i < OSCS; i++) {
      x = lcg(x);
      this.detune[i] = i ? f(f(f((x >>> 8) / 16777216) - 0.5) * C016) : 0;
      x = lcg(x);
      this.waveOffset[i] = i ? f((x >>> 8) * COFF) : 0;
      x = lcg(x);
      this.phase[i] = x;
    }
  }

  // harm = SPAN, timbre = WARP, all 0..1. size <= 24.
  render(note, harm, timbre, morphParam, out, at, size) {
    const { phase, sample: s, freq, target, inc, blend, wa, wb } = this;
    const spread = harm < 0.5 ? f(f(0.5 - harm) * 24) : 0;
    const degree = harm < 0.5 ? 0 : Math.trunc(f(f(harm - 0.5) * C999));
    for (let i = 0; i < OSCS; i++) {
      const offset = harm < 0.5 ? f(FREE[i] * spread) : SCALE[i * degree];
      const hz = noteToFrequency(f(f(note + offset) + this.detune[i]));
      target[i] = hz > C045 ? C045 : hz;
      inc[i] = f(f(target[i] - freq[i]) / size);
    }

    const warp = f(f(timbre - 0.5) * 2);
    let pmT = 0, xmT = 0, ringT = 0;
    if (warp < -C002) {
      pmT = f(f(-warp - C002) * C102);
      pmT = f(pmT * pmT);
    } else if (warp > C002) {
      const w = f(f(warp - C002) * C102);
      xmT = f(f(w * w) * 3);
      ringT = w > 0.75 ? f(f(w - 0.75) * 4) : 0;
    }
    const usePm = pmT > 0 || this.pm > 0, useXm = xmT > 0 || this.xm > 0;
    const pmInc = f(f(pmT - this.pm) / size), xmInc = f(f(xmT - this.xm) / size);
    const ringInc = f(f(ringT - this.ring) / size);
    let pmV = this.pm, xmV = this.xm, ringV = this.ring;

    // Wave pair and blend are chosen once per block.
    const morphInc = f(f(f(morphParam * (WAVES - 1)) - this.morph) / size);
    let m = f(this.morph + morphInc);
    const morph = m;
    for (let n = 1; n < size; n++) m = f(m + morphInc);
    this.morph = m;
    for (let i = 0; i < OSCS; i++) {
      let position = f(morph + this.waveOffset[i]);
      if (position > TOP) position = TOP;
      const w = Math.trunc(position);
      blend[i] = position - w;
      wa[i] = ((target[i] < 1 / 64 ? 0 : WAVES) + w) * STRIDE;
      wb[i] = w < WAVES - 1 ? wa[i] + STRIDE : wa[i];
    }

    let dcIn = this.dcIn, dcOut = this.dcOut;
    for (let n = 0; n < size; n++) {
      let pm = 0;
      if (usePm) { pmV = f(pmV + pmInc); pm = f(pmV * 4294967296); }
      if (useXm) { xmV = f(xmV + xmInc); ringV = f(ringV + ringInc); }
      let sum = 0;
      for (let i = 0; i < OSCS; i++) {
        const mod = s[(i + 3) & 3]; // ring of four: each is modulated by its neighbour
        let fi = freq[i] = f(freq[i] + inc[i]);
        if (useXm) {
          const x = f(xmV * mod), e = Math.floor(x), r = f(x - e);
          const p = f(1 + f(r * f(E1 + f(r * f(E2 + f(r * E3))))));
          fi = f(fi * f(p * POW2[e + 16]));
          if (fi > C045) fi = C045;
        }
        let ph = phase[i] = phase[i] + Math.trunc(f(fi * 4294967296));
        ph >>>= 0;
        if (usePm) {
          // Deep PM saturates like ARM's float-to-int conversion.
          const x = f(pm * mod);
          ph = (ph + (x >= 2147483648 ? 2147483647 : x < -2147483648 ? -2147483648 : Math.trunc(x))) >>> 0;
        }
        const index = ph >>> 24, t = f((ph & 0xffffff) / 16777216);
        const a = wa[i] + index, b = wb[i] + index;
        const sa = f(waves[a] + f(f(waves[a + 1] - waves[a]) * t));
        const sb = f(waves[b] + f(f(waves[b + 1] - waves[b]) * t));
        s[i] = f(f(sa + f(f(sb - sa) * blend[i])) / 32768);
        sum = f(sum + s[i]);
      }
      let mix = f(sum * 0.25);
      if (useXm) mix = f(mix + f(ringV * f(f(f(f(s[0] * s[1]) + f(s[2] * s[3])) * 0.5) - mix)));
      dcOut = f(f(mix - dcIn) + f(DC * dcOut)); // ~10 Hz DC blocker
      dcIn = mix;
      out[at + n] = dcOut;
    }
    this.pm = pmV; this.xm = xmV; this.ring = ringV;
    this.dcIn = dcIn; this.dcOut = dcOut;
  }
}

// Stored units, as in Cobalt: ms, Hz, mHz for LFO rates, 0..1000 for amounts.
// curve: offset of the device's logarithmic knob travel (undefined = linear).
// Destinations: 0 Off, 1 Timbre, 2 Harm, 3 Morph, 4 Cutoff.
// Shapes: 0 Triangle, 1 Sine, 2 Square, 3 Random. Sync: 0 Free, 1..12.
export const PARAMS = {
  timbre: { min: 0, max: 1000, def: 350 },
  harm: { min: 0, max: 1000, def: 500 },
  morph: { min: 0, max: 1000, def: 500 },
  attack: { min: 1, max: 2000, def: 5, curve: 50 },
  release: { min: 5, max: 5000, def: 150, curve: 0 },
  cutoff: { min: 20, max: 20000, def: 20000, curve: 0 },
  reso: { min: 0, max: 1000, def: 0 },
  drone: { min: 0, max: 1, def: 0 },
  seed: { min: 0, max: 31, def: 0 },
  lfoRate: { min: 10, max: 20000, def: 1000, curve: 500 },
  lfoAmount: { min: 0, max: 1000, def: 0 },
  lfoDest: { min: 0, max: 4, def: 0 },
  lfoShape: { min: 0, max: 3, def: 0 },
  lfoSync: { min: 0, max: 12, def: 0 },
  lfo2Rate: { min: 10, max: 20000, def: 1000, curve: 500 },
  lfo2Amount: { min: 0, max: 1000, def: 0 },
  lfo2Dest: { min: 0, max: 4, def: 0 },
  lfo2Shape: { min: 0, max: 3, def: 0 },
  lfo2Sync: { min: 0, max: 12, def: 0 },
  envAmount: { min: -100, max: 100, def: 0 },
  envAttack: { min: 0, max: 5000, def: 0, curve: 200 },
  envDecay: { min: 5, max: 5000, def: 500, curve: 0 },
  envDest: { min: 0, max: 4, def: 0 },
  gain: { min: -20000, max: 20000, def: 0 }, // track Gain, mdB
  bpm: { min: 1, max: 1000, def: 120 },
};

const MILLI = f(0.001), CENTI = f(0.01), INV127 = f(1 / 127), INV48K = f(1 / 48000), INV60 = f(1 / 60);
const DEPTH = f(119.5894114), GAIN_SEMI = f(12 / f(6020.6)), CLUSTER_GAIN = f(1.5848932);
const SQRT2 = f(1.41421356237), RESO = f(0.00101421356), PI_SR = f(f(Math.PI) / 48000);
const CYCLES = [16, 8, 4, 3, f(8 / 3), 2, 1.5, f(4 / 3), 1, 0.75, 0.5, 0.25];

function lfoValue(phase, shape, random) {
  if (shape === 1) {
    const x = f(phase * 512), i = Math.trunc(x), t = f(x - i);
    return f(sine[i] + f(f(sine[i + 1] - sine[i]) * t));
  }
  if (shape === 2) return phase < 0.5 ? 1 : -1;
  if (shape === 3) return f(f((random >>> 8) / 8388608) - 1);
  const p4 = f(phase * 4);
  return phase < 0.25 ? p4 : phase < 0.75 ? f(2 - p4) : f(p4 - 4);
}

// The device fades an interrupted note in 1 ms, and changes its loudness at once. Both click.
// A soft voice lets the old note fade completely before anything about the new one is heard,
// and rounds off every change in loudness.
const FADE = 5; // blocks, 3.3 ms
const ROUND = 1 - Math.exp(-1 / (0.4 * 48)); // two smoothing stages of 0.4 ms
const QUIET = 1e-5;

export class ClusterVoice {
  /** Without `soft` the output matches the device bit for bit. */
  constructor({ soft = false } = {}) {
    this.soft = soft;
    this.fade = 0; // blocks until a waiting note starts
    this.level = this.level1 = 0; // smoothed loudness
    this.heardNote = 60; this.heardVelocity = 0;
    this.p = Object.fromEntries(Object.entries(PARAMS).map(([k, d]) => [k, d.def]));
    this.engine = new ClusterEngine(1);
    this.out = new Float32Array(BLOCK);
    this.down = new Uint8Array(128); // velocity | 128 while the key is held
    this.order = [];                 // last-note priority
    this.note = 60; this.velocity = 100;
    this.sustain = this.trigger = this.panic = this.modAttacking = false;
    this.retrigger = 0;
    this.envelope = this.modEnvelope = this.bend = this.f1 = this.f2 = 0;
    this.lfoPhase = this.lfo2Phase = 0;
    this.lfoRandom = 0x6d2b79f5; this.lfo2Random = 0x2545f491;
    this.cutoff = 20000;
    this.outGain = this.outTarget = 1;
    this.mod = new Float32Array(4);
    this.g = new Float32Array(2); this.h = new Float32Array(2); this.k = new Float32Array(2);
  }

  set(id, value) {
    const d = PARAMS[id];
    if (!d || !Number.isFinite(value)) return;
    value = clamp(Math.round(value), d.min, d.max);
    const changed = this.p[id] !== value;
    this.p[id] = value;
    if (id === 'seed') this.engine.setSeed(value + 1);
    if (id === 'gain') this.outTarget = semitonesToRatio(f(value * GAIN_SEMI));
    if (id === 'drone' && changed) this.panic = false;
  }

  #clear(immediate) {
    this.down.fill(0); this.order.length = 0;
    this.sustain = this.trigger = this.panic = false;
    if (immediate && this.soft) { this.envelope = this.fade = 0; return; } // the smoothing ends the sound
    if (immediate) { this.envelope = this.modEnvelope = this.f1 = this.f2 = this.retrigger = 0; this.modAttacking = false; }
  }
  #remove(note) { const i = this.order.indexOf(note); if (i >= 0) this.order.splice(i, 1); }
  #select() {
    if (!this.order.length) return;
    this.note = this.order[this.order.length - 1];
    if (this.down[this.note] & 127) this.velocity = this.down[this.note] & 127;
  }
  #dropReleased() {
    this.order = this.order.filter(n => this.down[n] & 128);
    this.#select();
  }

  // Raw MIDI. The channel nibble is ignored; filter channels before this.
  midi(status, note, value) {
    status &= 0xf0;
    if (note > 127 || value > 127) return;
    if (status === 0x90 && value) {
      this.panic = false; this.#remove(note);
      this.down[note] = value | 128;
      this.order.push(note); this.#select();
      this.trigger = true;
      if (!this.soft) this.retrigger = this.envelope > 0 ? 48 : 0; // 1 ms fade before the new attack
      else if (!this.fade) {
        if (this.level > 1e-3) this.fade = FADE;
        else this.envelope = 0;
      }
    } else if (status === 0x80 || status === 0x90) {
      this.down[note] &= 127;
      if (!this.sustain) this.#remove(note);
      this.#select();
    } else if (status === 0xe0) {
      this.bend = f(((note | (value << 7)) - 8192) / 4096);
    } else if (status === 0xb0) {
      if (note === 64) { this.sustain = value >= 64; if (!this.sustain) this.#dropReleased(); }
      else if (note === 120 || note === 123) { this.#clear(note === 120); if (note === 120) this.panic = true; }
      else if (note === 121) { this.bend = 0; this.sustain = false; this.#dropReleased(); }
    }
  }

  #lfoStep(n, sync, rate) {
    const hz = sync ? f(f(this.p.bpm * INV60) * CYCLES[sync - 1]) : f(rate * MILLI);
    return f(f(n * hz) * INV48K);
  }

  #modulate(n, trigger) {
    const p = this.p, mod = this.mod;
    if (trigger) { this.modAttacking = p.envAttack > 0; this.modEnvelope = this.modAttacking ? 0 : 1; }
    const lfo = f(f(lfoValue(this.lfoPhase, p.lfoShape, this.lfoRandom) * p.lfoAmount) * MILLI);
    const env = f(f(this.modEnvelope * p.envAmount) * CENTI);
    const lfo2 = p.lfo2Dest ? f(f(lfoValue(this.lfo2Phase, p.lfo2Shape, this.lfo2Random) * p.lfo2Amount) * MILLI) : 0;
    for (let i = 0; i < 3; i++) {
      let t = f((i === 0 ? p.timbre : i === 1 ? p.harm : p.morph) * MILLI);
      if (p.lfoDest === i + 1) t = f(t + lfo);
      if (p.lfo2Dest === i + 1) t = f(t + lfo2);
      if (p.envDest === i + 1) t = f(t + env);
      mod[i] = clamp(t, 0, 1);
    }
    let depth = 0;
    if (p.lfoDest === 4) depth = f(depth + lfo);
    if (p.lfo2Dest === 4) depth = f(depth + lfo2);
    if (p.envDest === 4) depth = f(depth + env);
    depth = bounded(depth);
    let hz = p.cutoff;
    if (depth !== 0) hz = f(hz * semitonesToRatio(f(depth * DEPTH)));
    mod[3] = clamp(hz, 20, 20000);

    let remaining = n;
    if (this.modAttacking) {
      const duration = 48 * p.envAttack;
      const untilPeak = f(f(1 - this.modEnvelope) * duration);
      if (remaining < untilPeak) { this.modEnvelope = f(this.modEnvelope + f(remaining / duration)); remaining = 0; }
      else { this.modEnvelope = 1; this.modAttacking = false; remaining = f(remaining - untilPeak); }
    }
    this.modEnvelope = f(this.modEnvelope - f(remaining / (48 * p.envDecay)));
    if (this.modEnvelope < 0) this.modEnvelope = 0;

    let ph = f(this.lfoPhase + this.#lfoStep(n, p.lfoSync, p.lfoRate));
    if (ph >= 1) { ph = f(ph - 1); this.lfoRandom = lcg(this.lfoRandom); }
    this.lfoPhase = ph;
    ph = f(this.lfo2Phase + this.#lfoStep(n, p.lfo2Sync, p.lfo2Rate));
    if (ph >= 1) { ph = f(ph - 1); this.lfo2Random = lcg(this.lfo2Random); }
    this.lfo2Phase = ph;
  }

  /** Nothing is sounding or about to. */
  get silent() { return !this.order.length && !this.fade && this.envelope === 0 && this.level < QUIET; }

  // Renders one 32-frame block into this.out (mono).
  render() {
    const p = this.p, out = this.out, drone = p.drone !== 0 && !this.panic;
    const held = this.order.length > 0 || drone;
    if (!held && this.envelope === 0 && !(this.soft && (this.fade || this.level >= QUIET))) {
      this.level = this.level1 = 0;
      this.#modulate(BLOCK, false);
      this.f1 = this.f2 = 0; this.cutoff = p.cutoff;
      out.fill(0);
    } else {
      this.#renderActive(p, out, held, drone);
    }
    // Track gain plus the Cluster boost (+4 dB), ramped over the block.
    const target = f(this.outTarget * CLUSTER_GAIN);
    let g = this.outGain;
    const step = f(f(target - g) / BLOCK);
    for (let i = 0; i < BLOCK; i++) { g = f(g + step); out[i] *= g; }
    this.outGain = target;
    return out;
  }

  #renderActive(p, out, held, drone) {
    const release = f(1 / (48 * p.release)), attack = f(1 / (48 * p.attack));
    const { g: G, h: H, k: K, mod, soft } = this;
    const fading = soft && this.fade > 0;
    // A note starts at its own cutoff instead of sliding there from the last one.
    if (soft && !fading && held && this.envelope === 0) this.cutoff = p.cutoff;
    if (!fading) { this.heardNote = this.note; this.heardVelocity = this.velocity; }
    // The firmware renders each 32-frame block as 24 + 8.
    for (let at = 0, sub = 0; at < BLOCK; at += SUB, sub++) {
      const size = Math.min(SUB, BLOCK - at);
      const [m0, m1, m2, m3] = mod;
      this.#modulate(size, this.trigger && !at && !fading);
      if (fading) { mod[0] = m0; mod[1] = m1; mod[2] = m2; mod[3] = m3; } // the old note keeps its sound
      const previous = this.cutoff;
      this.cutoff = f(previous + f(f(mod[3] - previous) * f(size / 384)));
      if (at && this.cutoff === previous) { G[1] = G[0]; H[1] = H[0]; K[1] = K[0]; }
      else {
        const k = p.reso > 0 ? f(SQRT2 - f(p.reso * RESO)) : SQRT2;
        const x = f(clamp(this.cutoff, 20, 20000) * PI_SR), xx = f(x * x);
        const g = f(f(x * f(105 - f(10 * xx))) / f(f(105 - f(45 * xx)) + f(xx * xx)));
        G[sub] = g; K[sub] = k;
        H[sub] = f(1 / f(f(1 + f(k * g)) + f(g * g)));
      }
      this.engine.render(f((soft ? this.heardNote : this.note) + this.bend), mod[1], mod[0], mod[2], out, at, size);
    }
    if (!fading) this.trigger = false;
    if (soft) return this.#shapeSoftly(out, held, fading, drone, attack, release);
    const vel = drone ? 1 : f(this.velocity * INV127);
    let { envelope, f1, f2, retrigger } = this;
    for (let i = 0; i < BLOCK; i++) {
      const sub = i < SUB ? 0 : 1, g = G[sub], h = H[sub], k = f(K[sub] + g);
      if (retrigger) { envelope = f(envelope - f(envelope / retrigger)); if (!--retrigger) envelope = 0; }
      else if (held) { envelope = f(envelope + attack); if (envelope > 1) envelope = 1; }
      else { envelope = f(envelope - release); if (envelope < 0) envelope = 0; }
      const hp = f(f(f(bounded(out[i]) - f(k * f1)) - f2) * h);
      const bp = f(f(g * hp) + f1);
      f1 = f(f(g * hp) + bp);
      const lp = f(f(g * bp) + f2);
      f2 = f(f(g * bp) + lp);
      out[i] = bounded(lp) * f(f(0.25 * envelope) * vel);
    }
    this.envelope = envelope; this.f1 = f1; this.f2 = f2; this.retrigger = retrigger;
  }

  // The same filter and envelope, with the loudness smoothed.
  #shapeSoftly(out, held, fading, drone, attack, release) {
    const { g: G, h: H, k: K } = this, vel = drone ? 1 : this.heardVelocity / 127;
    let { envelope, f1, f2, level, level1 } = this;
    for (let i = 0; i < BLOCK; i++) {
      const sub = i < SUB ? 0 : 1, g = G[sub], h = H[sub], k = K[sub] + g;
      if (!fading) envelope = held ? Math.min(1, envelope + attack) : Math.max(0, envelope - release);
      level1 += ((fading ? 0 : envelope * vel) - level1) * ROUND;
      level += (level1 - level) * ROUND;
      const hp = (bounded(out[i]) - k * f1 - f2) * h;
      const bp = g * hp + f1;
      f1 = g * hp + bp;
      const lp = g * bp + f2;
      f2 = g * bp + lp;
      out[i] = bounded(lp) * 0.25 * level;
    }
    if (fading && !--this.fade) envelope = 0;
    this.envelope = envelope; this.f1 = f1; this.f2 = f2; this.level = level; this.level1 = level1;
  }
}
