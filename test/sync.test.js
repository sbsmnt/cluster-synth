import test from "node:test";
import assert from "node:assert/strict";
import { ClusterVoice } from "../src/voice.js";
import { Sequencer } from "../src/sequencer.js";
import { Sync } from "../src/sync.js";

function lead({ bpm = 120, swing = 0, seconds = 8, at = {} }) {
  const voice = new ClusterVoice(), ticks = [], steps = [], early = [];
  let frame = 0;
  const seq = new Sequencer(voice, (n) => steps.push({ frame, n }), (wait) => { ticks.push(frame + wait); early.push(wait); });
  seq.set("bpm", bpm);
  seq.setPattern(Array(16).fill(null), swing);
  seq.play({ leading: true });
  for (let b = 0; b < seconds * 1500; b++, frame += 32) { at[b]?.(seq); seq.tick(); }
  return { ticks, steps, early };
}

test("sent clock is even, early, and lines up with the steps", () => {
  for (const bpm of [40, 97, 133, 300]) for (const swing of [0, 50]) {
    const { ticks, steps, early } = lead({ bpm, swing, seconds: 30 }), gap = (48000 * 2.5) / bpm;
    ticks.forEach((t, i) => assert.ok(Math.abs(t - ticks[0] - i * gap) < 0.01));
    assert.ok(early.every((w) => w > 2300 && w <= 2400));
    steps.forEach(({ frame }, i) => { if (i % 2 === 0) assert.ok(Math.abs(frame - ticks[i * 6]) <= 16.01, `${bpm} step ${i}`); });
  }
});
test("clock and steps stay together when tempo and swing change mid-pattern", () => {
  const { ticks, steps } = lead({ at: { 700: (s) => s.set("bpm", 171), 2001: (s) => s.setPattern(Array(16).fill(null), 40), 4003: (s) => s.set("bpm", 66), 4100: (s) => s.set("bpm", 90) } });
  steps.forEach(({ frame }, i) => { if (i % 2 === 0) assert.ok(Math.abs(frame - ticks[i * 6]) <= 16.01, `step ${i}`); });
  assert.ok(ticks.at(-1) - ticks.at(-2) < 1400);
});
test("following plays the asked steps with swing and note lengths, then stops", () => {
  const voice = new ClusterVoice(), log = [], notes = [];
  let frame = 0;
  const seq = new Sequencer(voice, (n) => log.push([n, frame])), midi = voice.midi.bind(voice);
  voice.midi = (...m) => { notes.push([m[0], frame]); midi(...m); };
  seq.setPattern([null, { note: 60, v: 100, len: 0.5, roll: 1 }, null, null], 50);
  seq.follow();
  for (let b = 0; b < 1500; b++, frame += 32) { if (b % 188 === 0) seq.clock(4 + b / 188, 120); seq.tick(); }
  assert.deepEqual(log.slice(0, 5).map((x) => x[0]), [0, 1, 2, 3, 0]);
  assert.ok(Math.abs(log[1][1] - (6016 + 3000)) <= 16);
  assert.ok(Math.abs(notes[1][1] - notes[0][1] - 3000) <= 32);
  seq.stop();
  seq.clock(9, 120);
  const before = log.length;
  for (let b = 0; b < 300; b++) seq.tick();
  assert.equal(log.length, before);
});

// A stand-in for the audio side and for Web MIDI devices.
function setup(t) {
  const listeners = new Set(), log = [];
  const audio = {
    log, state: { playing: false }, start: async () => true,
    subscribe: (f) => listeners.add(f),
    play(mode) { log.push(mode); this.state.playing = true; listeners.forEach((f) => f()); },
    stop() { if (this.state.playing) { log.push("stop"); this.state.playing = false; listeners.forEach((f) => f()); } },
    clock: (step, bpm) => log.push([step, Math.round(bpm)]),
  };
  const port = (id) => Object.assign(new EventTarget(), { id, name: id, state: "connected", open: async () => {}, sent: [], send([b], when) { this.sent.push([b, when]); } });
  const input = port("i"), output = port("o"), access = { inputs: new Map([["i", input]]), outputs: new Map([["o", output]]) };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { requestMIDIAccess: async () => access } });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 1000;
  const send = (...data) => { const e = new Event("midimessage"); Object.defineProperties(e, { data: { value: data }, timeStamp: { value: now } }); input.dispatchEvent(e); };
  const clock = (count, bpm = 125) => { for (let i = 0; i < count; i++) { now += 2500 / bpm; send(0xf8); } };
  return { audio, sync: new Sync(audio), input, output, access, send, clock };
}

test("follows Start, Stop, Continue and Song Position", async (t) => {
  const { audio, sync, send, clock } = setup(t);
  assert.equal(await sync.connect(), "i");
  await sync.setRoute("in:i");
  clock(24);
  assert.equal(sync.state.tempo, 125);
  assert.deepEqual(audio.log, []); // waits for transport
  await sync.toggle();
  assert.match(sync.state.message, /Press Play/);
  send(0xfa); clock(13);
  assert.equal(sync.state.message, "");
  assert.deepEqual(audio.log.map((x) => (Array.isArray(x) ? x[0] : x)), ["follow", 0, 1, 2]);
  send(0xfc);
  assert.equal(audio.state.playing, false);
  send(0xf2, 16, 0); send(0xfb); clock(1);
  assert.deepEqual(audio.log.at(-1), [16, 125]);
  t.mock.timers.tick(801); // the cable is pulled
  assert.equal(audio.state.playing, false);
  assert.match(sync.state.message, /stopped arriving/);
  await sync.setRoute("");
  send(0xfa);
  assert.equal(audio.state.playing, false);
});
test("sends Start, ticks and a Stop after the last tick, however playback ends", async (t) => {
  const { audio, sync, output } = setup(t);
  await sync.connect();
  await sync.setRoute("out:o");
  const far = performance.now() + 60000;
  await sync.toggle();
  assert.deepEqual(audio.log, ["lead"]);
  audio.onTick(far); audio.onTick(far + 20);
  await sync.toggle();
  assert.deepEqual(output.sent, [[0xfa, far], [0xf8, far], [0xf8, far + 20], [0xfc, far + 20]]);
  output.sent.length = 0;
  await sync.toggle(); audio.onTick(far);
  await sync.setRoute("");
  assert.deepEqual(output.sent.map((x) => x[0]), [0xfa, 0xf8, 0xfc]);
  await sync.toggle();
  assert.equal(audio.log.at(-1), "alone");
});
test("falls back to the internal clock when the device goes away", async (t) => {
  const { audio, sync, output, access } = setup(t);
  await sync.connect();
  await sync.setRoute("out:o");
  await sync.toggle();
  output.state = "disconnected";
  access.onstatechange();
  assert.equal(sync.state.route, "");
  assert.equal(audio.state.playing, false);
  assert.match(sync.state.message, /disconnected/);
});
