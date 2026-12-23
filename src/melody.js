// Scales, and a melody generator that writes scale degrees over genre rhythms.
// A step is null or { d, v, len, roll, locks }:
//   d    scale degree, 0 = the root in the chosen octave, up to two octaves
//   v    velocity 1..127
//   len  length in steps
//   roll hits inside the step, 1..4
//   locks { parameter: value } while the note plays

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export const SCALES = {
  "Natural minor": [0, 2, 3, 5, 7, 8, 10],
  "Harmonic minor": [0, 2, 3, 5, 7, 8, 11],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Phrygian: [0, 1, 3, 5, 7, 8, 10],
  "Phrygian dominant": [0, 1, 4, 5, 7, 8, 10],
  Locrian: [0, 1, 3, 5, 6, 8, 10],
  "Hungarian minor": [0, 2, 3, 6, 7, 8, 11],
  Major: [0, 2, 4, 5, 7, 9, 11],
  Lydian: [0, 2, 4, 6, 7, 9, 11],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10],
  "Minor pentatonic": [0, 3, 5, 7, 10],
  "Major pentatonic": [0, 2, 4, 7, 9],
  Blues: [0, 3, 5, 6, 7, 10],
  Hirajoshi: [0, 2, 3, 7, 8],
  "Whole tone": [0, 2, 4, 6, 8, 10],
  Diminished: [0, 1, 3, 4, 6, 7, 9, 10],
  Chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export const OCTAVES = 2; // the grid's height
export const topDegree = (scale) => scale.length * OCTAVES;
export const semitones = (scale, d) => 12 * Math.floor(d / scale.length) + scale[d % scale.length];
/** MIDI note of a degree. Octave 3 starts at MIDI 48, as on the keyboard. */
export const midiNote = (root, octave, scale, d) => 12 * (octave + 1) + root + semitones(scale, d);
export const noteName = (midi) => NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);

/** Moves steps to the nearest notes of another scale, so a melody keeps its shape. */
export function remap(steps, from, to) {
  return steps.map((step) => {
    if (!step) return step;
    const target = semitones(from, step.d);
    let best = 0;
    for (let d = 1; d <= topDegree(to); d++)
      if (Math.abs(semitones(to, d) - target) < Math.abs(semitones(to, best) - target)) best = d;
    return { ...step, d: best };
  });
}

// Rhythm lines use Rytvek's notation: X main accent, x supporting note, + optional ghost.
//   hold    chance a note lasts until the next one; the rest last `gate` steps
//   repeat  chance of staying on the same note       leap  chance of a jump
//   gravity chance an accent lands on a chord tone    octave chance of an octave flip
export const STYLES = {
  IDM: {
    bpm: 132, text: "Fractured phrases, wide leaps and rolls",
    lines: ["X..x.+x..X+.x..+", "X.+..x.xX..+.x+.", "x..X..+x.+X..x.x", "X.x+..X..x.+x.X."],
    hold: 0.35, gate: 0.5, repeat: 0.12, leap: 0.45, gravity: 0.35, octave: 0.12, roll: 0.2,
  },
  Techno: {
    bpm: 134, text: "Hypnotic offbeat figure on few notes",
    lines: ["..X.+.X...X.+.x.", "X..x..x.X..x..x.", ".+X..+X..+X..xX.", "X.+x..X.+.x.X..+"],
    hold: 0.1, gate: 0.5, repeat: 0.55, leap: 0.12, gravity: 0.7, octave: 0.06, roll: 0.02,
  },
  EBM: {
    bpm: 122, text: "Driving sixteenth bass with octave jumps",
    lines: ["X.xxX.xxX.xxX.xx", "X.xxX.x+X.xxXxx+", "XxX.xxX.XxX.xxx+", "X.x.XxxxX.x.Xxx+"],
    hold: 0, gate: 0.5, repeat: 0.6, leap: 0.1, gravity: 0.75, octave: 0.22, roll: 0,
  },
  Industrial: {
    bpm: 112, text: "Heavy, sparse and uneven, close intervals",
    lines: ["X..X..x...X..x.+", "X...x.X...+.X.xx", "X.....x.X..X..+.", "XX..+...X..x..X."],
    hold: 0.4, gate: 0.75, repeat: 0.4, leap: 0.15, gravity: 0.5, octave: 0.08, roll: 0.1,
  },
  Acid: {
    bpm: 128, text: "Busy line with octave flips and long notes",
    lines: ["X.xxx.X.xxX.x.xx", "Xx.xX.xx.xX.xxx.", "X.x.XxxX.x.xX.xx", "xX.xx.XxX.xx+Xx."],
    hold: 0.3, gate: 0.5, repeat: 0.3, leap: 0.22, gravity: 0.5, octave: 0.25, roll: 0.03,
  },
  Electro: {
    bpm: 126, text: "Syncopated, funky bass figures",
    lines: ["X..X..X.x.+X..x.", "X.x..X..X..x.X.+", "X..x+.X..xX...x+", "X...X.x+..X.x.X."],
    hold: 0.15, gate: 0.5, repeat: 0.35, leap: 0.25, gravity: 0.6, octave: 0.16, roll: 0.04,
  },
  "Drum & bass": {
    bpm: 174, text: "Long sub notes with quick answers",
    lines: ["X.....x...X..+..", "X..+......X..x.+", "X.......x..X..+.", "X.....X..x....x+"],
    hold: 0.75, gate: 1.5, repeat: 0.25, leap: 0.2, gravity: 0.65, octave: 0.06, roll: 0.03,
  },
  Breakcore: {
    bpm: 190, text: "Rapid runs, bursts and sudden jumps",
    lines: ["X.xxX+xx.xX.xxxx", "XxxxX..xX.xx+xXx", "X..xxxX.x.XxxX.x", "xxX.xxX.xxX.XxXx"],
    hold: 0.1, gate: 0.5, repeat: 0.1, leap: 0.4, gravity: 0.3, octave: 0.15, roll: 0.28,
  },
  Ambient: {
    bpm: 84, text: "Slow held notes that drift by step",
    lines: ["X.......x.......", "X.....x.....+...", "X...........x...", "X.......+...x..."],
    hold: 1, gate: 4, repeat: 0.08, leap: 0.22, gravity: 0.45, octave: 0.05, roll: 0,
  },
};

