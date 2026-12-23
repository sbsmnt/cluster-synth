// A tape echo. Saturation, high cut, low cut and drift are those of Cobalt's Tape mode
// (src/delay_types.h, GPL-3.0). Its delay line belongs to the bluebox, so this one is new.
import { BLOCK } from "./flux.js";

const RATE = 48000, LINE = 2 ** 19; // 10.9 seconds
export const CYCLES = [16, 8, 4, 3, 8 / 3, 2, 1.5, 4 / 3, 1, 0.75, 0.5, 0.25]; // per beat, for SYNCS from 1/64 to 1 bar
const pole = (hz) => hz / (hz + 7639.437);

/** Seconds between repeats. At a very slow tempo it halves until it fits, and so stays in time. */
export function delaySeconds({ delaySync, delayTime }, bpm) {
  let seconds = delaySync ? 60 / bpm / CYCLES[delaySync - 1] : delayTime / 1000;
  while (seconds > 10) seconds /= 2;
  return seconds;
}

export class Delay {
  constructor() {
    this.seconds = 0.375; this.feedback = 0.4; this.drive = 0.2; this.drift = 0; // 0..1
    this.lowCut = 120; this.highCut = 6000; this.ping = 1;
    this.lines = null; // made when first used
    this.reset();
  }
  /** Forgets the sound but not the settings. */
  reset() {
    this.lines?.forEach((x) => x.fill(0));
    this.at = 0;
    this.low = [0, 0]; this.high = [0, 0];
    this.now = null; // the controls as they were at the end of the last block
    this.turn = 0; this.from = 0; this.to = 0.5; this.walked = 0; this.random = 0x9e3779b9;
  }
  // Tape drift as extra delay in samples: a 0.6 Hz wobble and a slower random walk.
  #extra() {
    this.turn = (this.turn + (0.6 * BLOCK) / RATE) % 1;
    this.walked += BLOCK / (1.3 * RATE);
    if (this.walked >= 1) {
      this.walked -= 1; this.from = this.to;
      this.random = (Math.imul(this.random, 1664525) + 1013904223) | 0;
      this.to = this.random / 2147483648;
    }
    const u = this.walked, walk = this.from + (this.to - this.from) * u * u * (3 - 2 * u);
    return this.drift * 384 * (1 + 0.75 * Math.sin(2 * Math.PI * this.turn) + 0.25 * walk);
  }

  /** Reads one mono block of 32 frames and writes the repeats alone to `left` and `right`. */
  process(input, left, right) {
    const lines = (this.lines ??= [new Float32Array(LINE), new Float32Array(LINE)]);
    const target = Math.round(this.seconds * RATE), old = this.now;
    // A new time glides like tape changing speed, never fast enough to run backwards.
    const pull = old ? (target - old.time) * (1 - Math.exp(-BLOCK / (0.1 * RATE))) : 0;
    const time = !old || Math.abs(target - old.time) < 0.5 ? target : old.time + Math.max(-0.9 * BLOCK, Math.min(0.9 * BLOCK, pull));
    const next = {
      time, extra: this.#extra(), feedback: this.feedback, drive: 6 * this.drive, ping: this.ping,
      lowCut: this.lowCut > 20 ? pole(this.lowCut) : 0, highCut: pole(this.highCut),
    };
    if (old) {
      const near = Math.min(1, BLOCK / 960); // the other controls move over about 20 ms
      for (const id of ["feedback", "drive", "ping", "lowCut", "highCut"]) next[id] = old[id] + (next[id] - old[id]) * near;
    }
    const was = old ?? next, { low, high } = this, { feedback, drive, ping, lowCut, highCut } = next, y = [0, 0];
    const level = 0.944 * (1 + 0.2 * drive); // makes up for the saturation, outside the loop
    const step = (next.time + next.extra - was.time - was.extra) / BLOCK;
    let distance = was.time + was.extra;
    for (let i = 0; i < BLOCK; i++) {
      distance += step;
      const p = this.at - distance + LINE, k = Math.floor(p), t = p - k;
      for (let c = 0; c < 2; c++) {
        const x = lines[c], b = x[k & (LINE - 1)];
        let v = b;
        if (t) {
          const a = x[(k - 1) & (LINE - 1)], d = x[(k + 1) & (LINE - 1)], e = x[(k + 2) & (LINE - 1)];
          v = b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a)));
        }
        v /= 1 + drive * Math.abs(v);
        low[c] += (v - low[c]) * highCut;
        high[c] += (low[c] - high[c]) * lowCut;
        y[c] = low[c] - high[c];
      }
      const [l, r] = y;
      // Ping-pong feeds the left side only, and each side feeds the other.
      lines[0][this.at] = input[i] + feedback * (l + (r - l) * ping);
      lines[1][this.at] = input[i] * (1 - ping) + feedback * (r + (l - r) * ping);
      left[i] = l * level; right[i] = r * level;
      this.at = (this.at + 1) & (LINE - 1);
    }
    this.now = next;
  }
}
