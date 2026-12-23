// Exports audio with the same voice and sequencer that play live, faster than real time.
import { ClusterVoice, BLOCK } from "./voice.js";
import { Effects, anyEffect, isStereo, ringing } from "./effects.js";
import { Sequencer } from "./sequencer.js";
import { NOTE_NAMES, midiNote, topDegree } from "./melody.js";
import { peak, rate, safeName, wav } from "./wav.js";
import { zip } from "./zip.js";

export const LETTERS = "ABCD";
const SILENT = 1 / 32768;
/** The longest an export rings out, in seconds. */
export const tailLength = (params) => Math.min(30, Math.max(3, Math.ceil(ringing(params, 7))));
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
/** The effects at the settings of `params`, or without them ones that change nothing. */
export function newEffects(params) {
  const effects = new Effects();
  for (const id in params) effects.set(id, params[id]);
  effects.bpm = params.bpm ?? 120;
  return effects;
}
export function trim(channels, least, fade = 96) {
  let end = channels[0].length;
  while (end > least && channels.every((x) => Math.abs(x[end - 1]) < 1e-5)) end--;
  return channels.map((x) => {
    const out = x.slice(0, Math.min(end + fade, x.length)), last = Math.min(fade, out.length >> 1);
    // Only a sound cut off by the time limit is still audible here.
    for (let j = 0; j < last; j++) out[out.length - 1 - j] *= j / last;
    return out;
  });
}
const toMono = ([left, right]) => (right ? left.map((v, i) => (v + right[i]) / 2) : left);
/** Settings that suit a mono file: ping-pong would lose half its level. */
const forMono = (params) => ({ ...params, delayPing: 0 });

