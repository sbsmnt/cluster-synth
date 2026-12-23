import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SCALES } from "../src/melody.js";
import { bounce, inventory, patternWav, patternWavs, samplePack } from "../src/render.js";
import { load, projectFile, readProject } from "../src/song.js";
import { PARAMS } from "../src/voice.js";
import { wav } from "../src/wav.js";

const scale = SCALES["Natural minor"];
const rest = (n) => Array(n).fill(null), step = (d, over) => ({ d, v: 100, len: 0.5, roll: 1, ...over });
function project(...slots) {
  const p = load(); // no localStorage here, so these are the defaults
  p.title = "Tést / one";
  slots.forEach((steps, i) => { p.song.slots[i] = { steps }; });
  return p;
}
const samples = (b) => Array.from({ length: (b.length - 44) / 2 }, (_, i) => new DataView(b.buffer, b.byteOffset).getInt16(44 + 2 * i, true) / 32768);
const loud = (a) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

test("PCM is little-endian, clipped and padded", () => {
  assert.deepEqual([...wav([[1, 0, -1]], 24).slice(44)], [255, 255, 127, 0, 0, 0, 0, 0, 128, 0]);
  assert.deepEqual([...wav([[1, -1]], 16).slice(44)], [255, 127, 0, 128]);
});
test("a loop has the exact length, starts on its downbeat and carries tails over", async () => {
  for (const bpm of [97, 120, 173]) {
    const p = project([step(0), ...rest(15)]);
    p.params.attack = 0;
    const { data, loop, filename } = await patternWav(p, scale, { slots: [0], bpm });
    const audio = samples(data);
    assert.equal(audio.length, Math.round((16 * 15 * 48000) / bpm));
    assert.ok(loud(audio.slice(0, 480)) > 0.01 && loud(audio.slice(-9600)) < 0.001);
    assert.ok(loop && filename === `Test-one-A-${bpm}bpm-Loop.wav`, filename);
  }
  const ringing = project([...rest(15), step(0, { len: 1 })]);
  ringing.params.release = 400;
  const looped = samples((await patternWav(ringing, scale, { slots: [0] })).data);
  assert.ok(loud(looped.slice(0, 4800)) > 0.01);
  const once = await patternWav(ringing, scale, { slots: [0], tail: true });
  const tail = samples(once.data);
  assert.equal(loud(tail.slice(0, 80000)), 0);
  assert.ok(tail.length > 96000 + 15000 && tail.length < 96000 + 25000, String(tail.length));
});
test("patterns follow one another and a tail never outlasts 3 seconds", async () => {
  const p = project([step(0), ...rest(15)], rest(16), [...rest(31), step(4, { len: 64 })]);
  const { data, filename } = await patternWav(p, scale, { slots: [0, 2], tail: true });
  const audio = samples(data);
  assert.equal(audio.length, 48 * 6000 + 3 * 48000);
  assert.equal(Math.abs(audio.at(-1)), 0);
  assert.match(filename, /-AC-120bpm-Tail/);
  await assert.rejects(patternWav(project(rest(16)), scale, { slots: [0] }), /silent/);
});
test("separate patterns match single exports, share one gain and skip silent ones", async () => {
  const p = project([step(0), ...rest(15)], rest(16), [step(4), ...rest(31)], [step(7), ...rest(63)]);
  const unzip = (data) => {
    const dir = mkdtempSync(join(tmpdir(), "cluster-"));
    try {
      writeFileSync(join(dir, "p.zip"), data);
      execFileSync("unzip", ["-q", join(dir, "p.zip"), "-d", dir]);
      return Object.fromEntries(readdirSync(join(dir, "Test-one")).sort().map((name) => [name, readFileSync(join(dir, "Test-one", name))]));
    } finally {
      rmSync(dir, { recursive: true });
    }
  };
  for (const tail of [false, true]) {
    const parts = [], result = await patternWavs(p, scale, { slots: [0, 1, 2, 3], tail, bits: 24, normalize: false, progress: (x) => parts.push(x) });
    const files = unzip(result.data), end = tail ? "Tail" : "Loop";
    assert.deepEqual([result.count, result.skipped, result.filename], [3, ["B"], `Test-one-Patterns-120bpm-${end}.zip`]);
    assert.deepEqual(Object.keys(files), ["A", "C", "D"].map((x) => `Test-one-${x}-120bpm-${end}.wav`));
    for (const slot of [0, 2, 3]) {
      const one = await patternWav(p, scale, { slots: [slot], tail, bits: 24, normalize: false });
      assert.ok(Buffer.from(one.data).equals(files[one.filename]));
    }
    assert.ok(parts.every((x, i) => x >= 0 && x <= 1 && (!i || x >= parts[i - 1])));
  }
  // Too loud: only the loudest reaches full scale.
  const hot = project([step(0, { v: 127 }), ...rest(15)], [step(0, { v: 20 }), ...rest(15)]);
  hot.params.gain = PARAMS.gain.max; hot.params.reso = 0;
  const [a, b] = Object.values(unzip((await patternWavs(hot, scale, { slots: [0, 1], normalize: false })).data)).map((f) => loud(samples(f)));
  const alone = loud(samples((await patternWav(hot, scale, { slots: [1], normalize: false })).data));
  assert.ok(a > 0.99 && b < alone, `${a} ${b} ${alone}`);
  // Normalized: the loudest reaches -1 dBFS and the others keep their distance to it.
  const live = Object.values(unzip((await patternWavs(p, scale, { slots: [0, 2, 3], bits: 16, normalize: false })).data)).map((f) => loud(samples(f)));
  const full = Object.values(unzip((await patternWavs(p, scale, { slots: [0, 2, 3], bits: 16 })).data)).map((f) => loud(samples(f)));
  assert.ok(Math.abs(Math.max(...full) - 10 ** (-1 / 20)) < 0.0001);
  full.forEach((x, i) => assert.ok(Math.abs(x / full[0] - live[i] / live[0]) < 0.001));
  assert.ok(Math.abs(loud(samples((await patternWav(p, scale, { slots: [2] })).data)) - 10 ** (-1 / 20)) < 0.0001);
  await assert.rejects(patternWavs(project(rest(16)), scale, { slots: [0] }), /silent/);
});
test("a pack holds each note and each distinct lock once, at the right pitch, in a valid ZIP", async () => {
  const p = project([step(0), step(0), step(1, { locks: { timbre: 100 } }), step(1, { locks: { timbre: 100 } }), step(2, { locks: { timbre: load().params.timbre } }), ...rest(11)]);
  assert.deepEqual(inventory(p, scale, { slots: [0], locks: true }).map((x) => [x.note, x.at]), [[45, undefined], [47, "A03"], [48, undefined]]);
  assert.equal(inventory(p, scale, { slots: [0] }).length, 2);
  assert.equal(inventory(p, scale, { slots: [0], notes: "scale" }).length, 15);
  p.params.timbre = 500; p.params.harm = 500; p.params.drone = 1;
  const { data, count } = await samplePack(p, scale, { slots: [0], notes: "scale", hold: 4 });
  assert.equal(count, 15);
  const dir = mkdtempSync(join(tmpdir(), "cluster-"));
  try {
    writeFileSync(join(dir, "p.zip"), data);
    execFileSync("unzip", ["-tq", join(dir, "p.zip")]);
    execFileSync("unzip", ["-q", join(dir, "p.zip"), "-d", dir]);
    const names = readdirSync(join(dir, "Test-one")).sort();
    assert.equal(names[0], "01-A2-Test-one.wav");
    const low = samples(readFileSync(join(dir, "Test-one", names[0])));
    assert.ok(Math.abs(loud(low) - 10 ** (-1 / 20)) < 0.0001);
    assert.ok(low.length > 24000 && low.length < 40000, String(low.length)); // drone is left out
  } finally {
    rmSync(dir, { recursive: true });
  }
});
test("exports use the live engine, so a render repeats exactly", async () => {
  const p = load(), steps = [p.song.slots[0].steps.map((s) => s && { ...s, note: 45 + s.d })];
  assert.deepEqual(await bounce(p.params, steps, { swing: 30 }), await bounce(p.params, steps, { swing: 30 }));
});
test("project files round-trip, and damaged ones are refused", () => {
  const p = project([step(0, { locks: { cutoff: 900 } }), ...rest(15)]);
  assert.deepEqual(readProject(projectFile(p)), p);
  const file = JSON.parse(projectFile(p));
  for (const bad of ["", "{}", "null", JSON.stringify({ ...file, song: undefined }), JSON.stringify({ ...file, song: { ...file.song, root: 12 } }), JSON.stringify({ ...file, app: "rytvek" })])
    assert.throws(() => readProject(bad));
});
