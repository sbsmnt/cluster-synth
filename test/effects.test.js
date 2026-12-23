import test from "node:test";
import assert from "node:assert/strict";
import { delaySeconds } from "../src/delay.js";
import { Effects } from "../src/effects.js";
import { SCALES } from "../src/melody.js";
import { bounce, patternWav, playable, shot, tailLength } from "../src/render.js";
import { looped, tonverkInstrument } from "../src/tonverk.js";
import { load, projectFile, readProject } from "../src/song.js";

const BLOCK = 32;
const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] ** 2; return Math.sqrt(s / (b - a)); };
const tone = (seconds, hz = 440) => Float32Array.from({ length: seconds * 48000 }, (_, i) => 0.2 * Math.sin((2 * Math.PI * hz * i) / 48000));
function run(input, settings, at = {}) {
  const fx = new Effects(), out = input.slice(), right = new Float32Array(out.length);
  for (const [id, v] of Object.entries(settings)) fx.set(id, v);
  for (let b = 0; b * BLOCK < out.length; b++) {
    at[b]?.(fx);
    fx.process(out.subarray(b * BLOCK, (b + 1) * BLOCK));
    out.set(fx.left, b * BLOCK);
    right.set(fx.right, b * BLOCK);
  }
  return Object.assign(out, { right });
}
const p = load(), scale = SCALES[p.song.scale], steps = playable(p.song.slots[0].steps, p.song, scale);
const withFlux = (over) => ({ ...p.params, fluxOn: 1, ...over });

