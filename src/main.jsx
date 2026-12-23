import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { ClipboardPaste, Copy, Dices, FolderOpen, Play, Redo2, RotateCcw, Square, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NumberInput } from "@/components/ui/number-input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Toggle, ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle";
import "@fontsource-variable/space-grotesk/index.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./app.css";
import { Audio } from "./audio.js";
import { DESTINATIONS, ParamKnob, Pick, SHAPES, SYNCS, listed } from "./controls.jsx";
import { Keyboard } from "./keyboard.jsx";
import { NOTE_NAMES, SCALES, STYLES, generate, midiNote, noteName, remap, topDegree } from "./melody.js";
import { ExportDialog } from "./export.jsx";
import { MidiDevices } from "./midi.jsx";
import { NoteGrid } from "./note-grid.jsx";
import { Scope } from "./scope.jsx";
import { LENGTHS, SLOTS, defaultParams, load, readProject, resize, save, useSong, withSteps } from "./song.js";
import { StepDetails } from "./step-details.jsx";
import { Sync } from "./sync.js";

const audio = new Audio(), sync = new Sync(audio), saved = load();
const names = (list) => list.map((name) => [name, name]);
const styleRows = Object.entries(STYLES).map(([name, s]) => [name, name, `${s.bpm} BPM. ${s.text}`]);

function Amount({ label, value, set }) {
  return (
    <div className="amount">
      <span>{label}</span><output>{value}%</output>
      <Slider aria-label={label} value={[value]} formatValue={(v) => `${v}%`} onValueChange={([v]) => set(v)} />
    </div>
  );
}

function App() {
  const { status, error, playing } = useSyncExternalStore(audio.subscribe, () => audio.state);
  const { route, tempo, message } = useSyncExternalStore(sync.subscribe, () => sync.state), following = route.startsWith("in:");
  const [params, setParams] = useState(saved.params), [gen, setGen] = useState(saved.gen);
  const { song, edit, show, replace, undo, redo, canUndo, canRedo } = useSong(saved.song);
  const [title, setTitle] = useState(saved.title), [replaced, setReplaced] = useState(null), picker = useRef(null);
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
  async function openProject(e) {
    const [file] = e.target.files;
    e.target.value = "";
    if (!file) return;
    try {
      const project = readProject(await file.text());
      setReplaced({ title, params, song, gen });
      restore(project);
      sync.say("");
    } catch {
      sync.say(`${file.name} is not a Cluster project, or it is damaged.`);
    }
  }
  const knobs = (ids, size) => ids.map((id) => <ParamKnob key={id} id={id} params={params} set={set} size={size} />);
  const pick = (id, label, options) => <Pick label={label} value={params[id]} options={listed(options)} onChange={(v) => set(id, +v)} />;
  const detail = details && steps[details.i];

  return (
    <div className="app">
      <header className="top">
        <h1>cluster</h1>
        <i className="hatch" aria-hidden="true" />
        <MidiDevices audio={audio} sync={sync} onLit={setMidiLit} />
        <input ref={picker} hidden type="file" accept=".json,application/json" aria-label="Project file" onChange={openProject} />
        <Button variant="outline" size="sm" onClick={() => picker.current.click()}><FolderOpen />Open</Button>
        <ExportDialog project={{ title, params, song, gen }} bpm={bpm} onTitle={setTitle} />
      </header>
      {status === "failed" && <p role="alert" className="alert">Audio could not start. {error}</p>}
      {message && <p role="alert" className="alert">{message}</p>}
      {replaced && (
        <p role="status" className="alert opened">
          Opened {title || "project"}.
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
          <Pick label="Style" className="wide" value={gen.style} options={styleRows} onChange={(style) => setOption({ style })} />
          <Amount label="Density" value={gen.density} set={(density) => setOption({ density })} />
          <Amount label="Motion" value={gen.motion} set={(motion) => setOption({ motion })} />
          <Amount label="Variation" value={gen.variation} set={(variation) => setOption({ variation })} />
          <Pick label="Range" value={gen.range} options={[[1, "1 octave"], [2, "2 octaves"]]} onChange={(v) => setOption({ range: +v })} />
          <Field className="pick check">
            <FieldLabel>Style tempo</FieldLabel>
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
            <Button size="sm" variant="ghost" onClick={() => setParams((p) => ({ ...defaultParams(), bpm: p.bpm }))}><RotateCcw />Reset sound</Button>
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

      <Keyboard audio={audio} midiLit={midiLit} inScale={(note) => scale.includes((note - song.root + 144) % 12)}>
        <Toggle size="sm" variant="outline" pressed={!!params.drone} onPressedChange={(on) => { audio.start(); set("drone", on ? 1 : 0); }}>Drone</Toggle>
      </Keyboard>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <MotionConfig reducedMotion="user"><App /></MotionConfig>,
);
