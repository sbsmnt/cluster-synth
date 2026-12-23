// Exports audio with the same voice and sequencer that play live, faster than real time.
import { ClusterVoice, BLOCK } from "./voice.js";
import { Sequencer } from "./sequencer.js";
import { NOTE_NAMES, midiNote, topDegree } from "./melody.js";
import { peak, rate, safeName, wav } from "./wav.js";
import { zip } from "./zip.js";

export const LETTERS = "ABCD";
const SILENT = 1 / 32768, TAIL = 3 * rate;
export const stepFrames = (bpm) => (rate * 15) / bpm;
/** Raises (or lowers) the peak to -1 dBFS, or keeps the live level and only prevents clipping. */
export const levelTo = (top, normalize) => (normalize ? 10 ** (-1 / 20) / top : Math.min(1, 0.999 / top));
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Steps as the sequencer plays them: scale degrees become MIDI notes. */
export const playable = (steps, { root, octave }, scale) =>
  steps.map((s) => s && { ...s, note: midiNote(root, octave, scale, s.d) });

export function newVoice(params) {
  const voice = new ClusterVoice({ soft: true });
  for (const id in params) voice.set(id, params[id]);
  return voice;
}
function trim(audio, least) {
  let end = audio.length;
  while (end > least && Math.abs(audio[end - 1]) < 1e-5) end--;
  const out = audio.slice(0, Math.min(end + 96, audio.length));
  // Only a sound cut off by the time limit is still audible here.
  for (let j = 0; j < 96; j++) out[out.length - 1 - j] *= j / 96;
  return out;
}

/** Renders patterns one after another as one mono file. */
export async function bounce(params, patterns, { swing = 0, tail = false, progress = () => {} } = {}) {
  const steps = patterns.flat(), length = steps.length * stepFrames(params.bpm), frames = Math.round(length);
  // A loop first plays the pattern that comes before its start, so ringing notes carry over.
  // It starts just late enough for the loop itself to begin exactly on a block.
  const before = tail ? [] : patterns.at(-1), lead = before.length * stepFrames(params.bpm);
  const start = Math.ceil(lead / BLOCK) * BLOCK, total = start + frames + (tail ? TAIL : 0);
  const voice = newVoice(params), sequencer = new Sequencer(voice);
  sequencer.setPattern([...before, ...steps, ...Array(tail ? Math.ceil(TAIL / stepFrames(params.bpm)) + 1 : 1).fill(null)], swing);
  sequencer.play();
  sequencer.wait = start - lead;
  const audio = new Float32Array(Math.ceil(total / BLOCK) * BLOCK);
  let rested = performance.now();
  for (let at = 0; at < audio.length; at += BLOCK) {
    sequencer.tick();
    voice.render();
    audio.set(voice.out, at);
    if (at % 9600 === 0 && performance.now() - rested > 40) {
      progress(at / total);
      await pause();
      rested = performance.now();
    }
  }
  if (tail) return trim(audio, frames);
  const loop = audio.slice(start, start + frames);
  // The sound never repeats exactly. Bend the last 64 frames to meet the first one.
  const jump = loop[0] - loop.at(-1);
  for (let j = 0; j < 64; j++) loop[loop.length - 1 - j] += jump * (0.5 + 0.5 * Math.cos((Math.PI * j) / 64));
  return loop;
}

const wavName = (project, slots, bpm, tail) =>
  `${safeName(project.title)}-${slots.map((i) => LETTERS[i]).join("")}-${bpm}bpm-${tail ? "Tail" : "Loop"}.wav`;

export async function patternWav(project, scale, { slots, bits = 16, tail = false, normalize = true, bpm = project.params.bpm, progress } = {}) {
  const { params, song } = project;
  const audio = await bounce({ ...params, bpm }, slots.map((i) => playable(song.slots[i].steps, song, scale)), { swing: song.swing, tail, progress });
  const top = peak([audio]);
  if (top < SILENT) throw new Error("The export is silent. Check the steps, Gain and Cutoff.");
  return {
    data: wav([audio], bits, levelTo(top, normalize)),
    filename: wavName(project, slots, bpm, tail),
    duration: audio.length / rate,
    loop: !tail,
  };
}

