// Gazer: Cobalt's modulated reverb. Port of src/shoegaze.h, GPL-3.0.
// Low cut, diffusion, fuzz and high cut lead into four modulated delay lines that feed each other.
import { BLOCK, exp2 } from "./flux.js";

const RATE = 48000, RING = 8192, AP = 2048, LOOP_AP = 512;
const LINES = [2137, 3181, 4001, 4861], IN_LOOP = [173, 257, 349, 431];
const DIFFUSERS = [887, 1217, 1543, 1999, 941, 1297, 1601, 2039];
const SMOOTH = 0.001041124, K = 0.95238095;
const f = Math.fround;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** The device's decay in seconds, to -60 dB, at a Size of 0..1000. */
export const sizeDecay = (size) => 3 + 0.008 * size + 0.000029 * size * size;

// A rounded clip and its integral, to keep the fuzz from aliasing.
const curve = (x) => (x > 1 ? 2 / 3 : x < -1 ? -2 / 3 : x - (x * x * x) / 3);
const integral = (x) => { const a = Math.abs(x); return a > 1 ? (a * 2) / 3 - 0.25 : x * x * (0.5 - (x * x) / 12); };
function clip(v, old) {
  if (v >= 1 && old >= 1) return 2 / 3;
  if (v <= -1 && old <= -1) return -2 / 3;
  const d = v - old;
  return Math.abs(d) > 0.002 ? (integral(v) - integral(old)) / d : curve((v + old) / 2);
}
function wave(p) {
  if (p >= 1) p -= 1;
  const t = p < 0.5 ? p * 4 - 1 : 3 - p * 4;
  return t * (1.5 - 0.5 * t * t);
}

export class Gazer {
  constructor() {
    // In the device's units, with its defaults.
    this.saturate = 350; this.size = 600; this.diffusion = 750; this.mod = 250; this.rate = 200; this.highCut = 5500; this.lowCut = 120;
    this.decay = 0; // seconds to -60 dB. 0 takes it from Size, as the device does.
    this.lines = LINES.map(() => new Float32Array(RING));
    this.diffusers = DIFFUSERS.map(() => new Float32Array(AP));
    this.inLoop = IN_LOOP.map(() => new Float32Array(LOOP_AP));
    this.now = new Float32Array(7);
    this.next = new Float32Array(7);
    this.at = new Uint16Array(8); this.loopAt = new Uint16Array(4);
    this.length = new Float32Array(4); // of each line, gliding
    this.low = new Float64Array(4); this.dc = new Float64Array(4);
    this.filters = new Float64Array(8);
    this.inLow = new Float64Array(2); this.outDc = new Float64Array(2); this.old = new Float64Array(2);
    this.reset();
  }
  #controls() { return [this.saturate, this.size, this.diffusion, this.mod, this.rate, this.highCut, this.lowCut]; }

