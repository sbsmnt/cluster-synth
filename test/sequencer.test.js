import test from "node:test";
import assert from "node:assert/strict";
import { ClusterVoice, PARAMS } from "../src/voice.js";
import { Sequencer } from "../src/sequencer.js";

// Runs a pattern and logs what reaches the voice, with the frame it lands on.
function run({ steps, swing = 0, bpm = 120, seconds = 4, at = {} }) {
  const voice = new ClusterVoice(), log = [], stepLog = [];
  let frame = 0;
  const midi = voice.midi.bind(voice);
  voice.midi = (...m) => { log.push({ frame, on: m[0] === 0x90, note: m[1], v: m[2] }); midi(...m); };
  const seq = new Sequencer(voice, (n) => stepLog.push({ frame, n }));
  seq.set("bpm", bpm);
  seq.setPattern(steps, swing);
  seq.play();
  for (let b = 0; b < seconds * 1500; b++, frame += 32) { at[b]?.(seq, voice); seq.tick(); voice.render(); }
  return { log, stepLog, seq, voice };
}
const note = (n, over) => ({ note: n, v: 100, len: 0.5, roll: 1, ...over });

test("steps stay on time and do not drift", () => {
  for (const bpm of [84, 133, 174, 190]) {
    const { stepLog } = run({ steps: Array(16).fill(null), bpm, seconds: 60 });
    stepLog.forEach(({ frame }, i) => assert.ok(Math.abs(frame - (i * 48000 * 15) / bpm) <= 16.01, `${bpm} step ${i}`));
    assert.ok(stepLog.length > 300);
  }
});

test("swing delays every second step", () => {
  const { stepLog } = run({ steps: Array(16).fill(null), swing: 50 });
  assert.ok(Math.abs(stepLog[1].frame - 9000) <= 16 && Math.abs(stepLog[2].frame - 12000) <= 16);
});

test("note lengths, rests and rolls", () => {
  const { log } = run({ steps: [note(60), null, note(62, { len: 3 }), null, null, note(64, { roll: 4, len: 1 }), null, null], seconds: 0.99 });
  const near = (e, frame) => assert.ok(Math.abs(e.frame - frame) <= 16, `${e.frame} vs ${frame}`);
  const [a, aOff, b, bOff, ...c] = log;
  near(a, 0); near(aOff, 3000); near(b, 12000); near(bOff, 30000);
  assert.deepEqual([a.on, aOff.on, b.on, bOff.on], [true, false, true, false]);
  assert.deepEqual(c.map((e) => e.on), [true, true, true, true, false]);
  c.slice(0, 4).forEach((e, k) => near(e, 30000 + 1500 * k));
  assert.ok(c[3].v < c[0].v);
});

test("one note at a time, and stop leaves nothing sounding", () => {
  const { voice } = run({
    steps: [note(60, { len: 16 }), note(60, { len: 16 }), note(65, { roll: 3 })], seconds: 3,
    at: Object.fromEntries(Array.from({ length: 3000 }, (_, b) => [b, (_, v) => assert.ok(v.order.length <= 1)]).concat([[3000, (s) => s.stop()]])),
  });
  assert.equal(voice.order.length, 0);
  assert.equal(voice.envelope, 0);
});

test("locks last until the next note and the panel value returns", () => {
  const steps = [note(60, { locks: { timbre: 900, cutoff: 300 } }), null, note(62), null];
  const seen = {};
  run({ steps, at: {
    100: (s, v) => { seen.locked = [v.p.timbre, v.p.cutoff]; s.set("timbre", 200); seen.held = v.p.timbre; },
    400: (_, v) => { seen.next = [v.p.timbre, v.p.cutoff]; },
    800: (s, v) => { seen.again = v.p.timbre; s.stop(); seen.stopped = v.p.timbre; },
    1200: (_, v) => { seen.silent = [v.p.timbre, v.p.cutoff]; }, // the release is over
  } });
  assert.deepEqual(seen, { locked: [900, 300], held: 900, next: [200, PARAMS.cutoff.def], again: 900, stopped: 900, silent: [200, PARAMS.cutoff.def] });
  for (const start of [(v) => v.midi(0x90, 64, 100), (v) => v.set("drone", 1)]) {
    run({ steps, at: { 100: (s, v) => { s.stop(); start(v); }, 101: (_, v) => { seen.key = v.p.timbre; } } });
    assert.equal(seen.key, PARAMS.timbre.def); // new sounds do not get the lock
  }
});

test("pattern and tempo changes while playing are safe", () => {
  const { stepLog } = run({ steps: Array(64).fill(note(50)), seconds: 6, at: {
    2000: (s) => s.setPattern(Array(16).fill(note(55)), 30),
    3000: (s) => s.set("bpm", 190),
    4000: (s) => s.setPattern([], 0),
  } });
  assert.ok(stepLog.filter((s) => s.frame > 2100 * 32 && s.frame < 4000 * 32).every((s) => s.n < 16));
});