/** Mulberry32: neighbouring seeds give unrelated melodies. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Degrees of the root, the third and the fifth, or the nearest the scale has. */
export function chordTones(scale) {
  const near = (targets) => {
    for (const t of targets) if (scale.includes(t)) return scale.indexOf(t);
    return 0;
  };
  return [...new Set([0, near([3, 4, 2, 5]), near([7, 6, 8])])];
}

export const generatorDefaults = { style: "Acid", density: 60, motion: 45, variation: 35, range: 1, seed: 303 };

/** Writes `length` steps. The same options always give the same melody. */
export function generate({ style, scale, length, density, motion, variation, range, seed }) {
  const s = STYLES[style], rng = random(seed), n = scale.length, top = n * range;
  const move = motion / 100, vary = variation / 100;
  const chord = chordTones(scale);
  const anchors = [];
  for (let o = 0; o <= range; o++) for (const c of chord) if (o * n + c <= top) anchors.push(o * n + c);
  const chance = (p) => rng() < p;
  const pick = (list) => list[Math.floor(rng() * list.length)];
  // Turns back at the edges instead of sticking to them.
  const fold = (d) => {
    while (d < 0 || d > top) d = d < 0 ? -d : 2 * top - d;
    return d;
  };
  const line = pick(s.lines);
  // The same odds as Rytvek's beat generator.
  const plays = (c) =>
    c === "X" || chance(c === "x" ? 0.45 + density * 0.008 : c === "+" ? density * 0.009 : density * 0.0012);
  const velocity = (c) => Math.round(c === "X" ? 112 + rng() * 12 : c === "x" ? 84 + rng() * 16 : 56 + rng() * 18);

  function next(d, accent) {
    if (chance(s.repeat * (1.3 - 0.9 * move))) return d;
    if (accent && chance(s.gravity)) {
      const others = anchors.filter((a) => a !== d).sort((a, b) => Math.abs(a - d) - Math.abs(b - d));
      return others[Math.floor(rng() * Math.min(others.length, 2 + Math.round(move * 3)))];
    }
    const sign = chance(0.5) ? 1 : -1;
    if (chance(s.octave)) return d + sign * n;
    if (chance(s.leap * (0.4 + 1.6 * move))) return d + sign * (3 + Math.floor(rng() * Math.max(1, n - 3)));
    return d + sign * (chance(0.7) ? 1 : 2);
  }

  function phrase() {
    let d = 0, first = true;
    return Array.from(line, (c) => {
      if (!plays(c)) return null;
      d = first ? 0 : fold(next(d, c === "X"));
      first = false;
      return { d, v: velocity(c), roll: chance(s.roll) ? pick([2, 2, 3, 4]) : 1 };
    });
  }
  // A walk can stall on a note or two, so draw again until it has enough different ones.
  let motif;
  for (let tries = 0; tries < 24; tries++) {
    motif = phrase();
    const notes = motif.filter(Boolean);
    if (new Set(notes.map((x) => x.d)).size >= Math.min(notes.length, 3 + Math.round(move * 2))) break;
  }

  // Later bars repeat the motif with changes: more at the end of each phrase, and
  // sometimes the third bar moves the whole figure to another chord tone.
  const out = [];
  for (let b = 0; b * 16 < length; b++) {
    const amount = b === 0 ? 0 : vary * [0.35, 0.6, 0.45, 1][b % 4];
    const shift = b % 4 === 2 && chance(vary * 1.2) ? pick(chord.slice(1).length ? chord.slice(1) : [1]) : 0;
    motif.forEach((note, i) => {
      let step = note && { ...note, d: fold(note.d + shift) };
      if (chance(amount * 0.7)) {
        if (!step) step = chance(density / 250) ? { d: fold(pick(anchors)), v: velocity("+"), roll: 1 } : null;
        else if (line[i] !== "X" && chance(0.25)) step = null;
        else step = { ...step, d: fold(next(step.d, line[i] === "X")) };
      }
      out.push(step);
    });
  }
  out.length = length;

  // Lead back to the root: the last note of a longer phrase sits next to it.
  if (length > 16) {
    const last = out.findLastIndex(Boolean);
    if (last > 0 && chance(0.6)) out[last] = { ...out[last], d: fold(pick([1, n - 1])) };
  }

  let gap = length;
  const starts = out.map((step, i) => (step ? i : -1)).filter((i) => i >= 0);
  starts.forEach((i, k) => {
    gap = (starts[k + 1] ?? length) - i;
    out[i].len = Math.min(gap, chance(s.hold) ? Math.min(gap, 16) : s.gate);
  });
  return out;
}
