// Multi-sampled instruments for the Elektron Tonverk: a folder with one WAV per sampled note
// and an .elmulti file that maps them to keys. Elektron has not published the format. This
// writes only the fields seen in instruments that load on the device.
import { NOTE_NAMES } from "./melody.js";
import { CYCLES } from "./delay.js";
import { ringing } from "./effects.js";
import { blendLevel, levelTo, likeness, play, releaseLength, trim } from "./render.js";
import { BLOCK } from "./voice.js";
import { peak, rate, safeName, wav } from "./wav.js";
import { zip } from "./zip.js";

const LOW = 24, HIGH = 108; // C1 to C8
const FADE = rate / 4; // how long the end of a loop blends into its start
const GUARD = 256; // frames kept after the loop
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

export const zones = (spacing) => Array.from({ length: Math.floor((HIGH - LOW) / spacing) + 1 }, (_, i) => LOW + i * spacing);

/** Frames in one cycle of the slowest LFO in use, or 0. */
export function lfoCycle(p) {
  const cycle = (amount, dest, sync, mHz) => (amount && dest ? rate / (sync ? (p.bpm / 60) * CYCLES[sync - 1] : mHz / 1000) : 0);
  return Math.max(cycle(p.lfoAmount, p.lfoDest, p.lfoSync, p.lfoRate), cycle(p.lfo2Amount, p.lfo2Dest, p.lfo2Sync, p.lfo2Rate));
}

// Mono, like the instruments this was modelled on.
const hold = (params, note, frames, release, wet) => play(params, { note, velocity: 127, held: Math.ceil(frames / BLOCK), release, wet })[0];

/** Holds a note and makes its sustained part loop. Returns the audio and the loop points. */
export function looped(params, note, seconds, wet = false) {
  // The loop starts after Attack and, if it is used, the modulation envelope.
  const rise = params.attack + (params.envDest && params.envAmount ? params.envAttack + params.envDecay : 0);
  // Effects also need time to build up. 15 seconds keep the files to a sensible size.
  const settle = wet ? Math.min(15, ringing(params, 3)) : 0;
  const start = Math.ceil((rise / 1000 + settle) * rate) + FADE + 480;
  // A whole number of LFO cycles, when one fits.
  const wanted = seconds * rate, cycle = lfoCycle(params);
  const length = cycle && cycle <= wanted ? Math.floor(wanted / cycle) * cycle : wanted;
  const reach = cycle && cycle <= wanted ? Math.min(cycle / 16, rate / 20) : rate / 20;
  const audio = hold(params, note, start + length + reach + GUARD, 0, wet);

  // End where the waves line up best with the start.
  let end = 0, best = -2;
  const from = Math.round(start + length - reach), to = Math.round(start + length + reach);
  for (let at = from; at <= to; at++) {
    const like = likeness(audio, start, at, 4096, 8);
    if (like > best) { best = like; end = at; }
  }
  // Blend the end into what comes before the start, keeping the loudness level.
  const like = likeness(audio, start, end, FADE, 4), out = audio.slice(0, end + GUARD);
  for (let i = 0; i < FADE; i++) {
    const b = 0.5 - 0.5 * Math.cos((Math.PI * (i + 1)) / FADE), a = 1 - b;
    out[end - FADE + i] = (a * audio[end - FADE + i] + b * audio[start - FADE + i]) / blendLevel(a, b, like);
  }
  for (let i = 0; i < GUARD; i++) out[end + i] = audio[start + i];
  return { audio: out, start, end };
}

/** @param items [{ note, file, loop?: { start, end } }] */
export function mapping(name, items) {
  const zone = ({ note, file, loop }) => `[[key-zones]]
pitch = ${note}
key-center = ${note}.0

[[key-zones.velocity-layers]]
velocity = 0.9960785
strategy = 'Forward'

[[key-zones.velocity-layers.sample-slots]]
sample = '${file}'
${loop ? `loop-mode = 'Forward'\nloop-start = ${loop.start}\nloop-end = ${loop.end}\nloop-crossfade = 32` : "loop-mode = 'Off'"}
`;
  return `# ELEKTRON MULTI-SAMPLE MAPPING FORMAT\nversion = 0\nname = '${name}'\n\n${items.map(zone).join("\n")}`;
}

export async function tonverkInstrument(project, { spacing = 3, seconds = 4, loop = true, wet = false, bits = 24, bpm = project.params.bpm, progress = () => {} } = {}) {
  const name = safeName(project.title), params = { ...project.params, bpm }, notes = zones(spacing), takes = [];
  for (const [i, note] of notes.entries()) {
    progress(i / notes.length);
    await pause();
    const take = loop ? looped(params, note, seconds, wet) : { audio: hold(params, note, seconds * rate, releaseLength(params, wet), wet) };
    if (!loop && wet) [take.audio] = trim([take.audio], 96, rate / 4);
    takes.push({ note, ...take, file: `${name}-${String(note).padStart(3, "0")}-${NOTE_NAMES[note % 12]}${Math.floor(note / 12) - 1}.wav` });
  }
  const top = Math.max(...takes.map(({ audio }) => peak([audio])));
  if (top < 1 / 32768) throw new Error("The instrument is silent. Check Gain, Cutoff and Mix.");
  // One gain for every note, so the keyboard keeps its balance.
  const gain = levelTo(top, true), files = {};
  files[`${name}/${name}.elmulti`] = new TextEncoder().encode(mapping(name, takes.map(({ note, file, start, end }) => ({ note, file, loop: loop && { start, end } }))));
  for (const { file, audio } of takes) files[`${name}/${file}`] = wav([audio], bits, gain);
  return { data: zip(files), filename: `${name}-Tonverk.zip`, count: takes.length, skipped: [] };
}
