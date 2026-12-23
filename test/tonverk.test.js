import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "../src/song.js";
import { looped, lfoCycle, mapping, tonverkInstrument, zones } from "../src/tonverk.js";

async function unpack(options, params = {}) {
  const p = load(), dir = mkdtempSync(join(tmpdir(), "tonverk-"));
  p.title = "Bass 'one'";
  Object.assign(p.params, params);
  try {
    const result = await tonverkInstrument(p, options);
    writeFileSync(join(dir, "p.zip"), result.data);
    execFileSync("unzip", ["-q", join(dir, "p.zip"), "-d", dir]);
    const folder = join(dir, "Bass-one"), names = readdirSync(folder);
    return { result, map: readFileSync(join(folder, "Bass-one.elmulti"), "latin1"), wavs: Object.fromEntries(names.filter((n) => n.endsWith(".wav")).map((n) => [n, readFileSync(join(folder, n))])) };
  } finally {
    rmSync(dir, { recursive: true });
  }
}
const params = (over) => ({ ...load().params, ...over });

test("the map is written like instruments that load on the device", () => {
  assert.equal(mapping("X", [{ note: 24, file: "a.wav", loop: { start: 5, end: 90 } }, { note: 27, file: "b.wav" }]), `# ELEKTRON MULTI-SAMPLE MAPPING FORMAT
version = 0
name = 'X'

[[key-zones]]
pitch = 24
key-center = 24.0

[[key-zones.velocity-layers]]
velocity = 0.9960785
strategy = 'Forward'

[[key-zones.velocity-layers.sample-slots]]
sample = 'a.wav'
loop-mode = 'Forward'
loop-start = 5
loop-end = 90
loop-crossfade = 32

[[key-zones]]
pitch = 27
key-center = 27.0

[[key-zones.velocity-layers]]
velocity = 0.9960785
strategy = 'Forward'

[[key-zones.velocity-layers.sample-slots]]
sample = 'b.wav'
loop-mode = 'Off'
`);
  assert.deepEqual([zones(3).length, zones(3).at(-1), zones(12).length], [29, 108, 8]);
});
test("every mapped file exists, loops stay inside it and one note reaches -1 dBFS", async () => {
  for (const loop of [true, false]) {
    const { result, map, wavs } = await unpack({ spacing: 12, seconds: 2, loop });
    const files = [...map.matchAll(/sample = '(.*)'/g)].map((m) => m[1]);
    assert.deepEqual(files.toSorted(), Object.keys(wavs).toSorted());
    assert.deepEqual([files[0], files.length, result.count, result.filename], ["Bass-one-024-C1.wav", 8, 8, "Bass-one-Tonverk.zip"]);
    const ends = [...map.matchAll(/loop-end = (\d+)/g)].map((m) => +m[1]);
    assert.equal(ends.length, loop ? 8 : 0);
    let top = 0;
    files.forEach((name, i) => {
      const b = wavs[name], frames = (b.length - 44) / 3;
      assert.deepEqual([b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt16LE(34)], [1, 48000, 24]);
      if (loop) assert.ok(ends[i] + 32 < frames);
      for (let j = 44; j + 2 < b.length; j += 3) top = Math.max(top, Math.abs(b.readIntLE(j, 3)) / 2 ** 23);
    });
    assert.ok(Math.abs(top - 10 ** (-1 / 20)) < 1e-4, String(top));
  }
});
test("samples have the pitch they are mapped to", () => {
  for (const note of [36, 60, 84]) {
    const { audio, start } = looped(params({ timbre: 500, morph: 0 }), note, 2), period = 48000 / (440 * 2 ** ((note - 69) / 12));
    const x = audio.subarray(start, start + 9600);
    const match = (lag) => { let s = 0; for (let i = 0; i < 8000; i++) s += x[i] * x[i + lag]; return s; };
    let best = 0;
    for (let lag = Math.floor(period * 0.8); lag <= period * 1.25; lag++) if (!best || match(lag) > match(best)) best = lag;
    assert.ok(Math.abs(best - period) <= Math.max(1.5, period * 0.01), `${note}: ${best} for ${period}`);
  }
});
test("loops join smoothly, after the envelope and on whole LFO cycles", () => {
  for (const over of [{}, { timbre: 100 }, { harm: 700 }, { lfoAmount: 600, lfoDest: 4, lfoRate: 700, cutoff: 2000 }]) {
    const { audio, start, end } = looped(params(over), 48, 2);
    let step = 0;
    for (let i = start + 1; i < end; i++) step = Math.max(step, Math.abs(audio[i] - audio[i - 1]));
    assert.ok(Math.abs(audio[start] - audio[end - 1]) <= step);
    for (let i = 0; i < 256; i++) assert.equal(audio[end + i], audio[start + i]);
  }
  const lfo = params({ lfoAmount: 600, lfoDest: 4, lfoRate: 700, envDest: 4, envAmount: 50, envDecay: 1000 });
  const { start, end } = looped(lfo, 48, 4), cycles = (end - start) / lfoCycle(lfo);
  assert.ok(start > 48000 && Math.abs(cycles - Math.round(cycles)) < 0.07, String(cycles));
});
