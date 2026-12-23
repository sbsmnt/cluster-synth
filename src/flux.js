// Flux: Cobalt's spectral blur. Port of the Blur engine in src/spectral_freeze.h, GPL-3.0.
// Every 1024 samples a spectrum of the last 2048 is taken. Each bin's loudness glides towards
// the new one over the Blur time and its phase runs on, so notes melt into a wash.
//
// The device spreads each hop's work over 32 blocks. Here it is done at once at the start of
// the hop, which gives the same sound, except that controls act at hops (21 ms).
export const BLOCK = 32;
const N = 2048, M = N / 2, HOP = 1024, RATE = 48000;
const LOW = 5, HIGH = 685; // bins in use, 117 Hz to 16 kHz
const RING = 4096, DELAY = 512; // powers of two

// The device's short approximations. They are off by up to 0.01%, but near ties between bins
// have to fall the same way.
function sinPi(x) {
  const a = Math.abs(x), t = (a > 0.5 ? 1 - a : a) * 3.14159265, q = t * t;
  return Math.sign(x) * t * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - q / 72))));
}
export function exp2(x) {
  const e = Math.floor(x), r = x - e;
  return 2 ** e * (1 + r * (0.69314718 + r * (0.24022651 + r * (0.05550411 + r * (0.00961813 + r * 0.00133336)))));
}
function log2(x) {
  const e = Math.floor(Math.log2(x)), m = x / 2 ** e - 1;
  return e + m * (1.4425449 + m * (-0.7181452 + m * (0.4575485 + m * (-0.2779042 + m * 0.0958096))));
}

const cosine = new Float32Array(M), sine = new Float32Array(M), window = new Float32Array(N), reversed = new Uint16Array(M);
for (let k = 0; k < M; k++) {
  cosine[k] = sinPi(k > M / 2 ? (2 * k) / N - 1.5 : (2 * k) / N + 0.5);
  sine[k] = sinPi((2 * k) / N);
  for (let b = 0; b < 10; b++) reversed[k] |= ((k >> b) & 1) << (9 - b);
}
for (let n = 0; n < N; n++) window[n] = sinPi((n + 0.5) / N);

