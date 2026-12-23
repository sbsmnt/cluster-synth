import test from "node:test";
import assert from "node:assert/strict";
import { SCALES, STYLES, chordTones, generate, generatorDefaults, midiNote, noteName, remap, semitones, topDegree } from "../src/melody.js";

const options = (over) => ({ ...generatorDefaults, scale: SCALES["Natural minor"], length: 64, ...over });

test("every style and scale gives a playable melody in key", () => {
  for (const style in STYLES)
    for (const [name, scale] of Object.entries(SCALES))
      for (const length of [16, 32, 48, 64])
        for (let seed = 0; seed < 12; seed++) {
          const range = 1 + (seed % 2), root = seed;
          const steps = generate(options({ style, scale, length, seed, range, density: seed * 9, motion: 99 - seed * 9, variation: seed * 9 }));
          const where = `${style} ${name} ${length} ${seed}`;
          assert.equal(steps.length, length, where);
          assert.ok(steps.some(Boolean), where);
          steps.forEach((s, i) => {
            if (!s) return;
            assert.ok(Number.isInteger(s.d) && s.d >= 0 && s.d <= scale.length * range, `${where} degree ${s.d}`);
            assert.ok(scale.includes((midiNote(root, 2, scale, s.d) - root) % 12), where);
            assert.ok(s.v >= 1 && s.v <= 127 && s.roll >= 1 && s.roll <= 4, where);
            assert.ok(s.len > 0 && i + s.len <= length, where);
            const next = steps.findIndex((x, j) => j > i && x);
            assert.ok(next < 0 || i + s.len <= next, `${where}: notes overlap`);
          });
        }
});

test("a seed repeats exactly and different seeds differ", () => {
  assert.deepEqual(generate(options({ seed: 9 })), generate(options({ seed: 9 })));
  const lines = new Set(Array.from({ length: 50 }, (_, seed) => JSON.stringify(generate(options({ seed, style: "IDM" })))));
  assert.equal(lines.size, 50);
});

test("melodies do not stall on one or two notes", () => {
  for (const style in STYLES) for (const [name, scale] of Object.entries(SCALES)) {
    let thin = 0;
    for (let seed = 0; seed < 100; seed++) {
      const notes = generate(options({ style, scale, seed, length: 16 })).filter(Boolean);
      if (new Set(notes.map((n) => n.d)).size < Math.min(notes.length, 3)) thin++;
    }
    assert.ok(thin <= 3, `${style} ${name}: ${thin}`);
  }
});

test("the controls do what they say", () => {
  const mean = (over, measure) => {
    let sum = 0;
    for (let seed = 0; seed < 200; seed++) sum += measure(generate(options({ seed, ...over })));
    return sum / 200;
  };
  const count = (s) => s.filter(Boolean).length;
  const travel = (s) => { const n = s.filter(Boolean); return n.slice(1).reduce((a, x, i) => a + Math.abs(x.d - n[i].d), 0) / Math.max(1, n.length - 1); };
  const changed = (s) => s.slice(16).filter((x, i) => x?.d !== s[i % 16]?.d).length;
  assert.ok(mean({ density: 100 }, count) > mean({ density: 0 }, count) * 1.25);
  assert.ok(mean({ motion: 100 }, travel) > mean({ motion: 0 }, travel) * 1.3);
  assert.equal(mean({ variation: 0, length: 32 }, (s) => s.slice(16, 30).filter((x, i) => x && s.slice(i + 17).some(Boolean) && x.d !== s[i]?.d).length), 0);
  assert.ok(mean({ variation: 100 }, changed) > mean({ variation: 20 }, changed) * 2);
  assert.ok(mean({ style: "EBM" }, count) > mean({ style: "Ambient" }, count) * 3);
});

test("changing scale keeps the melody close", () => {
  for (const from of Object.values(SCALES)) for (const to of Object.values(SCALES)) {
    const steps = Array.from({ length: topDegree(from) + 1 }, (_, d) => ({ d, v: 100, len: 1, roll: 1 }));
    remap(steps, from, to).forEach((s, d) => {
      assert.ok(s.d >= 0 && s.d <= topDegree(to));
      assert.ok(Math.abs(semitones(to, s.d) - semitones(from, d)) <= 2);
    });
  }
  assert.equal(noteName(midiNote(9, 2, SCALES.Major, 0)), "A2");
  assert.deepEqual(chordTones(SCALES.Major), [0, 2, 4]);
});