test("off changes nothing, and Mix fully left is the dry voice", () => {
  const x = tone(1);
  for (const id of ["flux", "delay", "reverb"]) for (const [on, mix] of [[0, 1000], [1, 0]]) {
    const out = run(x, { [id + "On"]: on, [id + "Mix"]: mix });
    assert.ok(x.every((v, i) => v === out[i] && v === out.right[i]), id);
  }
});
test("a held tone keeps its pitch and about its level", () => {
  const out = run(tone(4), { fluxOn: 1, fluxMix: 1000, fluxTone: 500 }).subarray(144000);
  assert.ok(Math.abs(20 * Math.log10(rms(out) / rms(tone(1)))) < 1);
  let c = 0, s = 0;
  for (let i = 0; i < 48000; i++) { const w = (2 * Math.PI * 440 * i) / 48000; c += out[i] * Math.cos(w); s += out[i] * Math.sin(w); }
  assert.ok(Math.hypot(c, s) / 24000 > 0.95 * Math.SQRT2 * rms(out));
});
test("the wash fades over Blur, holds at full and starts empty after a switch", () => {
  const x = new Float32Array(48000 * 6);
  x.set(tone(2));
  const wet = { fluxOn: 1, fluxMix: 1000 }, faded = run(x, wet);
  assert.ok(rms(faded, 100000, 110000) > 0.01 && rms(faded, 270000) < 1e-4);
  const held = run(x, wet, { 2900: (fx) => fx.set("fluxBlur", 1000) });
  assert.ok(Math.abs(rms(held, 120000, 130000) / rms(held, 270000, 280000) - 1) < 0.1);
  const again = run(x, wet, { 2900: (fx) => { fx.set("fluxBlur", 1000); }, 4000: (fx) => fx.set("fluxOn", 0), 4500: (fx) => fx.set("fluxOn", 1) });
  assert.ok(rms(again, 130000) < 1e-5);
});
test("switching and turning knobs never jumps", () => {
  const x = tone(3), out = run(x, { fluxOn: 0 }, { 700: (fx) => fx.set("fluxOn", 1), 1500: (fx) => fx.set("fluxMix", 1000), 2000: (fx) => fx.set("fluxLevel", 100), 2700: (fx) => fx.set("fluxOn", 0) });
  let step = 0;
  for (let i = 1; i < out.length; i++) step = Math.max(step, Math.abs(out[i] - out[i - 1]));
  assert.ok(step < 0.035, String(step)); // the tone itself moves by 0.0115
});
test("a loop has its exact length, a full wash from the start and no seam", async () => {
  for (const over of [{ fluxMix: 1000 }, { fluxMix: 1000, fluxWander: 1000, fluxBlur: 800 }]) {
    const [loop] = await bounce(withFlux(over), [steps]);
    assert.equal(loop.length, 192000);
    assert.ok(rms(loop, 0, 4800) > 0.3 * rms(loop));
    let step = 0;
    for (let i = 1; i < loop.length; i++) step = Math.max(step, Math.abs(loop[i] - loop[i - 1]));
    assert.ok(Math.abs(loop[0] - loop.at(-1)) <= step);
    // Bends show a hidden corner that the step alone would miss.
    const bend = (i) => Math.abs(loop.at((i + 1) % loop.length) - 2 * loop.at(i) + loop.at(i - 1));
    let most = 0;
    for (let i = 1; i < loop.length - 1; i++) most = Math.max(most, bend(i));
    assert.ok(bend(0) <= most && bend(loop.length - 1) <= most);
  }
  assert.deepEqual(await bounce({ ...p.params, fluxOn: 0, fluxBlur: 900 }, [steps]), await bounce(p.params, [steps]));
});
test("exports ring out for as long as the wash needs, within reason", async () => {
  assert.deepEqual([p.params, withFlux({ fluxBlur: 0 }), withFlux({ fluxBlur: 1000 }), withFlux({ fluxBlur: 990 })].map(tailLength), [3, 3, 3, 30]);
  const [once] = await bounce(withFlux({ fluxBlur: 700 }), [steps], { tail: true });
  assert.ok(once.length > 192000 + 5 * 48000 && Math.abs(once.at(-1)) < 1e-6);
  await assert.rejects(patternWav({ ...p, params: withFlux({ fluxBlur: 1000, fluxMix: 1000 }) }, scale, { slots: [0] }), /Mix/);
});
test("projects keep the effect, and older ones open without it", () => {
  const mine = { ...p, params: withFlux({ fluxBlur: 640 }) };
  assert.deepEqual(readProject(projectFile(mine)), mine);
  const old = JSON.parse(projectFile(p));
  for (const id in old.params) if (/^(flux|delay|reverb)/.test(id)) delete old.params[id];
  assert.deepEqual(readProject(JSON.stringify(old)), p);
});
test("samples and instruments are dry unless Flux is included", async () => {
  const flux = withFlux({ fluxBlur: 600 }), note = { note: 57 };
  assert.deepEqual(shot({ ...flux, reverbOn: 1 }, note, 4, { stereo: true }), shot(p.params, note, 4));
  assert.deepEqual(looped(flux, 57, 2), looped(p.params, 57, 2));
  const [wet] = shot(flux, note, 4, { wet: true });
  assert.ok(wet.length > shot(flux, note, 4)[0].length + 48000 && Math.abs(wet.at(-1)) < 1e-6);
  for (const over of [{}, { fluxBlur: 990 }, { fluxWander: 800 }, { fluxOn: 0, reverbOn: 1 }, { delayOn: 1, delayDrift: 500, reverbOn: 1 }]) {
    const { audio, start, end } = looped({ ...flux, ...over }, 57, 2, true);
    assert.ok(Math.abs(20 * Math.log10(rms(audio, end - 4800, end) / rms(audio, start, start + 4800))) < 2, JSON.stringify(over));
    let step = 0;
    for (let i = start + 1; i < end; i++) step = Math.max(step, Math.abs(audio[i] - audio[i - 1]));
    assert.ok(Math.abs(audio[start] - audio[end - 1]) <= step);
  }
  const options = { spacing: 12, seconds: 2, loop: false }, project = { ...p, params: flux };
  const [dry, both] = [await tonverkInstrument(project, options), await tonverkInstrument(project, { ...options, wet: true })];
  assert.ok(both.count === dry.count && both.data.length > dry.data.length);
});

