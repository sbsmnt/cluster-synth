import test from "node:test";
import assert from "node:assert/strict";
import { SCALES } from "../src/melody.js";
import { playable } from "../src/render.js";
import { Sequencer } from "../src/sequencer.js";
import { load } from "../src/song.js";
import { BLOCK, ClusterVoice } from "../src/voice.js";

// A click is energy far above a dark sound, so filter the sound dark and listen above 5 kHz.
function treble(x) {
  for (const q of [0.5412, 1.3066]) {
    const w = (2 * Math.PI * 5000) / 48000, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + a;
    const b = (1 + c) / 2 / n, a1 = (-2 * c) / n, a2 = (1 - a) / n;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    x = Float64Array.from(x, (v) => {
      const y = b * (v - 2 * x1 + x2) - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y;
      return y;
    });
  }
  return x;
}
const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const clean = { timbre: 500, morph: 0, cutoff: 400 };
function render(params, events, blocks, soft = true) {
  const voice = new ClusterVoice({ soft }), seq = new Sequencer(voice), out = new Float32Array(blocks * BLOCK);
  for (const [id, v] of Object.entries({ ...clean, ...params })) seq.set(id, v);
  for (let b = 0; b < blocks; b++) {
    events[b]?.(voice, seq);
    seq.tick();
    out.set(voice.render(), b * BLOCK);
  }
  return { out, voice };
}
const clicks = (...args) => 20 * Math.log10(peak(treble(render(...args).out)) / peak(render(...args).out));

test("notes start, interrupt each other and end without a click", () => {
  const on = (n, v) => (x) => x.midi(0x90, n, v), off = (n) => (x) => x.midi(0x80, n, 0);
  const cases = {
    "fast attack and release": [{ attack: 1, release: 5 }, { 10: on(45, 127), 300: off(45) }],
    "new note and velocity": [{}, { 10: on(45, 127), 300: (x) => { off(45)(x); on(57, 40)(x); } }],
    "back to a held key": [{}, { 10: on(45, 20), 200: on(57, 127), 400: off(57) }],
    "drone off": [{ drone: 1 }, { 300: (x) => x.set("drone", 0) }],
    "locked cutoff": [{ cutoff: 20000 }, { 10: (_, s) => { s.setPattern([{ note: 45, v: 127, len: 0.5, roll: 1, locks: { cutoff: 400 } }, ...Array(15).fill(null)], 0); s.play(); } }],
    "all sound off": [{}, { 10: on(45, 127), 300: (x) => x.midi(0xb0, 120, 0) }],
  };
  for (const [name, [params, events]] of Object.entries(cases)) {
    const level = clicks(params, events, 800);
    assert.ok(level < -50, `${name}: ${level.toFixed(1)} dB`);
  }
});
test("the default pattern plays and stops without clicks, and ends in silence", () => {
  const { song } = load(), steps = playable(song.slots[0].steps, song, SCALES[song.scale]);
  const events = { 0: (_, s) => { s.setPattern(steps, 0); s.play(); }, 5000: (_, s) => s.stop() };
  const exact = clicks({}, events, 6000, false), soft = clicks({}, events, 6000);
  assert.ok(soft < -50 && soft < exact - 25, `${exact.toFixed(1)} to ${soft.toFixed(1)} dB`);
  const { out, voice } = render({}, events, 6000);
  assert.ok(voice.silent && peak(out.slice(-BLOCK * 400)) === 0);
});
test("a note keeps its loudness and tone when nothing interrupts it", () => {
  const events = { 0: (v) => v.midi(0x90, 45, 100) };
  const exact = render({ cutoff: 20000 }, events, 600, false).out, soft = render({ cutoff: 20000 }, events, 600).out;
  let worst = 0;
  for (let i = 4800; i < exact.length; i++) worst = Math.max(worst, Math.abs(exact[i] - soft[i]));
  assert.ok(worst < 1e-5, String(worst));
});
