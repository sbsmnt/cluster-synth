// Bit-exact comparison of voice.js with the original C++ voice.
// COBALT=<cobalt checkout> node test/compare.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClusterVoice, PARAMS } from '../src/voice.js';

const here = dirname(fileURLToPath(import.meta.url));
const cobalt = process.env.COBALT || join(homedir(), 'Developer/Bluebox-CFW/cobalt');
const ID = { timbre: 0x1c3, harm: 0x1c2, morph: 0x1c4, attack: 0x1c5, release: 0x1c6, drone: 0x1c8, cutoff: 0x1c9,
  lfoRate: 0x1ca, lfoDest: 0x1cb, lfoAmount: 0x1cc, envDest: 0x1cd, envAmount: 0x1ce, envDecay: 0x1cf, envAttack: 0x1d0,
  lfoShape: 0x1d1, lfoSync: 0x1d2, seed: 0x1d4, lfo2Rate: 0x1d7, lfo2Dest: 0x1d8, lfo2Amount: 0x1d9, lfo2Shape: 0x1da,
  lfo2Sync: 0x1db, reso: 0x1dd, gain: 3 };
const SEC = 1500; // blocks per second
const P = (block, id, value) => ({ k: 'P', block, id, value });
const M = (block, ...m) => ({ k: 'M', block, m });
const sweep = (id, a, b, blocks) => Array.from({ length: 200 }, (_, i) => P(Math.floor(i * blocks / 200), id, Math.round(a + (b - a) * i / 199)));

const scenarios = {
  'default note': [4, 120, [M(0, 0x90, 60, 100), M(2 * SEC, 0x80, 60, 0)]],
  'morph sweep': [6, 120, [P(0, 'timbre', 500), M(0, 0x90, 48, 127), ...sweep('morph', 0, 1000, 6 * SEC)]],
  'harm sweep': [6, 120, [P(0, 'timbre', 500), M(0, 0x90, 48, 127), ...sweep('harm', 0, 1000, 6 * SEC)]],
  'timbre sweep': [6, 120, [M(0, 0x90, 45, 127), ...sweep('timbre', 0, 1000, 6 * SEC)]],
  'resonant cutoff sweep': [6, 120, [P(0, 'reso', 1000), P(0, 'morph', 330), M(0, 0x90, 36, 127), ...sweep('cutoff', 20, 20000, 6 * SEC)]],
  'all seeds': [8, 120, [P(0, 'drone', 1), ...Array.from({ length: 32 }, (_, i) => P(i * 375, 'seed', i))]],
};
function fuzz(seed) {
  let x = seed; const r = n => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) % n; };
  const ev = [], ids = Object.keys(ID), blocks = 6 * SEC;
  for (let b = 0; b < blocks; b += 1 + r(60)) {
    const c = r(10);
    if (c < 5) { const id = ids[r(ids.length)], d = PARAMS[id]; ev.push(P(b, id, d.min + r(d.max - d.min + 1))); }
    else if (c < 7) ev.push(M(b, 0x90, r(128), 1 + r(127)));
    else if (c < 8) ev.push(M(b, 0x80, r(128), 0));
    else if (c < 9) ev.push(M(b, 0xe0, r(128), r(128)));
    else ev.push(M(b, 0xb0, [64, 64, 64, 64, 120, 121, 123][r(7)], r(128)));
  }
  return [6, 40 + r(200), ev];
}
for (let i = 1; i <= 40; i++) scenarios[`fuzz ${i}`] = fuzz(i * 7919);

const dir = mkdtempSync(join(tmpdir(), 'cluster-'));
let failed = 0, samples = 0, jsMs = 0;
try {
  const bin = join(dir, 'reference'), v = join(cobalt, 'vendor/mutable');
  execFileSync('clang++', ['-std=c++14', '-O2', '-ffp-contract=off', '-w', '-DTEST', '-I' + join(cobalt, 'src'), '-I' + v,
    join(here, 'reference.cc'), join(v, 'stmlib/dsp/units.cc'), join(v, 'stmlib/utils/random.cc'), join(v, 'plaits/resources.cc'),
    join(v, 'plaits/dsp/engine/virtual_analog_engine.cc'), '-o', bin], { stdio: 'inherit' });
  for (const [name, [seconds, bpm, events]] of Object.entries(scenarios)) {
    events.sort((a, b) => a.block - b.block);
    const blocks = seconds * SEC;
    const script = events.map(e => e.k === 'P' ? `P ${e.block} ${ID[e.id]} ${e.value}` : `M ${e.block} ${e.m.join(' ')}`).join('\n') + `\nE ${blocks} ${bpm}\n`;
    const raw = execFileSync(bin, { input: script, maxBuffer: 1 << 28 });
    const ref = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const voice = new ClusterVoice(); voice.set('bpm', bpm);
    const got = new Float32Array(blocks * 32);
    const t0 = performance.now();
    for (let b = 0, at = 0; b < blocks; b++) {
      for (; at < events.length && events[at].block === b; at++) {
        const e = events[at];
        e.k === 'P' ? voice.set(e.id, e.value) : voice.midi(...e.m);
      }
      got.set(voice.render(), b * 32);
    }
    jsMs += performance.now() - t0;
    let bad = -1, peak = 0, worst = 0;
    if (ref.length !== got.length) bad = 0;
    for (let i = 0; i < got.length; i++) {
      peak = Math.max(peak, Math.abs(got[i]));
      if (ref[i] !== got[i]) { if (bad < 0) bad = i; worst = Math.max(worst, Math.abs(ref[i] - got[i])); }
    }
    samples += got.length;
    const silent = peak === 0;
    if (bad >= 0 || silent) { failed++; console.log(`FAIL ${name}: ${silent ? 'silent' : `first difference at ${bad}, max ${worst}`}`); }
    else if (!name.startsWith('fuzz')) console.log(`ok   ${name} (peak ${peak.toFixed(3)})`);
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
const n = Object.keys(scenarios).length;
console.log(`${n - failed}/${n} scenarios bit-identical, ${(samples / 48000).toFixed(0)} s of audio; JS uses ${(jsMs / (samples / 48) * 100).toFixed(2)}% of real time`);
process.exit(failed ? 1 : 0);