  /** Forgets the sound but not the settings. */
  reset() {
    for (const x of [...this.lines, ...this.diffusers, ...this.inLoop, this.at, this.loopAt, this.length, this.low, this.dc, this.filters, this.inLow, this.outDc, this.old]) x.fill(0);
    this.write = this.phase = this.fade = 0;
    this.fresh = true;
  }
  // Two-pole filter. `at` is where its state starts.
  #filter(at, x, g, a, high) {
    const s = this.filters, v1 = a * (s[at] + g * (x - s[at + 1])), v2 = s[at + 1] + g * v1;
    s[at] = 2 * v1 - s[at]; s[at + 1] = 2 * v2 - s[at + 1];
    return high ? x - K * v1 - v2 : v2;
  }

  /** Reads and replaces one stereo block of 32 frames. */
  process(left, right) {
    const { lines, diffusers, inLoop, now, next, at, loopAt, length, low, dc, inLow, outDc, old } = this;
    const targets = this.#controls(), settle = (1 - SMOOTH) ** BLOCK;
    if (this.fresh) { now.set(targets); this.fresh = false; }
    for (let k = 0; k < 7; k++) {
      next[k] = targets[k] + (now[k] - targets[k]) * settle;
      if (Math.abs(next[k] - targets[k]) < 0.01) next[k] = targets[k];
    }
    const scale = 0.75 + 0.00065 * now[1], decay = this.decay || sizeDecay(now[1]);
    const gh = Math.tan((Math.PI * now[5]) / RATE), gl = Math.tan((Math.PI * now[6]) / RATE);
    const ah = 1 / (1 + gh * (gh + K)), al = 1 / (1 + gl * (gl + K));
    const target = LINES.map((n) => f(n * scale));
    const gain = LINES.map((_, k) => {
      if (!length[k]) length[k] = target[k];
      return exp2((-9.9657843 * (length[k] + IN_LOOP[k])) / (RATE * decay));
    });
    // Everything made from the controls moves in a straight line over the block.
    const ends = (make) => { const a = make(now), b = make(next); return [a, (b - a) / BLOCK]; };
    let [sat, dSat] = ends((c) => c[0] / 1000);
    let [drive, dDrive] = ends((c) => exp2((c[0] / 1000) ** 2 * 10));
    let [makeup, dMakeup] = ends((c) => 1 / (1 + c[0] / 500));
    let [diffusion, dDiffusion] = ends((c) => c[2] / 1000);
    let [depth, dDepth] = ends((c) => (72 * c[3]) / 1000 + 12 * (c[3] / 1000) ** 3);
    let [high, dHigh] = ends((c) => { const w = (2 * Math.PI * c[5]) / RATE; return w / (1 + w); });
    let [rate, dRate] = ends((c) => c[4] / 48e6);
    const fuzz = now[0] || next[0];
    const input = [left, right], x = [0, 0], v = [0, 0, 0, 0];
    let { write, phase, fade } = this;
    for (let i = 0; i < BLOCK; i++) {
      sat += dSat; drive += dDrive; makeup += dMakeup; diffusion += dDiffusion; depth += dDepth; high += dHigh; rate = f(rate + dRate);
      for (let c = 0; c < 2; c++) {
        const dry = this.#filter(c * 2, input[c][i], gl, al, true);
        let d = dry;
        for (let k = c * 4; k < c * 4 + 4; k++) {
          const buffer = diffusers[k], p = at[k], held = buffer[p], y = held - 0.78 * d;
          buffer[p] = d + 0.78 * y;
          at[k] = p + 1 === DIFFUSERS[k] ? 0 : p + 1;
          d = y;
        }
        x[c] = dry + diffusion * (d - dry);
        if (fuzz) {
          const driven = x[c] * drive;
          x[c] += sat * (clip(driven, old[c]) * makeup - x[c]);
          old[c] = driven;
        } else old[c] = x[c];
        inLow[c] += high * (x[c] - inLow[c]);
      }
      for (let k = 0; k < 4; k++) {
        length[k] += clamp(target[k] - length[k], -0.02, 0.02);
        let p = f(write - f(length[k] + depth * wave(phase + 0.25 * k)));
        if (p < 0) p += RING;
        const a = Math.floor(p), line = lines[k], first = line[a & (RING - 1)];
        const tap = first + (line[(a + 1) & (RING - 1)] - first) * (p - a);
        const buffer = inLoop[k], q = loopAt[k], held = buffer[q], g = 0.35 + 0.4 * diffusion, y = held - g * tap;
        buffer[q] = tap + g * y;
        loopAt[k] = q + 1 === IN_LOOP[k] ? 0 : q + 1;
        low[k] += 0.82 * (y - low[k]);
        dc[k] += 0.00195965 * (low[k] - dc[k]);
        v[k] = low[k] - dc[k];
      }
      const a = v[0] + v[1], b = v[0] - v[1], c = v[2] + v[3], d = v[2] - v[3], [l, r] = inLow;
      lines[0][write] = clamp(l * 0.35 + (gain[0] * (a + c)) / 2, -8, 8);
      lines[1][write] = clamp(r * 0.35 + (gain[1] * (b + d)) / 2, -8, 8);
      lines[2][write] = clamp(-r * 0.35 + (gain[2] * (a - c)) / 2, -8, 8);
      lines[3][write] = clamp(l * 0.35 + (gain[3] * (b - d)) / 2, -8, 8);
      fade = Math.min(1, fade + 1 / 240);
      for (let ch = 0; ch < 2; ch++) {
        let y = this.#filter(4 + ch * 2, (ch ? b + c : a - d) / 2, gh, ah, false);
        outDc[ch] += 0.00261116 * (y - outDc[ch]);
        y = (y - outDc[ch]) * 0.7 * fade;
        const size = Math.abs(y);
        input[ch][i] = size > 1 ? Math.sign(y) * (2 - 1 / size) : y;
      }
      write = (write + 1) & (RING - 1);
      phase = f(phase + rate);
      if (phase >= 1) phase -= 1;
    }
    this.write = write; this.phase = phase; this.fade = fade;
    now.set(next);
  }
}