// Complex FFT of M points in place, from bit-reversed input. sign: -1 forward, 1 inverse.
function fft(re, im, sign) {
  for (let half = 1; half < M; half *= 2) {
    const stride = M / half;
    for (let j = 0; j < half; j++) {
      const wr = cosine[j * stride], wi = sign * sine[j * stride];
      for (let a = j; a < M; a += 2 * half) {
        const b = a + half, tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}
// The random turn of one bin in one hop, from -1 to 1.
function scatterAt(bin, hop) {
  let h = Math.imul(bin + 1, 2654435761) ^ Math.imul(hop, 0x9e3779b9);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12; h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h / 2147483648;
}
const KNEE = 0.70794578; // -3 dBFS
export function knee(y) {
  const a = Math.abs(y);
  if (a <= KNEE) return y;
  const over = a - KNEE;
  return Math.sign(y) * (KNEE + ((1 - KNEE) * over) / (1 - KNEE + over));
}
/** The time in seconds in which the wash falls to a third (1/e). */
export const blurTime = (blur) => 0.02 * exp2(blur * 0.008965784);

export class Flux {
  constructor() {
    this.blur = 500; this.wander = 0; this.tone = 750; this.level = 475; // 0..1000, as on the device
    this.ring = new Float32Array(RING);
    this.tilt = new Float32Array(M + 1);
    for (const name of ["pr", "pi", "qr", "qi", "ur", "ui", "mag", "last"]) this[name] = new Float32Array(M + 1);
    this.peak = new Uint16Array(M + 1);
    this.re = new Float64Array(M); this.im = new Float64Array(M);
    this.yr = new Float64Array(M + 1); this.yi = new Float64Array(M + 1);
    this.frames = [0, 1, 2].map(() => new Float32Array(N));
    this.delay = new Float32Array(DELAY);
    this.turns = [19200, 23040, 27840].map((period) => ({ period, at: 0, from: 0, to: 0 }));
    this.random = 0x9e3779b9;
    this.written = this.delayed = this.hops = 0;
    this.gain = 0; this.volume = this.level / 250;
    this.toneNow = -1;
    this.reset();
  }

  /** Forgets the sound but not the settings. */
  reset() {
    this.idle = true;
    this.valid = this.place = this.gain = this.loudest = 0; // loudest: of the bins, last hop
    this.ring.fill(0); this.delay.fill(0);
    for (const f of this.frames) f.fill(0);
    this.mag.fill(0); this.last.fill(0);
    this.pr.fill(1); this.pi.fill(0); this.ur.fill(1); this.ui.fill(0); this.qi.fill(0);
    for (let k = 0; k <= M; k++) this.qr[k] = k & 1 ? -1 : 1;
  }

  // Tilts by -6 to 6 dB per octave around 1 kHz, keeping the loudness of an even input.
  #tilt() {
    this.toneNow = this.tone;
    const t = (this.tone - 500) / 500, level = t * (-0.525549 + t * (-2.724109 + t * (0.203908 + t * 1.020996)));
    for (let k = LOW; k < HIGH; k++) {
      const edge = Math.min(1, (k - LOW + 1) / 4, (HIGH - k) / 4);
      this.tilt[k] = edge * exp2(Math.min(3, t * log2((k * RATE) / N / 1000)) + level);
    }
  }

  // Reads the last 2048 samples and moves the wash towards them. Returns its loudest bin.
  #analyse() {
    const { ring, re, im, pr, pi, qr, qi, ur, ui, mag, last, peak } = this, start = this.written - N;
    for (let m = 0; m < M; m++) {
      const to = reversed[m];
      re[to] = ring[(start + 2 * m) & (RING - 1)] * window[2 * m];
      im[to] = ring[(start + 2 * m + 1) & (RING - 1)] * window[2 * m + 1];
    }
    fft(re, im, -1);
    const keep = this.blur >= 1000 ? 1 : exp2(-HOP / RATE / (blurTime(this.blur) * 0.69314718));
    let loudest = 0;
    for (let k = LOW; k < HIGH; k++) {
      const b = M - k, er = (re[k] + re[b]) / 2, ei = (im[k] - im[b]) / 2, or = (im[k] + im[b]) / 2, oi = (re[b] - re[k]) / 2;
      const wr = cosine[k], wi = -sine[k], xr = er + or * wr - oi * wi, xi = ei + or * wi + oi * wr;
      const m = Math.sqrt(xr * xr + xi * xi);
      let now = 0;
      if (m > 1e-12) {
        now = m;
        const vr = xr / m, vi = xi / m;
        // How far the phase turns in a hop is learnt only while the bin is steady.
        if ((m >= 0.8 * last[k] && m <= 1.25 * last[k]) || mag[k] < 1e-9) {
          const r = vr * ur[k] + vi * ui[k];
          qi[k] = vi * ur[k] - vr * ui[k];
          qr[k] = r;
        }
        ur[k] = vr; ui[k] = vi;
        // The wash has the phase of the input while the input carries this bin.
        if (m >= 0.25 * mag[k]) { pr[k] = vr; pi[k] = vi; }
      }
      last[k] = now;
      mag[k] = keep * mag[k] + (1 - keep) * now;
      if (mag[k] > loudest) loudest = mag[k];
    }
    // Every bin turns with the peak it climbs to, so the bins of one partial stay together.
    for (let k = LOW; k < HIGH; k++) {
      const m = mag[k], left = k > LOW ? mag[k - 1] : -1, right = k + 1 < HIGH ? mag[k + 1] : -1;
      peak[k] = left > m && left >= right ? peak[k - 1] : right > m ? 0xffff : k;
    }
    for (let k = HIGH - 1; k >= LOW; k--) if (peak[k] === 0xffff) peak[k] = k + 1 < HIGH ? peak[k + 1] : k;
    for (let k = LOW; k < HIGH; k++) {
      const p = peak[k];
      if (p !== k && p <= M) { qr[k] = qr[p]; qi[k] = qi[p]; }
    }
    return loudest;
  }

  // Turns every bin by one hop and makes the next frame of sound.
  #synthesise(out) {
    const { re, im, yr, yi, pr, pi, qr, qi, mag, tilt } = this;
    const scatter = this.wander > 500 ? (this.wander / 500 - 1) * Math.PI : 0;
    for (let k = LOW; k < HIGH; k++) {
      let ar = pr[k] * qr[k] - pi[k] * qi[k], ai = pr[k] * qi[k] + pi[k] * qr[k];
      if (scatter) {
        const angle = scatter * scatterAt(k, this.hops), c = Math.cos(angle), s = Math.sin(angle), r = ar * c - ai * s;
        ai = ar * s + ai * c; ar = r;
      }
      const size = ar * ar + ai * ai;
      if (size > 0.25 && size < 4) { const g = 1 / Math.sqrt(size); ar *= g; ai *= g; } else { ar = 1; ai = 0; }
      pr[k] = ar; pi[k] = ai;
      yr[k] = ar * mag[k] * tilt[k]; yi[k] = ai * mag[k] * tilt[k];
    }
    for (let k = 0; k < M; k++) {
      const b = M - k, er = yr[k] + yr[b], ei = yi[k] - yi[b], dr = yr[k] - yr[b], di = yi[k] + yi[b];
      const to = reversed[k];
      re[to] = er - (dr * sine[k] + di * cosine[k]);
      im[to] = ei + (dr * cosine[k] - di * sine[k]);
    }
    fft(re, im, 1);
    for (let m = 0; m < M; m++) {
      out[2 * m] = (re[m] * window[2 * m]) / N;
      out[2 * m + 1] = (im[m] * window[2 * m + 1]) / N;
    }
  }

  // The lower half of Wander: three short delays whose times drift, up to about 50 cents.
  #drift(x) {
    const { delay } = this, at = this.delayed, amount = Math.min(1, this.wander / 500);
    for (let i = 0; i < BLOCK; i++) delay[(at + i) & (DELAY - 1)] = x[i];
    this.delayed += BLOCK;
    if (!amount) {
      for (let i = 0; i < BLOCK; i++) x[i] = delay[(at + i - 192) & (DELAY - 1)];
      return;
    }
    x.fill(0);
    const gain = 1 / 3 + (0.45 - 1 / 3) * amount;
    for (const t of this.turns) {
      const value = () => { const u = t.at / t.period; return t.from + (t.to - t.from) * u * u * (3 - 2 * u); };
      const before = value();
      t.at += BLOCK;
      if (t.at >= t.period) {
        t.at -= t.period; t.from = t.to;
        this.random = (Math.imul(this.random, 1664525) + 1013904223) | 0;
        const next = 0.7 + (0.3 * this.random) / 2147483648;
        t.to = t.from > 0 ? -next : next;
      }
      const step = 1 - (187 * amount * (value() - before)) / BLOCK;
      let from = (at & (DELAY - 1)) + DELAY * 4 - (192 + 187 * amount * before);
      for (let i = 0; i < BLOCK; i++, from += step) {
        const k = Math.floor(from), a = delay[k & (DELAY - 1)], b = delay[(k + 1) & (DELAY - 1)];
        x[i] += (a + (b - a) * (from - k)) * gain;
      }
    }
  }

  /** Reads one block of 32 frames and writes the wash alone to `out`. */
  process(input, out) {
    const { ring } = this;
    let loud = 0;
    for (let i = 0; i < BLOCK; i++) {
      ring[(this.written + i) & (RING - 1)] = input[i];
      loud = Math.max(loud, Math.abs(input[i]));
    }
    this.written += BLOCK;
    // Nothing comes in and the wash is gone.
    if (this.idle && loud < 1e-5) {
      out.fill(0);
      this.place = (this.place + BLOCK) % HOP;
      return;
    }
    if (this.idle) { this.idle = false; this.valid = this.gain = 0; }
    const before = this.valid > 1 ? this.frames[0] : null, now = this.valid ? this.frames[1] : null;
    const target = this.level / 250, turn = (target - this.volume) / BLOCK;
    for (let i = 0, at = this.place; i < BLOCK; i++, at++) {
      this.gain = Math.min(1, this.gain + 1 / (0.02 * RATE));
      this.volume += turn;
      out[i] = ((before ? before[at + HOP] : 0) + (now ? now[at] : 0)) * this.gain * this.volume;
    }
    this.volume = target;
    this.#drift(out);
    for (let i = 0; i < BLOCK; i++) out[i] = knee(out[i]);
    this.place += BLOCK;
    if (this.place < HOP) return;
    this.place = 0;
    this.frames.push(this.frames.shift());
    if (this.valid < 2) this.valid++;
    this.hops++;
    if (this.loudest < 1e-3 && loud < 1e-5 && this.blur < 1000) {
      this.idle = true;
      this.valid = 0;
      return;
    }
    if (this.toneNow !== this.tone) this.#tilt();
    this.loudest = this.#analyse();
    this.#synthesise(this.frames[2]);
  }
}
