import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { ClipboardPaste, Copy, Dices, Play, Redo2, RotateCcw, Square, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NumberInput } from "@/components/ui/number-input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Toggle, ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle";
import "@fontsource-variable/space-grotesk/index.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./app.css";
import { Header } from "./appearance.jsx";
import { Audio } from "./audio.js";
import { DESTINATIONS, Explained, ParamKnob, Pick, SHAPES, SYNCS, listed } from "./controls.jsx";
import { Keyboard } from "./keyboard.jsx";
import { NOTE_NAMES, SCALES, STYLES, generate, midiNote, noteName, remap, topDegree } from "./melody.js";
import { ExportDialog } from "./export.jsx";
import { MidiDevices } from "./midi.jsx";
import { ProjectsDialog } from "./projects.jsx";
import { NoteGrid } from "./note-grid.jsx";
import { Scope } from "./scope.jsx";
import { LENGTHS, SLOTS, defaultParams, load, resize, save, useSong, withSteps } from "./song.js";
import { PARAMS } from "./voice.js";
import { StepDetails } from "./step-details.jsx";
import { Sync } from "./sync.js";

const audio = new Audio(), sync = new Sync(audio), saved = load();
const names = (list) => list.map((name) => [name, name]);
const styleRows = Object.entries(STYLES).map(([name, s]) => [name, name, `${s.bpm} BPM. ${s.text}`]);

const HELP = {
  style: ["Sets the rhythm and how the melody tends to move. Notes always come from the chosen key and scale.",
    "Changing any setting here reshapes the last generated melody. Once you edit the notes yourself, only Generate replaces them."],
  density: ["How many notes play. Low keeps mostly the main beats and leaves space. High fills the gaps between them."],
  motion: ["How far the melody travels. Low repeats notes and moves in small steps. High jumps further and repeats less."],
  variation: ["How much later bars differ from the first. At 0% each bar repeats it, apart from a possible change to the last note.",
    "It needs 32 steps or more, since 16 steps are a single bar."],
  range: ["How far above the root note the melody can reach. The Octave setting at the top moves everything up or down."],
  flux: ["Smears the notes into a moving wash, like a reverb made of the sound itself. It covers 150 Hz to 16 kHz, so the bass stays clear.",
    "Blur: how long the smear lasts. At full it holds the current wash and ignores new notes, until you turn it down or switch Flux off.",
    "Wander: first lets the pitch drift, then past the middle (Cloud) scatters the sound.",
    "Tone: darker or brighter. Level: loudness of the wash.",
    "Mix: the voice alone on the left, both in the middle, the wash alone on the right."],
  delay: ["A tape echo. It follows Flux, so it also repeats the wash.",
    "Sync locks the time to the tempo. Choose Free to set it with Time.",
    "Repeats: how many echoes follow. Drive saturates each one, and Low cut and High cut thin or darken each one a little more.",
    "Drift: unsteady tape speed, which bends the pitch. Ping-pong bounces the echoes between left and right.",
    "Mix: only the voice on the left, both in the middle, only the echoes on the right."],
  reverb: ["Cobalt's Gazer reverb, last in the chain. It can be a room or a huge moving space.",
    "Decay: how long it rings. Size: how large the space sounds.",
    "Motion: slow pitch movement in the tail. Fuzz: distorts the sound before it enters the reverb.",
    "Low cut and High cut: keep bass or treble out of it.",
    "Mix: only the voice on the left, both in the middle, only the reverb on the right."],
  tempo: ["When on, choosing a style or pressing Generate also sets the tempo typical of that style. Turn it off to keep your own.",
    "While following a MIDI clock, the clock decides the tempo."],
};

function Amount({ label, help, value, set }) {
  return (
    <div className="amount">
      <Explained name={label} help={help}><span>{label}</span></Explained><output>{value}%</output>
      <Slider aria-label={label} value={[value]} formatValue={(v) => `${v}%`} onValueChange={([v]) => set(v)} />
    </div>
  );
}

function Effect({ name, help, on, set, children }) {
  return (
    <div className="effect" role="group" aria-label={name} data-off={on ? undefined : ""}>
      <Field className="pick check">
        <Explained name={name} help={help}><FieldLabel>{name}</FieldLabel></Explained>
        <Switch checked={!!on} onCheckedChange={(next) => set(next ? 1 : 0)} />
      </Field>
      {children}
    </div>
  );
}

