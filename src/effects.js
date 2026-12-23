// The effects after the voice, one into the next: Flux, Delay, Reverb.
import { Delay, delaySeconds } from "./delay.js";
import { BLOCK, Flux, blurTime, knee } from "./flux.js";
import { Gazer } from "./gazer.js";

export const FX = {
  fluxOn: { min: 0, max: 1, def: 0 },
  fluxBlur: { min: 0, max: 1000, def: 500 },
  fluxWander: { min: 0, max: 1000, def: 0 },
  fluxTone: { min: 0, max: 1000, def: 750 },
  fluxLevel: { min: 0, max: 1000, def: 475 },
  fluxMix: { min: 0, max: 1000, def: 500 },
  delayOn: { min: 0, max: 1, def: 0 },
  delayTime: { min: 10, max: 2000, def: 375, curve: 20 },
  delaySync: { min: 0, max: 12, def: 8 },
  delayFeedback: { min: 0, max: 950, def: 450 },
  delayDrive: { min: 0, max: 1000, def: 200 },
  delayDrift: { min: 0, max: 1000, def: 100 },
  delayLowCut: { min: 20, max: 2000, def: 120, curve: 0 },
  delayHighCut: { min: 500, max: 16000, def: 6000, curve: 0 },
  delayPing: { min: 0, max: 1, def: 1 },
  delayMix: { min: 0, max: 1000, def: 300 },
  reverbOn: { min: 0, max: 1, def: 0 },
  reverbSize: { min: 0, max: 1000, def: 400 },
  reverbDecay: { min: 1000, max: 40000, def: 2500, curve: 0 },
  reverbFuzz: { min: 0, max: 1000, def: 0 },
  reverbMotion: { min: 0, max: 1000, def: 250 },
  reverbLowCut: { min: 20, max: 2000, def: 120, curve: 0 },
  reverbHighCut: { min: 500, max: 16000, def: 5500, curve: 0 },
  reverbMix: { min: 0, max: 1000, def: 300 },
};
const SWITCH = BLOCK / (0.02 * 48000); // on and off fade over 20 ms

export const anyEffect = (p) => !!(p.fluxOn || p.delayOn || p.reverbOn);
/** Whether left and right differ. */
export const isStereo = (p) => !!(p.reverbOn || (p.delayOn && p.delayPing));
/** How long the effects ring, in seconds: until they are `drops` times 8.7 dB quieter. */
export function ringing(p, drops) {
  let seconds = 0;
  if (p.fluxOn && p.fluxBlur < 1000) seconds += 0.1 + drops * blurTime(p.fluxBlur);
  if (p.delayOn) seconds += delaySeconds(p, p.bpm) * (1 + (p.delayFeedback ? drops / -Math.log(p.delayFeedback / 1000) : 0));
  if (p.reverbOn) seconds += 0.3 + (drops * p.reverbDecay) / 6900;
  return seconds;
}

// One effect with its switch and Mix. Both sides are at full level in the middle of Mix.
class Stage {
  constructor(effect) {
    this.effect = effect;
    this.on = null; // starts at its setting, without a fade
    this.left = new Float32Array(BLOCK); this.right = new Float32Array(BLOCK);
    this.quiet = 0;
  }
  /** `run` fills left and right from the input. Then the dry signals are turned down and the result is added to the wet ones. */
  process(on, mix, dry, wetLeft, wetRight, run) {
    if (!on && !this.on) { this.on = 0; return; }
    const { left, right } = this, fresh = this.on === null;
    if (fresh) this.on = on;
    else this.on = on ? Math.min(1, this.on + SWITCH) : Math.max(0, this.on - SWITCH);
    const g1 = 1 - this.on * (1 - Math.min(1, 2 - mix / 500)), w1 = this.on * Math.min(1, mix / 500);
    let g = fresh ? g1 : this.dry ?? 1, w = fresh ? w1 : this.wet ?? 0;
    const dg = (g1 - g) / BLOCK, dw = (w1 - w) / BLOCK;
    run(left, right);
    for (let i = 0; i < BLOCK; i++) {
      g += dg; w += dw;
      dry[i] *= g;
      wetLeft[i] = wetLeft[i] * g + left[i] * w;
      wetRight[i] = wetRight[i] * g + right[i] * w;
    }
    this.dry = g1; this.wet = w1;
    if (!this.on) this.effect.reset(); // switched on again, it starts empty
  }
  /** Whether nothing has come in or out for `seconds`. The effect can then rest. */
  resting(a, b, seconds) {
    const { left, right } = this;
    let loud = 0, input = 0;
    for (let i = 0; i < BLOCK; i++) {
      input = Math.max(input, Math.abs(a[i]), Math.abs(b[i]));
      loud = Math.max(loud, Math.abs(left[i]), Math.abs(right[i]));
    }
    const limit = (seconds * 48000) / BLOCK;
    if (input > 1e-8) this.quiet = 0;
    else if (this.quiet >= limit) return true;
    else if (loud > 1e-7) this.quiet = 0;
    else if (++this.quiet >= limit) { this.effect.reset(); left.fill(0); right.fill(0); return true; }
    return false;
  }
}