/** How alike the sound is just before two points, from -1 to 1. */
export function likeness(x, a, b, size, stride) {
  let ab = 0, aa = 0, bb = 0;
  for (let i = 1; i <= size; i += stride) {
    ab += x[a - i] * x[b - i]; aa += x[a - i] ** 2; bb += x[b - i] ** 2;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}
/** How much louder a blend of two sounds is than each of them, for parts a and b. */
export const blendLevel = (a, b, like) => Math.sqrt(a * a + b * b + 2 * a * b * Math.max(0, like));

/** Renders patterns one after another. Returns one channel, or two if `stereo` is wanted and the effects need it. */
export async function bounce(params, patterns, { swing = 0, tail = false, stereo = true, progress = () => {} } = {}) {
  if (!stereo) params = forMono(params);
  const steps = patterns.flat(), length = steps.length * stepFrames(params.bpm), frames = Math.round(length);
  // A loop first plays the pattern that comes before its start, so ringing notes carry over.
  // It starts just late enough for the loop itself to begin exactly on a block.
  // With effects it plays from the top as often as they need to build up.
  const settle = (Math.min(60, ringing(params, 5)) * rate) / stepFrames(params.bpm), TAIL = tailLength(params) * rate;
  const before = tail ? [] : settle ? Array(Math.ceil(settle / steps.length)).fill(steps).flat() : patterns.at(-1), lead = before.length * stepFrames(params.bpm);
  const start = Math.ceil(lead / BLOCK) * BLOCK, total = start + frames + (tail ? TAIL : 0);
  const voice = newVoice(params), sequencer = new Sequencer(voice);
  sequencer.setPattern([...before, ...steps, ...Array(tail ? Math.ceil(TAIL / stepFrames(params.bpm)) + 1 : 1).fill(null)], swing);
  sequencer.play();
  sequencer.wait = start - lead;
  const audio = new Float32Array(Math.ceil(total / BLOCK) * BLOCK), effects = newEffects(params);
  const wet = anyEffect(params) ? Array.from({ length: isStereo(params) ? 2 : 1 }, () => new Float32Array(audio.length)) : [];
  let rested = performance.now();
  for (let at = 0; at < audio.length; at += BLOCK) {
    sequencer.tick();
    voice.render();
    effects.split(voice.out);
    audio.set(voice.out, at);
    wet[0]?.set(effects.left, at);
    wet[1]?.set(effects.right, at);
    if (at % 9600 === 0 && performance.now() - rested > 40) {
      progress(at / total);
      await pause();
      rested = performance.now();
    }
  }
  const finish = (channels) => (stereo || !channels[1] ? channels : [toMono(channels)]);
  if (tail) {
    for (const x of wet) for (let i = 0; i < x.length; i++) x[i] += audio[i];
    return finish(trim(wet.length ? wet : [audio], frames, wet.length ? rate / 4 : 96));
  }
  const loop = audio.slice(start, start + frames);
  // The sound never repeats exactly. Bend the last 64 frames to meet the first one.
  const jump = loop[0] - loop.at(-1);
  for (let j = 0; j < 64; j++) loop[loop.length - 1 - j] += jump * (0.5 + 0.5 * Math.cos((Math.PI * j) / 64));
  if (!wet.length) return [loop];
  // A wash has no beat to hide a seam in, so its end blends into what came before the start.
  const fade = Math.min(rate / 10, frames, start);
  return finish(wet.map((x) => {
    const out = loop.slice(), like = likeness(x, start, start + frames, fade, 4);
    for (let i = 0; i < frames; i++) {
      const u = Math.max(0, (i - frames + fade + 1) / fade), into = 0.5 - 0.5 * Math.cos(Math.PI * u);
      out[i] += u ? ((1 - into) * x[start + i] + into * x[start - frames + i]) / blendLevel(1 - into, into, like) : x[start + i];
    }
    return out;
  }));
}

const wavName = (project, slots, bpm, tail) =>
  `${safeName(project.title)}-${slots.map((i) => LETTERS[i]).join("")}-${bpm}bpm-${tail ? "Tail" : "Loop"}.wav`;

export async function patternWav(project, scale, { slots, bits = 16, tail = false, stereo = true, normalize = true, bpm = project.params.bpm, progress } = {}) {
  const { params, song } = project;
  const audio = await bounce({ ...params, bpm }, slots.map((i) => playable(song.slots[i].steps, song, scale)), { swing: song.swing, tail, stereo, progress });
  const top = peak(audio);
  if (top < SILENT) throw new Error("The export is silent. Check the steps, Gain, Cutoff and Mix.");
  return {
    data: wav(audio, bits, levelTo(top, normalize)),
    filename: wavName(project, slots, bpm, tail),
    duration: audio[0].length / rate,
    stereo: audio.length > 1,
    loop: !tail,
  };
}

/** One file per pattern, in a ZIP. Each is rendered on its own, so each one loops by itself. */
export async function patternWavs(project, scale, { slots, bits = 16, tail = false, stereo = true, normalize = true, bpm = project.params.bpm, progress = () => {} }) {
  const { song } = project, title = safeName(project.title), params = { ...project.params, bpm };
  const takes = [], skipped = [], files = {};
  for (const [i, slot] of slots.entries()) {
    const audio = await bounce(params, [playable(song.slots[slot].steps, song, scale)], { swing: song.swing, tail, stereo, progress: (part) => progress((i + part) / slots.length) });
    if (peak(audio) < SILENT) skipped.push(LETTERS[slot]);
    else takes.push({ slot, audio });
  }
  if (!takes.length) throw new Error("The export is silent. Check the steps, Gain, Cutoff and Mix.");
  // One gain for all of them, so the patterns keep their balance.
  const top = Math.max(...takes.map(({ audio }) => peak(audio))), gain = levelTo(top, normalize);
  for (const { slot, audio } of takes) files[`${title}/${wavName(project, [slot], bpm, tail)}`] = wav(audio, bits, gain);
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

/** How long a released note sounds, in seconds, with its tail if the effects are included. */
export const releaseLength = (params, wet) => Math.max((params.release + 50) / 1000, wet ? Math.min(30, ringing(params, 7)) : 0);

/** Plays one note for a number of blocks and returns its channels: two only with stereo effects. */
export function play(params, { note, locks, velocity = 100, held, release, wet = false, stereo = false }) {
  if (!stereo) params = forMono(params);
  const voice = newVoice({ ...params, drone: 0, ...locks }), effects = newEffects(wet ? params : {});
  const blocks = held + Math.ceil((release * rate) / BLOCK);
  const channels = Array.from({ length: wet && isStereo(params) ? 2 : 1 }, () => new Float32Array(blocks * BLOCK));
  voice.midi(0x90, note, velocity);
  for (let b = 0; b < blocks; b++) {
    if (b === held) voice.midi(0x80, note, 0);
    voice.render();
    effects.process(voice.out);
    channels[0].set(effects.left, b * BLOCK);
    channels[1]?.set(effects.right, b * BLOCK);
  }
  return stereo ? channels : [toMono(channels)];
}

/** One note, held for a number of steps and then released until it is silent. */
export function shot(params, item, hold, { wet = false, stereo = false } = {}) {
  const held = Math.max(1, Math.round((hold * stepFrames(params.bpm)) / BLOCK));
  return trim(play(params, { ...item, held, release: releaseLength(params, wet), wet, stereo }), 96, wet ? rate / 4 : 96);
}

export async function samplePack(project, scale, { slots, notes, locks, wet = false, stereo = true, hold = 4, normalize = true, bits = 16, bpm = project.params.bpm, progress = () => {} }) {
  const items = inventory(project, scale, { slots, notes, locks }), files = {}, skipped = [];
  const title = safeName(project.title), params = { ...project.params, bpm };
  for (const [i, item] of items.entries()) {
    progress(i / items.length);
    await pause();
    const label = [String(i + 1).padStart(2, "0"), NOTE_NAMES[item.note % 12] + (Math.floor(item.note / 12) - 1), item.at].filter(Boolean).join("-");
    const audio = shot(params, item, hold, { wet, stereo }), top = peak(audio);
    if (top < SILENT) skipped.push(label);
    else files[`${title}/${label}-${title}.wav`] = wav(audio, bits, levelTo(top, normalize));
  }
  const count = Object.keys(files).length;
  if (!count) throw new Error("Every note is silent. Check Gain, Cutoff and Mix.");
  return { data: zip(files), filename: `${title}-Notes-${bits}bit.zip`, count, skipped };
}