const click = (seconds) => { const x = new Float32Array(seconds * 48000); x[0] = 0.5; return x; };
const loudest = (x, a, b) => { let at = a; for (let i = a; i < b; i++) if (Math.abs(x[i]) > Math.abs(x[at])) at = i; return at; };
const echo = { delayOn: 1, delayMix: 1000, delayDrift: 0, delayDrive: 0, delayHighCut: 16000, delayLowCut: 20 };
test("echoes come on time, in sync or free, and bounce left and right", () => {
  // Dotted eighths at 120 BPM are 375 ms, 18000 frames.
  const out = run(click(2), echo);
  assert.ok(Math.abs(loudest(out, 0, 27000) - 18000) <= 1 && Math.abs(loudest(out.right, 0, 45000) - 36000) <= 1);
  assert.equal(rms(out.right, 0, 30000), 0);
  assert.ok(Math.abs(out.right[loudest(out.right, 0, 45000)] / out[loudest(out, 0, 27000)]) < 0.45);
  const free = run(click(2), { ...echo, delaySync: 0, delayTime: 200, delayPing: 0 });
  assert.ok(Math.abs(loudest(free, 0, 14000) - 9600) <= 1);
  assert.deepEqual(new Float32Array(free), free.right);
  assert.equal(delaySeconds({ delaySync: 12 }, 120), 2);
  assert.equal(delaySeconds({ delaySync: 12 }, 20), 6);
  assert.ok(delaySeconds({ delaySync: 12 }, 1) <= 10);
});
test("the delay stays bounded at full Repeats, and time changes glide", () => {
  const x = tone(8), out = run(x, { ...echo, delayFeedback: 950, delayDrive: 1000, delayDrift: 1000 }, { 3000: (fx) => fx.set("delaySync", 3), 5000: (fx) => fx.set("delaySync", 12), 7000: (fx) => (fx.bpm = 121) });
  let step = 0, most = 0;
  for (let i = 1; i < out.length; i++) { step = Math.max(step, Math.abs(out[i] - out[i - 1])); most = Math.max(most, Math.abs(out[i])); }
  assert.ok(most <= 1 && step < 0.3, `${most} ${step}`);
});
test("the reverb decays in about its time, in stereo, and ends in silence", () => {
  for (const seconds of [1.5, 4]) {
    const out = run(click(8), { reverbOn: 1, reverbMix: 1000, reverbMotion: 0, reverbDecay: seconds * 1000 });
    const drop = 20 * Math.log10(rms(out, 24000, 28800) / rms(out, 24000 + 24000 * seconds, 28800 + 24000 * seconds));
    assert.ok(drop > 22 && drop < 40, `${seconds}: ${drop}`); // half the time, so 30 dB
    assert.notDeepEqual(new Float32Array(out), out.right);
  }
  const x = new Float32Array(48000 * 12); x.set(tone(1));
  const out = run(x, { delayOn: 1, reverbOn: 1 });
  assert.equal(rms(out, 48000 * 11.5), 0);
});
test("Mix in the middle keeps every effect near the level of the voice", async () => {
  const level = async (over) => 20 * Math.log10(rms((await bounce({ ...p.params, ...over }, [steps]))[0]));
  const dry = await level({});
  for (const over of [{ reverbDecay: 1000 }, {}, { reverbDecay: 20000 }, { reverbFuzz: 500 }, { reverbFuzz: 1000 }, { reverbSize: 1000 }]) {
    const wet = await level({ reverbOn: 1, reverbMix: 1000, ...over });
    assert.ok(Math.abs(wet - dry) < 4.5, `${JSON.stringify(over)}: ${wet - dry}`);
  }
});
test("loops with delay and reverb join up, and stereo is only used when needed", async () => {
  const both = { ...p.params, delayOn: 1, reverbOn: 1, delayMix: 500, reverbMix: 500 };
  for (const x of await bounce(both, [steps])) {
    assert.equal(x.length, 192000);
    let step = 0;
    for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
    assert.ok(Math.abs(x[0] - x.at(-1)) <= step);
    assert.ok(Math.abs(20 * Math.log10(rms(x, 188000) / rms(x, 0, 4000))) < 12);
  }
  const count = async (over, options) => (await bounce({ ...p.params, ...over }, [steps], options)).length;
  assert.deepEqual([await count({}), await count({ fluxOn: 1 }), await count({ delayOn: 1, delayPing: 0 }), await count({ delayOn: 1 }), await count({ reverbOn: 1 }), await count({ reverbOn: 1 }, { stereo: false })], [1, 1, 1, 2, 2, 1]);
  const file = await patternWav({ ...p, params: both }, scale, { slots: [0] });
  assert.equal(new DataView(file.data.buffer).getUint16(22, true), 2);
});