export class Effects {
  constructor() {
    this.p = Object.fromEntries(Object.entries(FX).map(([id, d]) => [id, d.def]));
    this.bpm = 120;
    this.flux = new Stage(new Flux()); this.delay = new Stage(new Delay()); this.reverb = new Stage(new Gazer());
    /** The effects alone after split(), everything after process(). */
    this.left = new Float32Array(BLOCK); this.right = new Float32Array(BLOCK);
    this.a = new Float32Array(BLOCK); this.b = new Float32Array(BLOCK);
  }
  set(id, value) {
    const d = FX[id];
    if (!d || !Number.isFinite(value)) return;
    this.p[id] = Math.min(d.max, Math.max(d.min, Math.round(value)));
  }

  /** Scales a block of the voice to the dry part and leaves the effects alone in `left` and `right`. */
  split(x) {
    const { p, a, b, left, right } = this;
    left.fill(0); right.fill(0);
    this.flux.process(p.fluxOn, p.fluxMix, x, left, right, (l, r) => {
      const flux = this.flux.effect;
      flux.blur = p.fluxBlur; flux.wander = p.fluxWander; flux.tone = p.fluxTone; flux.level = p.fluxLevel;
      for (let i = 0; i < BLOCK; i++) a[i] = x[i] * 0.5; // makes Level 500 the level of the voice, as Cobalt's manual has it
      flux.process(a, l);
      r.set(l);
    });
    this.delay.process(p.delayOn, p.delayMix, x, left, right, (l, r) => {
      const delay = this.delay.effect;
      delay.seconds = delaySeconds(p, this.bpm); delay.feedback = p.delayFeedback / 1000;
      delay.drive = p.delayDrive / 1000; delay.drift = p.delayDrift / 1000;
      delay.lowCut = p.delayLowCut; delay.highCut = p.delayHighCut; delay.ping = p.delayPing;
      for (let i = 0; i < BLOCK; i++) a[i] = x[i] + left[i]; // still mono here
      if (!this.delay.resting(a, a, delay.seconds + 0.5)) delay.process(a, l, r);
    });
    this.reverb.process(p.reverbOn, p.reverbMix, x, left, right, (l, r) => {
      const reverb = this.reverb.effect;
      reverb.size = p.reverbSize; reverb.decay = p.reverbDecay / 1000; reverb.saturate = p.reverbFuzz; reverb.mod = p.reverbMotion;
      reverb.lowCut = p.reverbLowCut; reverb.highCut = p.reverbHighCut;
      for (let i = 0; i < BLOCK; i++) { a[i] = x[i] + left[i]; b[i] = x[i] + right[i]; }
      if (this.reverb.resting(a, b, 1)) return;
      l.set(a); r.set(b);
      reverb.process(l, r);
      // Longer and dirtier tails are louder. Keep them near the level of the voice.
      const level = reverbLevel(p), from = this.level ?? level, step = (level - from) / BLOCK / 16;
      for (let i = 0; i < BLOCK; i++) { const g = from + step * (i + 1); l[i] *= g; r[i] *= g; }
      this.level = from + step * BLOCK;
    });
  }
  process(x) {
    this.split(x);
    const { left, right, p } = this, soft = p.fluxOn || p.delayOn || p.reverbOn;
    for (let i = 0; i < BLOCK; i++) {
      left[i] += x[i]; right[i] += x[i];
      if (soft) { left[i] = knee(left[i]); right[i] = knee(right[i]); }
    }
  }
}
// Measured with patterns, so that Mix behaves alike at every setting.
function reverbLevel({ reverbDecay, reverbSize, reverbFuzz }) {
  const u = Math.min(1, Math.max(0, (reverbFuzz - 250) / 500)), fuzz = 15 * u * u * (3 - 2 * u);
  return 2.7 * (reverbDecay / 2500) ** -0.43 * 10 ** ((3.2 * (reverbSize / 1000 - 0.4) - fuzz) / 20);
}
