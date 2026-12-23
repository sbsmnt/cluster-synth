# Cluster guide

Everything the app does, in detail. For an overview and installation, see the [README](../README.md).

- [Sequencer](#sequencer)
- [Voice](#voice)
- [Effects](#effects)
- [Projects](#projects)
- [Export](#export)
- [MIDI clock](#midi-clock)
- [Appearance](#appearance)
- [Code map](#code-map)
- [Accuracy](#accuracy)

## Sequencer

- Four patterns of 16 to 64 steps, with swing, undo and copy between patterns.
- The generator writes over genre rhythms (IDM, Techno, EBM, Industrial, Acid, Electro,
  Drum & bass, Breakcore, Ambient) in the chosen key and scale. Until you edit the result,
  changing Style, Density, Motion, Variation or Range reshapes the same idea. **Generate** starts a new one.
  The info button beside each setting explains it.
- Notes are stored as scale degrees. Changing key transposes; changing scale moves every
  pattern to the nearest notes of the new scale.
- Each note has velocity, length, repeats and locks for Timbre, Harm, Morph and Cutoff.
- Harm right of centre stacks natural minor intervals on every note, so it can add
  tones outside the chosen scale. That is how the original engine works.

## Voice

- **Timbre** is clean in the middle, adds phase modulation to the left and cross-modulation to the right.
- **Harm** detunes the oscillators to the left and stacks them in intervals to the right, from seconds to fifths.
- **Morph** moves through the waves, and **Seed** picks another variation of the sound.
- One envelope and two LFOs can each move Timbre, Harm, Morph or Cutoff. The LFOs run free or in sync with the tempo.
- **Drone** beside the keyboard keeps the voice sounding.
- Drag a knob to turn it, or double-click it to reset it.

## Effects

![The Flux, Delay and Reverb controls](effects.png)

**Flux** is Cobalt's spectral blur, which smears notes into a wash. Blur sets its length, and at full holds it.
Wander drifts and then scatters it, Tone and Level shape it, and Mix (not on the device) balances it with the voice.

**Delay** follows it: a tape echo, free or in sync with the tempo, with the saturation, filters and drift of Cobalt's Tape mode.

**Reverb** comes last: Cobalt's Gazer, with a Decay of its own (1 to 40 s) instead of one tied to Size.

Pattern WAVs include the effects, in stereo when Ping-pong or Reverb is on, unless you turn Stereo off. Sample packs and
Tonverk instruments have a switch for them, off at first. Tonverk instruments are always mono.

## Projects

**Projects** in the header keeps your sessions: four patterns, sound, key, tempo and generator settings.

- **Save** adds a project under its name. If that name exists, the button reads **Update** and replaces it.
- **This browser** keeps projects on this device; clearing site data deletes them. **Folder** keeps them as
  `.cluster.json` files, which needs Chrome or Edge. Other browsers can read a folder but not save to it.
- Before you load a project or start a **New** one, it offers to save unsaved changes. You can also go back
  to the previous session until you dismiss the notice or reload.
- **Open file** loads a single project file, such as one saved from Export.

The session you are working on is always kept in this browser too, saved or not.

## Export

- **Pattern WAV**: one pattern, all that have notes in a row, or a ZIP with a separate file for each.
  48 kHz, 16 or 24-bit, stereo when the effects need it. By default it loops exactly, with ringing notes carried
  over the start. The other option plays once and lets the end ring.
  Normalized to −1 dBFS by default, with one gain for all files; turn it off to keep the live level.
- **Sample pack**: a ZIP with one WAV per note, for the notes in your patterns or the whole scale, and
  optionally one for each different set of locks.
- **Tonverk**: the current sound as a multi-sampled instrument for the Elektron Tonverk. A ZIP with a folder
  holding an `.elmulti` map and one mono WAV every 3, 6 or 12 semitones from C1 to C8. Looped by default; the
  loop starts after Attack and the modulation envelope and holds whole LFO cycles where they fit. Elektron has not
  published the format: this follows instruments known to load, and has not been tried on a device.
- **Project file**: patterns, sound and generator settings. Load it again from Projects.

## MIDI clock

**Connect MIDI**, then choose a direction under **Clock**. It needs Web MIDI, which Safari does not have.

- **Follow** a device: turn on its clock and transport output, then press Play on it. Start, Stop,
  Continue and Song Position work. If the clock stops for 800 ms, playback stops.
- **Send to** a device: turn on its clock and transport input, then press Play here. The clock is timed
  to the sound you hear and stays straight under swing.
- Notes from **Notes in** play the synth in every mode. The page never forwards a clock it receives.

## Appearance

The gear in the header sets the tint, from nine presets or any hue, and the aurora behind the title:
Curtain, Drift, Horizon or Off. It is remembered in this browser and kept out of project files.

## Code map

- `src/voice.js`: the DSP. `src/sequencer.js`: the clock, run inside `src/worklet.js`.
- `src/melody.js`: scales, genre styles and the generator. To add a style, add an entry to `STYLES`.
- `src/sync.js`: MIDI devices and clock. `src/follower.js` reads an incoming clock, as in Rytvek.
- `src/render.js`: WAV and sample pack exports, made with the same voice and sequencer.
- `src/effects.js`: the chain of effects. `src/flux.js` and `src/gazer.js` are ports of Cobalt's `spectral_freeze.h` and
  `shoegaze.h`. `src/delay.js` is new, since Cobalt only extends the bluebox's own delay.
- `src/tonverk.js`: the Tonverk instrument export.
- `src/storage.js`: saved projects, in the browser or a folder. `src/projects.jsx`: their window.
- `src/song.js`: saved state and undo. `src/note-grid.jsx`: the note grid, modelled on Eira's `StepSequencer`.
- `src/components/ui`, `src/lib`, `src/styles/eira.css`: unmodified copies from Eira. The theme is in `src/app.css`.
- `src/tables.js`: generated by `python3 tools/extract_tables.py <cobalt dir>`.

## Accuracy

`voice.js` matches the C++ sample for sample when that is built without fused
multiply-adds, as the test does. The device build does use them, so its rounding
differs slightly: inaudible at clean and moderate Timbre, while at heavy Timbre
settings the oscillator feedback is chaotic and the waveforms drift apart. It
has not been compared with a recording from a bluebox.

The app and its exports use the voice's `soft` mode, which departs from the device to avoid clicks: an
interrupted note fades out completely before the next one starts, 3.3 ms later, changes in loudness are
smoothed, and each note starts at its own Cutoff. The oscillators and the filter are the same. `new ClusterVoice()` without it is the exact port.

`flux.js` follows the C code to about -90 dB. Now and then two spectral peaks are so alike that rounding decides
between them, and the difference briefly reaches about -45 dB. `gazer.js` stays below
-75 dB. `npm run compare` checks both.