/** One file per pattern, in a ZIP. Each is rendered on its own, so each one loops by itself. */
export async function patternWavs(project, scale, { slots, bits = 16, tail = false, normalize = true, bpm = project.params.bpm, progress = () => {} }) {
  const { song } = project, title = safeName(project.title), params = { ...project.params, bpm };
  const takes = [], skipped = [], files = {};
  for (const [i, slot] of slots.entries()) {
    const audio = await bounce(params, [playable(song.slots[slot].steps, song, scale)], { swing: song.swing, tail, progress: (part) => progress((i + part) / slots.length) });
    if (peak([audio]) < SILENT) skipped.push(LETTERS[slot]);
    else takes.push({ slot, audio });
  }
  if (!takes.length) throw new Error("The export is silent. Check the steps, Gain and Cutoff.");
  // One gain for all of them, so the patterns keep their balance.
  const top = Math.max(...takes.map(({ audio }) => peak([audio]))), gain = levelTo(top, normalize);
  for (const { slot, audio } of takes) files[`${title}/${wavName(project, [slot], bpm, tail)}`] = wav([audio], bits, gain);
  return { data: zip(files), filename: `${title}-Patterns-${bpm}bpm-${tail ? "Tail" : "Loop"}.zip`, count: takes.length, skipped };
}

/** The notes a sample pack holds, plus one entry for each distinct set of locks. */
export function inventory(project, scale, { slots, notes = "used", locks = false }) {
  const { song, params } = project, used = new Set(), variants = [], seen = new Set();
  for (const slot of slots)
    song.slots[slot].steps.forEach((s, i) => {
      if (!s) return;
      const note = midiNote(song.root, song.octave, scale, s.d);
      const changed = Object.entries(s.locks ?? {}).filter(([id, v]) => params[id] !== v).sort();
      const key = note + JSON.stringify(changed);
      if (!changed.length) used.add(note);
      else if (!seen.has(key)) {
        seen.add(key);
        variants.push({ note, locks: Object.fromEntries(changed), at: LETTERS[slot] + String(i + 1).padStart(2, "0") });
      }
    });
  const plain = notes === "scale"
    ? Array.from({ length: topDegree(scale) + 1 }, (_, d) => midiNote(song.root, song.octave, scale, d)) : [...used];
  return [...plain.map((note) => ({ note })), ...(locks ? variants : [])].sort((a, b) => a.note - b.note);
}

/** One note, held for a number of steps and then released until it is silent. */
export function shot(params, { note, locks }, hold) {
  const voice = newVoice({ ...params, drone: 0, ...locks });
  const held = Math.max(1, Math.round((hold * stepFrames(params.bpm)) / BLOCK));
  const blocks = held + Math.ceil(((params.release + 50) * rate) / 1000 / BLOCK);
  const audio = new Float32Array(blocks * BLOCK);
  voice.midi(0x90, note, 100);
  for (let b = 0; b < blocks; b++) {
    if (b === held) voice.midi(0x80, note, 0);
    voice.render();
    audio.set(voice.out, b * BLOCK);
  }
  return trim(audio, 96);
}

export async function samplePack(project, scale, { slots, notes, locks, hold = 4, normalize = true, bits = 16, bpm = project.params.bpm, progress = () => {} }) {
  const items = inventory(project, scale, { slots, notes, locks }), files = {}, skipped = [];
  const title = safeName(project.title), params = { ...project.params, bpm };
  for (const [i, item] of items.entries()) {
    progress(i / items.length);
    await pause();
    const label = [String(i + 1).padStart(2, "0"), NOTE_NAMES[item.note % 12] + (Math.floor(item.note / 12) - 1), item.at].filter(Boolean).join("-");
    const audio = shot(params, item, hold), top = peak([audio]);
    if (top < SILENT) skipped.push(label);
    else files[`${title}/${label}-${title}.wav`] = wav([audio], bits, levelTo(top, normalize));
  }
  const count = Object.keys(files).length;
  if (!count) throw new Error("Every note is silent. Check Gain and Cutoff.");
  return { data: zip(files), filename: `${title}-Notes-${bits}bit.zip`, count, skipped };
}