function App() {
  const { status, error, playing } = useSyncExternalStore(audio.subscribe, () => audio.state);
  const { route, tempo, message } = useSyncExternalStore(sync.subscribe, () => sync.state), following = route.startsWith("in:");
  const [params, setParams] = useState(saved.params), [gen, setGen] = useState(saved.gen);
  const { song, edit, show, replace, undo, redo, canUndo, canRedo } = useSong(saved.song);
  const [title, setTitle] = useState(saved.title), [replaced, setReplaced] = useState(null);
  const [page, setPage] = useState(0), [follow, setFollow] = useState(true);
  const [details, setDetails] = useState(null), [copied, setCopied] = useState(null), [midiLit, setMidiLit] = useState([]);
  // The pattern the generator last wrote. While it is untouched, its controls reshape it.
  const fresh = useRef(null);

  const { steps } = song.slots[song.slot], scale = SCALES[song.scale];
  const pages = steps.length / 16, shown = Math.min(page, pages - 1);
  const degreeNames = useMemo(
    () => Array.from({ length: topDegree(scale) + 1 }, (_, d) => noteName(midiNote(song.root, song.octave, scale, d))),
    [scale, song.root, song.octave],
  );
  const set = useCallback((id, value) => setParams((p) => ({ ...p, [id]: value })), []);

  // While following, tempo-synced LFOs run at the tempo of the incoming clock.
  const bpm = tempo ?? params.bpm;
  useEffect(() => audio.setParams({ ...params, bpm }), [params, bpm]);
  useEffect(() => {
    addEventListener("pagehide", audio.stop);
    return () => removeEventListener("pagehide", audio.stop);
  }, []);
  useEffect(() => {
    audio.setPattern(steps.map((s) => s && { ...s, note: midiNote(song.root, song.octave, scale, s.d) }), song.swing);
  }, [steps, song.root, song.octave, song.swing, scale]);
  useEffect(() => {
    const timer = setTimeout(() => save({ title, params, song, gen }), 250);
    return () => clearTimeout(timer);
  }, [title, params, song, gen]);
  useEffect(() => {
    const flush = () => save({ title, params, song, gen });
    addEventListener("pagehide", flush);
    return () => removeEventListener("pagehide", flush);
  }, [title, params, song, gen]);
  // The page follows the playhead until another page is picked.
  useEffect(() => audio.subscribe(() => { if (follow && audio.state.playing && audio.step >= 0) setPage(Math.floor(audio.step / 16)); }), [follow]);
  useEffect(() => {
    const key = (e) => {
      const typing = e.target.closest?.("input");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        (e.shiftKey ? redo : undo)();
      } else if (e.key === " " && !e.repeat && !typing && !e.target.closest?.("[role=listbox],[role=combobox],[role=dialog]") &&
        !(e.target.matches?.(":focus-visible") && e.target.closest("button,[role=switch]"))) {
        e.preventDefault();
        sync.toggle();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [undo, redo]);

  const editSteps = useCallback((update, tag) => edit((s) => {
    const now = s.slots[s.slot].steps, next = update(now);
    return next === now ? s : withSteps(s, next);
  }, tag, !!tag), [edit]);

  function write(options, tag) {
    const next = generate({ ...options, scale, length: steps.length });
    fresh.current = next;
    edit((s) => withSteps(s, next), tag);
  }
  function setOption(change) {
    const next = { ...gen, ...change };
    setGen(next);
    if (fresh.current === steps) write(next, "generator");
    if (next.tempo && (change.style || change.tempo)) set("bpm", STYLES[next.style].bpm);
  }
  function roll() {
    const next = { ...gen, seed: Math.floor(Math.random() * 1000000) };
    setGen(next);
    write(next);
    if (next.tempo) set("bpm", STYLES[next.style].bpm);
  }
  function restore(project) {
    audio.stop();
    fresh.current = null;
    setTitle(project.title);
    setParams(project.params);
    setGen(project.gen);
    replace(project.song);
    setPage(0);
    setDetails(null);
  }
  function openProject(project) {
    setReplaced({ title, params, song, gen });
    restore(project);
  }
  const knobs = (ids, size) => ids.map((id) => <ParamKnob key={id} id={id} params={params} set={set} size={size} />);
  const pick = (id, label, options) => <Pick label={label} value={params[id]} options={listed(options)} onChange={(v) => set(id, +v)} />;
  const detail = details && steps[details.i];

  return (
    <div className="app">
      <Header project={title.trim() || "Untitled project"}>
        <MidiDevices audio={audio} sync={sync} onLit={setMidiLit} />
        <ProjectsDialog project={{ title, params, song, gen }} onTitle={setTitle} onOpen={openProject} />
        <ExportDialog project={{ title, params, song, gen }} bpm={bpm} onTitle={setTitle} />
      </Header>
      {status === "failed" && <p role="alert" className="alert">Audio could not start. {error}</p>}
      {message && <p role="alert" className="alert">{message}</p>}
      {replaced && (
        <p role="status" className="alert opened">
          Now working on {title || "Untitled"}.
          <Button size="sm" variant="outline" onClick={() => { restore(replaced); setReplaced(null); }}>Go back to {replaced.title || "the last one"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setReplaced(null)}>Dismiss</Button>
        </p>
      )}

      <section className="panel transport" aria-label="Transport and key">
        <Button size="lg" className="play" onClick={sync.toggle}>{playing ? <Square /> : <Play />}{playing ? "Stop" : "Play"}</Button>
        <Field className="pick tempo">
          <FieldLabel>{following ? "MIDI tempo" : "Tempo"}</FieldLabel>
          {following
            ? <output className="external">{tempo ?? "–"} BPM</output>
            : <NumberInput size="sm" min={40} max={300} value={params.bpm} onValueChange={(v) => v && set("bpm", v)} />}
        </Field>
        <div className="amount swing">
          <span>Swing</span><output>{song.swing}%</output>
          <Slider aria-label="Swing" max={60} value={[song.swing]} formatValue={(v) => `${v}%`} onValueChange={([v]) => edit((s) => ({ ...s, swing: v }), "swing")} />
        </div>
        <div className="keyChoice">
          <Pick label="Key" className="narrow" value={song.root} options={listed(NOTE_NAMES)} onChange={(v) => edit((s) => ({ ...s, root: +v }))} />
          <Pick label="Scale" className="wide" value={song.scale} options={names(Object.keys(SCALES))} onChange={(v) => {
            // Every pattern moves to the nearest notes of the new scale.
            const slots = song.slots.map((p) => ({ steps: remap(p.steps, scale, SCALES[v]) }));
            if (fresh.current === steps) fresh.current = slots[song.slot].steps;
            edit((s) => ({ ...s, scale: v, slots }));
          }} />
          <Pick label="Octave" className="narrow" value={song.octave} options={[0, 1, 2, 3, 4, 5, 6].map((o) => [o, String(o)])} onChange={(v) => edit((s) => ({ ...s, octave: +v }))} />
        </div>
      </section>

      <section className="panel" aria-label="Sequencer">
        <div className="bar">
          <h2>Sequencer</h2>
          <ToggleGroup type="single" size="sm" variant="outline" aria-label="Pattern" value={SLOTS[song.slot]} onValueChange={(v) => v && show(SLOTS.indexOf(v))}>
            {SLOTS.map((name, i) => <ToggleGroupItem key={name} value={name} className={song.slots[i].steps.some(Boolean) ? "filled" : ""}>{name}</ToggleGroupItem>)}
          </ToggleGroup>
          <Pick label="Steps" className="inline" value={steps.length} options={LENGTHS.map((n) => [n, String(n)])} onChange={(v) => edit((s) => withSteps(s, resize(s.slots[s.slot].steps, +v)))} />
          {pages > 1 && (
            <>
              <ToggleGroup type="single" size="sm" aria-label="Page" value={String(shown)} onValueChange={(v) => { if (!v) return; setPage(+v); setFollow(false); }}>
                {Array.from({ length: pages }, (_, p) => <ToggleGroupItem key={p} value={String(p)}>{p * 16 + 1}–{p * 16 + 16}</ToggleGroupItem>)}
              </ToggleGroup>
              <Toggle size="sm" pressed={follow} onPressedChange={setFollow}>Follow</Toggle>
            </>
          )}
          <div className="actions">
            <Button size="sm" variant="ghost" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={undo}><Undo2 /></Button>
            <Button size="sm" variant="ghost" aria-label="Redo" title="Redo" disabled={!canRedo} onClick={redo}><Redo2 /></Button>
            <Button size="sm" variant="ghost" aria-label="Copy pattern" title="Copy pattern" onClick={() => setCopied({ steps, scale })}><Copy /></Button>
            <Button size="sm" variant="ghost" aria-label="Paste pattern" title="Paste pattern" disabled={!copied} onClick={() => edit((s) => withSteps(s, remap(copied.steps, copied.scale, scale)))}><ClipboardPaste /></Button>
            <Button size="sm" variant="ghost" disabled={!steps.some(Boolean)} onClick={() => editSteps((s) => s.map(() => null))}><Trash2 />Clear</Button>
          </div>
        </div>

        <div className="generator" role="group" aria-label="Melody generator">
          <Pick label="Style" help={HELP.style} className="wide" value={gen.style} options={styleRows} onChange={(style) => setOption({ style })} />
          <Amount label="Density" help={HELP.density} value={gen.density} set={(density) => setOption({ density })} />
          <Amount label="Motion" help={HELP.motion} value={gen.motion} set={(motion) => setOption({ motion })} />
          <Amount label="Variation" help={HELP.variation} value={gen.variation} set={(variation) => setOption({ variation })} />
          <Pick label="Range" help={HELP.range} value={gen.range} options={[[1, "1 octave"], [2, "2 octaves"]]} onChange={(v) => setOption({ range: +v })} />
          <Field className="pick check">
            <Explained name="Style tempo" help={HELP.tempo}><FieldLabel>Style tempo</FieldLabel></Explained>
            <Switch checked={gen.tempo} onCheckedChange={(tempo) => setOption({ tempo })} />
          </Field>
          <Button onClick={roll}><Dices />Generate</Button>
        </div>

        <NoteGrid
          audio={audio} steps={steps} page={shown} names={degreeNames} scaleSize={scale.length}
          onEdit={editSteps}
          onAudition={(d) => !playing && audio.audition(midiNote(song.root, song.octave, scale, d))}
          onDetails={(i, rect, from) => setDetails({ i, rect, from })}
        />
        <p className="hint">Click to add or remove a note. Drag to move it, or its right edge to change its length. Shift-click accents, right-click or hold opens details.</p>
      </section>
      {detail && (
        <StepDetails
          target={details} step={detail} name={degreeNames[detail.d]} limit={steps.length - details.i} params={params}
          onChange={(step, tag) => edit((s) => withSteps(s, s.slots[s.slot].steps.with(details.i, step)), tag && `${tag} ${details.i}`)}
          onRemove={() => { editSteps((s) => s.with(details.i, null)); setDetails(null); }}
          onClose={() => setDetails(null)}
        />
      )}

      <section className="panel" aria-label="Voice">
        <div className="bar">
          <h2>Voice</h2>
          <div className="actions">
            <Button size="sm" variant="ghost" onClick={() => setParams((p) => ({ ...p, ...Object.fromEntries(Object.entries(defaultParams()).filter(([id]) => id in PARAMS && id !== "bpm")) }))}><RotateCcw />Reset sound</Button>
          </div>
        </div>
        <div className="oscillators">
          <Scope audio={audio} />
          <div className="knobs big">{knobs(["timbre", "harm", "morph", "seed"], "lg")}</div>
        </div>
        <div className="modules">
          <div><h3>Volume and filter</h3><div className="knobs">{knobs(["attack", "release", "cutoff", "reso", "gain"])}</div></div>
          <div><h3>Envelope</h3><div className="knobs">{knobs(["envAmount", "envAttack", "envDecay"])}</div>
            <div className="picks">{pick("envDest", "Target", DESTINATIONS)}</div></div>
          <div><h3>LFO 1</h3><div className="knobs">{knobs(["lfoRate", "lfoAmount"])}</div>
            <div className="picks">{pick("lfoDest", "Target", DESTINATIONS)}{pick("lfoShape", "Shape", SHAPES)}{pick("lfoSync", "Sync", SYNCS)}</div></div>
          <div><h3>LFO 2</h3><div className="knobs">{knobs(["lfo2Rate", "lfo2Amount"])}</div>
            <div className="picks">{pick("lfo2Dest", "Target", DESTINATIONS)}{pick("lfo2Shape", "Shape", SHAPES)}{pick("lfo2Sync", "Sync", SYNCS)}</div></div>
        </div>
      </section>

      <section className="panel" aria-label="Effects">
        <div className="bar"><h2>Effects</h2></div>
        <Effect name="Flux" help={HELP.flux} on={params.fluxOn} set={(on) => set("fluxOn", on)}>
          <div className="knobs">{knobs(["fluxBlur", "fluxWander", "fluxTone", "fluxLevel", "fluxMix"])}</div>
        </Effect>
        <Effect name="Delay" help={HELP.delay} on={params.delayOn} set={(on) => set("delayOn", on)}>
          <div className="knobs">
            <ParamKnob id="delayTime" params={params} set={set} disabled={params.delaySync > 0} />
            {knobs(["delayFeedback", "delayDrive", "delayDrift", "delayLowCut", "delayHighCut", "delayMix"])}
          </div>
          <div className="picks">
            {pick("delaySync", "Sync", SYNCS)}
            <Field className="pick check"><FieldLabel>Ping-pong</FieldLabel><Switch checked={!!params.delayPing} onCheckedChange={(on) => set("delayPing", on ? 1 : 0)} /></Field>
          </div>
        </Effect>
        <Effect name="Reverb" help={HELP.reverb} on={params.reverbOn} set={(on) => set("reverbOn", on)}>
          <div className="knobs">{knobs(["reverbDecay", "reverbSize", "reverbMotion", "reverbFuzz", "reverbLowCut", "reverbHighCut", "reverbMix"])}</div>
        </Effect>
      </section>

      <Keyboard audio={audio} midiLit={midiLit} inScale={(note) => scale.includes((note - song.root + 144) % 12)}>
        <Toggle size="sm" variant="outline" pressed={!!params.drone} onPressedChange={(on) => { audio.start(); set("drone", on ? 1 : 0); }}>Drone</Toggle>
      </Keyboard>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <MotionConfig reducedMotion="user"><App /></MotionConfig>,
);
