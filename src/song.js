// The saved state: sound parameters, four patterns with their key, and generator settings.
import { useCallback, useState } from "react";
import { FX } from "./effects.js";
import { PARAMS } from "./voice.js";
import { LOCKABLE } from "./sequencer.js";
import { SCALES, STYLES, generate, generatorDefaults, topDegree } from "./melody.js";

export const SLOTS = ["A", "B", "C", "D"];
export const LENGTHS = [16, 32, 48, 64];
const KEY = "cluster-web-2";

const ALL = { ...PARAMS, ...FX };
export const defaultParams = () => Object.fromEntries(Object.entries(ALL).map(([id, d]) => [id, d.def]));
const empty = (length) => Array(length).fill(null);

function defaults() {
  const scale = "Natural minor";
  const steps = generate({ ...generatorDefaults, scale: SCALES[scale], length: 32 });
  return {
    title: "Cluster",
    params: defaultParams(),
    song: { slot: 0, root: 9, octave: 2, scale, swing: 0, slots: [{ steps }, ...[1, 2, 3].map(() => ({ steps: empty(16) }))] },
    gen: { ...generatorDefaults, tempo: false },
  };
}

const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const num = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const validStep = (s, top) =>
  s === null ||
  (int(s?.d, 0, top) && int(s.v, 1, 127) && num(s.len, 0.25, 64) && int(s.roll, 1, 4) &&
    (s.locks === undefined || Object.entries(s.locks).every(([id, v]) => LOCKABLE.includes(id) && int(v, PARAMS[id].min, PARAMS[id].max))));

const validSong = (song) =>
  song && Object.hasOwn(SCALES, song.scale) && int(song.root, 0, 11) && int(song.octave, 0, 6) && int(song.slot, 0, 3) &&
  int(song.swing, 0, 60) && song.slots?.length === 4 &&
  song.slots.every((p) => LENGTHS.includes(p?.steps?.length) && p.steps.every((s) => validStep(s, topDegree(SCALES[song.scale]))));

// Takes what is valid from saved data and leaves defaults for the rest.
function restore(saved) {
  const start = defaults();
  if (typeof saved?.title === "string") start.title = saved.title.slice(0, 40);
  for (const [id, d] of Object.entries(ALL)) if (int(saved?.params?.[id], d.min, d.max)) start.params[id] = saved.params[id];
  start.params.drone = 0; // never start sounding by itself
  const { song, gen } = saved ?? {};
  if (validSong(song)) start.song = song;
  if (gen && Object.hasOwn(STYLES, gen.style) && ["density", "motion", "variation"].every((k) => int(gen[k], 0, 100)) &&
    int(gen.range, 1, 2) && int(gen.seed, 0, 999999))
    start.gen = { ...start.gen, ...gen, tempo: gen.tempo === true };
  return start;
}
export function load() {
  try {
    // The first version kept only the sound, under another key.
    return restore(JSON.parse(localStorage.getItem(KEY)) ?? { params: JSON.parse(localStorage.getItem("cluster-web")) });
  } catch {
    return defaults();
  }
}

/** Project files: the saved state plus a marker. A damaged one is refused, not patched up. */
export const projectFile = (state) => JSON.stringify({ app: "cluster-web", version: 1, ...state }, null, 1);
export function readProject(text) {
  const data = JSON.parse(text);
  if (data?.app !== "cluster-web" || data.version !== 1 || !data.params || !validSong(data.song)) throw new Error("Not a Cluster project.");
  return restore(data);
}
/** An empty project: four blank patterns and the default sound. */
export function blankProject(title) {
  const start = defaults();
  return { ...start, title, song: { ...start.song, slots: SLOTS.map(() => ({ steps: empty(16) })) } };
}
// The pattern on screen and a held drone are not worth saving, so they do not count.
const content = ({ params, song, gen }) => JSON.stringify([{ ...params, drone: 0 }, { ...song, slot: 0 }, gen]);
export const sameContent = (a, b) => content(a) === content(b);
/** Nothing in it was made by the user. */
export const isUntouched = (project) => [defaults(), blankProject("")].some((p) => sameContent(p, project));
export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage is full or blocked; the page still works.
  }
}

export const withSteps = (song, steps) => ({ ...song, slots: song.slots.with(song.slot, { steps }) });
/** Shortening cuts the end off; lengthening repeats what is there. */
export const resize = (steps, length) => Array.from({ length }, (_, i) => steps[i % steps.length]);

/** The song with undo. Edits that share a tag within a second, or a gesture tag, undo together. */
export function useSong(initial) {
  const [state, set] = useState({ song: initial, past: [], future: [], tag: null, time: 0 });
  const edit = useCallback((update, tag = null, gesture = false) => {
    const time = Date.now();
    set((s) => {
      const song = update(s.song);
      if (song === s.song) return s;
      const same = tag && s.tag === tag && (gesture || time - s.time < 1000);
      return { song, past: same ? s.past : [...s.past.slice(-99), s.song], future: [], tag, time };
    });
  }, []);
  const show = useCallback((slot) => set((s) => ({ ...s, song: { ...s.song, slot }, tag: null })), []);
  const undo = useCallback(() => set((s) => s.past.length
    ? { song: s.past.at(-1), past: s.past.slice(0, -1), future: [s.song, ...s.future], tag: null, time: 0 } : s), []);
  const redo = useCallback(() => set((s) => s.future.length
    ? { song: s.future[0], past: [...s.past, s.song], future: s.future.slice(1), tag: null, time: 0 } : s), []);
  const replace = useCallback((song) => set({ song, past: [], future: [], tag: null, time: 0 }), []);
  return { song: state.song, edit, show, replace, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}
