![Cluster: melodic wavetable synth for the browser](docs/banner.png)

# Cluster

Cluster is a melodic synth and sequencer that runs in your browser. Generate a melody in any key and scale, shape its sound, smear it with spectral effects, then export the result as loops, note samples or a Tonverk instrument. The voice is a port of the Cluster synth from Cobalt, a mod for the 1010music bluebox.

**Version 0.2** · [Quick start](#quick-start) · [Features](#features) · [Guide](docs/GUIDE.md) · [Development](#development) · [Credits and license](#credits-and-license)

![The Cluster sequencer and voice, playing a pattern](docs/screenshot.png)

## Quick start

1. With Node 22.12+ or 24 installed, start the app:

   ```bash
   git clone https://github.com/sbsmnt/cluster-synth.git
   cd cluster-synth
   npm ci
   npm run dev
   ```

2. Open <http://localhost:8123> in a current desktop browser.
3. Turn your volume down, then press **Play** to hear the first pattern.
4. Choose a **Style** and press **Generate** for a new melody. Click the grid to add or remove notes.

| Control                  | Action                         |
| ------------------------ | ------------------------------ |
| `Space`                  | Play or stop                   |
| `Cmd`/`Ctrl` + `Z`       | Undo, or redo with `Shift`     |
| `A`–`K`                  | Play notes                     |
| `Z` / `X`                | Change the keyboard's octave   |
| Click a cell             | Add or remove a note           |
| Drag a note              | Move it, or copy with `Alt`    |
| Drag a note's right edge | Change its length              |
| `Shift`-click a note     | Accent                         |
| Right-click or hold      | Velocity, repeats and locks    |
| Double-click a knob      | Reset                          |

## Features

**Sequencing**

- Four patterns per project, each 16, 32, 48 or 64 steps long, with swing
- A melody generator that stays in your key and scale, with IDM, Techno, EBM, Industrial, Acid, Electro, Drum & bass, Breakcore and Ambient styles
- Velocity, length, repeats and parameter locks on individual notes
- Key and scale changes that carry every pattern along
- Undo and redo, and copy between patterns

**Sound**

- The Cobalt Cluster voice, with Timbre, Harm, Morph and Seed controls
- A resonant filter, an envelope and two LFOs that can follow the tempo
- A live waveform display, an on-screen keyboard and MIDI note input

**Effects**

- **Flux**, a spectral blur that smears notes into a wash and can hold it
- **Delay**, a tape echo with tempo sync, drive, drift and ping-pong
- **Reverb**, Cobalt's modulated Gazer, from rooms to endless spaces

![The Flux, Delay and Reverb controls](docs/effects.png)

**Export and sync**

- Pattern WAVs that loop exactly, together or as separate files, in 16 or 24-bit
- Sample packs with one WAV per note
- Multi-sampled instruments for the Elektron Tonverk
- Projects saved in the browser, in a folder or as files
- MIDI clock and transport sync, as leader or follower

The [guide](docs/GUIDE.md) covers each of these in detail.

## Browser support

The app needs to be served from localhost or HTTPS. MIDI needs a browser with Web MIDI, which Safari does not have. Saving projects to a folder needs Chrome or Edge.

Clearing site data deletes projects saved in the browser. Use **Export → Save project file** to keep a copy of your work.

## Development

| Command           | Purpose                                                  |
| ----------------- | -------------------------------------------------------- |
| `npm run dev`     | Start the development server                             |
| `npm test`        | Run the melody, timing, effect, project and export tests |
| `npm run build`   | Build static files into `dist`                           |
| `npm run preview` | Serve the build on port 8123                             |
| `npm run compare` | Compare the ports with Cobalt's original code            |

`npm run compare` needs clang and the Cobalt source. Set `COBALT` to its path if it is not in `~/Developer/Bluebox-CFW/cobalt`.

The guide has a [code map](docs/GUIDE.md#code-map) and notes on the [accuracy](docs/GUIDE.md#accuracy) of the ports.

## Credits and license

Cluster is licensed under [GPL-3.0-only](LICENSE), as Cobalt is. Components under other licenses are listed below.

This is an unofficial, independent project. It is not affiliated with or approved by 1010music or Elektron.

<details>
<summary>What comes from Cobalt</summary>

- The Cluster voice, from version 1.3.0 (`b5c9af6`). It matches the original sample for sample in tests. The app uses a mode that also removes clicks between notes.
- Flux, from `spectral_freeze.h`, and Reverb, from `shoegaze.h`.
- The saturation, filters and drift of Delay follow Cobalt's Tape mode. The delay itself is new.

None of it has been compared with a recording from a bluebox.

</details>

| Component                                                                          | Use                                     | License                                      |
| ---------------------------------------------------------------------------------- | --------------------------------------- | -------------------------------------------- |
| Mutable Instruments stmlib and Plaits                                              | Pitch and sine tables, pitch conversion | [MIT](MUTABLE-INSTRUMENTS-LICENSE)           |
| Eira UI                                                                            | Interface components, tokens and motion | [MIT](EIRA-LICENSE)                          |
| [Wipeout HD Fury](https://fontstruct.com/fontstructions/show/208353) by floor-3013 | Logo and banner                         | [CC BY-SA 3.0](WIPEOUT-FONT-NOTICE.md)       |
| Space Grotesk                                                                      | Interface text                          | [OFL 1.1](Space-Grotesk-LICENSE)             |
| IBM Plex Mono                                                                      | Numeric readouts                        | [OFL 1.1](IBM-Plex-LICENSE)                  |
