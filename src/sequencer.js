// Plays a pattern on a ClusterVoice. It runs inside the audio worklet and is clocked by
// rendered audio, so timing does not depend on the page. Events land on the voice's 32-frame
// blocks (0.67 ms) and rounding never builds up.
import { BLOCK } from "./voice.js";

const RATE = 48000;
const AHEAD = 2400; // MIDI clock ticks are announced 50 ms early, so the page can time them
/** Parameters a step may lock. */
export const LOCKABLE = ["timbre", "harm", "morph", "cutoff"];

export class Sequencer {
  constructor(voice, onStep = () => {}, onTick = () => {}) {
    this.voice = voice;
    this.onStep = onStep;
    this.onTick = onTick; // gets the frames left until a MIDI clock tick
    this.steps = [null]; // null or { note, v, len, roll, locks }
    this.swing = 0; // percent of a step that every second step is late
    this.late = 0; // the same, held for each pair of steps
    this.leading = false; // sending MIDI clock
    this.pairBpm = this.nextBpm = 120; // the clock's tempo is planned one pair ahead
    this.ticks = []; // frames until each planned tick
    this.external = false; // following MIDI clock
    this.queue = []; // steps the external clock asked for: { step, wait, length }
    this.playing = false;
    this.position = 0;
    this.wait = 0; // frames until the next step
    this.note = null;
    this.off = Infinity; // frames until the note ends
    this.hits = []; // retriggers still to come: { wait, v }
    this.base = {}; // the panel's value of each lockable parameter
    this.locked = new Set();
    this.unlock = false; // stopped, but the last note is still ringing with its locks
    for (const id of LOCKABLE) this.base[id] = voice.p[id];
  }

  /** Sets a parameter from the panel. A locked one changes when its lock ends. */
  set(id, value) {
    if (id in this.base) this.base[id] = value;
    if (!this.locked.has(id)) this.voice.set(id, value);
  }

  setPattern(steps, swing) {
    this.steps = steps.length ? steps : [null];
    this.swing = swing;
  }

  play({ leading = false } = {}) {
    this.stop();
    this.playing = true;
    this.position = this.wait = 0;
    this.leading = leading;
    if (!leading) return;
    this.wait = AHEAD;
    this.nextBpm = this.voice.p.bpm;
    this.#plan(this.wait);
  }

  /** Waits for clock() instead of keeping time itself. */
  follow() {
    this.stop();
    this.playing = this.external = true;
  }
  clock(step, bpm) {
    if (!this.external) return;
    const length = (RATE * 15) / bpm;
    this.queue.push({ step, length, wait: step % 2 ? (length * this.swing) / 100 : 0 });
  }

  stop() {
    this.playing = this.external = this.leading = false;
    this.ticks = [];
    this.queue = [];
    this.#release();
    this.unlock = true;
  }

  // Two steps are twelve ticks. MIDI clock itself stays straight under swing.
  #plan(at) {
    for (let i = 0; i < 12; i++) this.ticks.push(at + (i * RATE * 2.5) / this.nextBpm);
  }

  #release() {
    if (this.note !== null) this.voice.midi(0x80, this.note, 0);
    this.note = null;
    this.off = Infinity;
    this.hits = [];
  }

  #lock(locks) {
    this.unlock = false;
    for (const id of LOCKABLE) {
      if (id in locks) {
        this.locked.add(id);
        this.voice.set(id, locks[id]);
      } else if (this.locked.delete(id)) this.voice.set(id, this.base[id]);
    }
  }

  /** Call once before each block is rendered. */
  tick() {
    // A held key is a new note, and Drone never ends: both should have the sound of the panel.
    if (this.unlock && (this.voice.silent || this.voice.order.length || this.voice.p.drone)) this.#lock({});
    if (!this.playing) return;
    const half = BLOCK / 2; // round to the nearest block
    if (this.off < half) this.#release();
    if (this.external) {
      while (this.queue.length && this.queue[0].wait < half) {
        const { step, wait, length } = this.queue.shift(), n = step % this.steps.length;
        this.wait = wait;
        this.#start(this.steps[n], length);
        this.onStep(n);
      }
      for (const item of this.queue) item.wait -= BLOCK;
    }
    while (!this.external && this.wait < half) {
      const n = this.position % this.steps.length;
      if (n % 2 === 0) {
        this.late = this.swing / 100;
        this.pairBpm = this.nextBpm;
        this.nextBpm = this.voice.p.bpm;
        if (this.leading) this.#plan(this.wait + (RATE * 30) / this.pairBpm);
      }
      const length = (RATE * 15) / (this.leading ? this.pairBpm : this.voice.p.bpm); // a sixteenth
      this.#start(this.steps[n], length);
      this.onStep(n);
      this.wait += length * (n % 2 ? 1 - this.late : 1 + this.late);
      this.position = n + 1;
    }
    while (this.ticks.length && this.ticks[0] <= AHEAD) this.onTick(this.ticks.shift());
    for (let i = 0; i < this.ticks.length; i++) this.ticks[i] -= BLOCK;
    while (this.hits.length && this.hits[0].wait < half) this.voice.midi(0x90, this.note, this.hits.shift().v);
    this.wait -= BLOCK;
    this.off -= BLOCK;
    for (const hit of this.hits) hit.wait -= BLOCK;
  }

  #start(step, length) {
    if (!step) return; // a rest lets a longer note ring on
    this.#release();
    this.#lock(step.locks ?? {});
    this.note = step.note;
    this.voice.midi(0x90, step.note, step.v);
    // `wait` is what is left of the previous step's rounding.
    this.off = this.wait + step.len * length;
    const roll = step.roll ?? 1;
    for (let k = 1; k < roll; k++)
      this.hits.push({ wait: this.wait + (k * length) / roll, v: Math.max(1, Math.round(step.v * (1 - 0.12 * k))) });
    if (roll > 1) this.off = Math.max(this.off, this.wait + length * (1 - 0.4 / roll));
  }
}
