import { useEffect, useRef, useState } from "react";
import { AudioLines, Download, FileJson, Package, Piano } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle";
import { Pick } from "./controls.jsx";
import { anyEffect, isStereo } from "./effects.js";
import { SCALES } from "./melody.js";
import { LETTERS, inventory, patternWav, patternWavs, samplePack, stepFrames, tailLength } from "./render.js";
import { tonverkInstrument, zones } from "./tonverk.js";
import { projectFile } from "./song.js";
import { rate, safeName } from "./wav.js";

const FORMATS = [[16, "16-bit"], [24, "24-bit"]];
const SPACINGS = [[3, "Every 3 semitones"], [6, "Every 6 semitones"], [12, "Every octave"]];
const LENGTHS = [[2, "2 seconds"], [4, "4 seconds"], [8, "8 seconds"]];
const HOLDS = [[1, "1 step"], [2, "2 steps"], [4, "1 beat"], [8, "2 beats"], [16, "1 bar"], [32, "2 bars"]];

function download(url, name) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}

function Line({ label, ...props }) {
  return (
    <Field className="exportLine">
      <FieldLabel>{label}</FieldLabel>
      <Switch {...props} />
    </Field>
  );
}

function Options({ project, bpm, onTitle }) {
  const { song, title } = project, scale = SCALES[song.scale];
  const [type, setType] = useState("wav"), [scope, setScope] = useState("one"), [bits, setBits] = useState(16);
  const [tail, setTail] = useState(false);
  const [spacing, setSpacing] = useState(3), [seconds, setSeconds] = useState(4), [loop, setLoop] = useState(true);
  const [notes, setNotes] = useState("used"), [hold, setHold] = useState(4), [normalize, setNormalize] = useState(true), [locks, setLocks] = useState(false);
  const [include, setInclude] = useState(false), [stereo, setStereo] = useState(true);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [file, setFile] = useState(null);
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);

  // Changing an option makes the last result out of date.
  const change = (set) => (value) => { set(value); setFile(null); setMessage(""); };
  const pack = type === "pack", tonverk = type === "tonverk", separate = type === "wav" && scope === "each", zipped = pack || tonverk || separate;
  const used = [0, 1, 2, 3].filter((i) => song.slots[i].steps.some(Boolean)), letters = used.map((i) => LETTERS[i]).join(", ");
  const slots = scope === "one" ? [song.slot] : used, length = slots.reduce((n, i) => n + song.slots[i].steps.length, 0);
  const options = { slots, notes, locks: true }, all = inventory(project, scale, options).length;
  const plain = inventory(project, scale, { ...options, locks: false }).length, variants = all - plain, count = tonverk ? zones(spacing).length : locks ? all : plain;
  const { params } = project, effects = anyEffect(params), wet = effects && (include || !(pack || tonverk));
  const wide = wet && !tonverk && isStereo(params), channels = wide && stereo ? "stereo" : "mono";
  const effectLines = (
    <>
      {effects && (pack || tonverk) && <Line label="Include effects" checked={include} onCheckedChange={change(setInclude)} />}
      {wide && <Line label="Stereo" checked={stereo} onCheckedChange={change(setStereo)} />}
    </>
  );
  const empty = tonverk ? false : pack ? !count : !slots.some((i) => song.slots[i].steps.some(Boolean));

  async function create() {
    setFile(null);
    setBusy(true);
    const progress = (part) => open.current && setMessage(`Rendering ${Math.round(part * 100)}%`);
    try {
      const result = tonverk
        ? await tonverkInstrument(project, { spacing, seconds, loop, wet, bits, bpm, progress })
        : pack
        ? await samplePack(project, scale, { slots, notes, locks, wet, stereo, hold, normalize, bits, bpm, progress })
        : await (separate ? patternWavs : patternWav)(project, scale, { slots, bits, tail, stereo, normalize, bpm, progress });
      if (!open.current) return;
      const url = URL.createObjectURL(new Blob([result.data], { type: zipped ? "application/zip" : "audio/wav" }));
      setFile({ url, name: result.filename, loop: result.loop });
      setMessage(zipped
        ? `${result.count} WAV ${result.count === 1 ? "file" : "files"}${result.skipped.length ? `. Silent ${pack ? "notes" : "patterns"} skipped: ${result.skipped.join(", ")}` : ""}`
        : `${result.duration.toFixed(3)} s, ${result.stereo ? "stereo" : "mono"} WAV`);
      download(url, result.filename);
    } catch (error) {
      if (open.current) setMessage(error.message || "The export failed. Try again.");
    } finally {
      if (open.current) setBusy(false);
    }
  }
  function saveProject() {
    const url = URL.createObjectURL(new Blob([projectFile(project)], { type: "application/json" }));
    download(url, `${safeName(title)}.cluster.json`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <fieldset disabled={busy} className="exportOptions">
        <ToggleGroup type="single" variant="outline" aria-label="Export type" value={type} onValueChange={(v) => v && change(setType)(v)}>
          <ToggleGroupItem value="wav"><AudioLines />Pattern WAV</ToggleGroupItem>
          <ToggleGroupItem value="pack"><Package />Sample pack</ToggleGroupItem>
          <ToggleGroupItem value="tonverk"><Piano />Tonverk</ToggleGroupItem>
        </ToggleGroup>
        <div className="picks">
          <Field className="pick wide"><FieldLabel>Name</FieldLabel><Input size="sm" maxLength={40} value={title} onChange={(e) => { onTitle(e.target.value); change(() => {})(); }} /></Field>
          {!tonverk && <Pick label="Patterns" className="wide" value={pack && scope === "each" ? "all" : scope} onChange={change(setScope)}
            options={[["one", `Pattern ${LETTERS[song.slot]}`], ...(used.length ? [
              ["all", `All (${letters})`, pack ? undefined : "One file, in a row"],
              ...(pack ? [] : [["each", `Separate (${letters})`, "One file for each pattern"]]),
            ] : [])]} />}
          <Pick label="Format" value={bits} onChange={(v) => change(setBits)(+v)} options={FORMATS} />
          {tonverk && (
            <>
              <Pick label="Samples, C1 to C8" className="wide" value={spacing} onChange={(v) => change(setSpacing)(+v)} options={SPACINGS} />
              <Pick label={loop ? "Loop length" : "Note length"} value={seconds} onChange={(v) => change(setSeconds)(+v)} options={LENGTHS} />
            </>
          )}
          {pack && (
            <>
              <Pick label="Notes" className="wide" value={notes} onChange={change(setNotes)} options={[["used", "Used in patterns"], ["scale", "Whole scale, 2 octaves"]]} />
              <Pick label="Note length" value={hold} onChange={(v) => change(setHold)(+v)} options={HOLDS} />
            </>
          )}
        </div>
        {tonverk ? (
          <div><Line label="Loop, so held notes keep sounding" checked={loop} onCheckedChange={change(setLoop)} />{effectLines}</div>
        ) : pack ? (
          <div>
            <Line label="Normalize each note to −1 dBFS" checked={normalize} onCheckedChange={change(setNormalize)} />
            <Line label={`Add notes with their own locks (${variants})`} disabled={!variants} checked={locks && variants > 0} onCheckedChange={change(setLocks)} />
            {effectLines}
          </div>
        ) : (
          <div>
            <Line label={`Let the last notes ring out, up to ${tailLength(project.params)} seconds`} checked={tail} onCheckedChange={change(setTail)} />
            <Line label={separate ? "Normalize to −1 dBFS, keeping the balance" : "Normalize to −1 dBFS"} checked={normalize} onCheckedChange={change(setNormalize)} />
            {effectLines}
          </div>
        )}
        <p className="hint">
          {tonverk ? `The current sound as a multi-sampled instrument: one mono WAV for each of ${count} notes and an .elmulti file. Attack and modulation are recorded; ${loop ? "set Release on the Tonverk" : "each note ends with its Release"}. Unzip it and copy the folder to User/Multi-sampled instruments on the SD card.`
            : empty ? "There are no notes to export yet."
            : pack ? `One 48 kHz ${channels} file per note, held for the note length plus ${wet ? "its tail" : "Release"}, at ${bpm} BPM.`
              : separate ? `One WAV for each pattern with notes (${letters}), at ${bpm} BPM. ${tail ? "Each starts from silence." : "Each one loops exactly by itself."}`
              : `${length} steps at ${bpm} BPM, ${((length * stepFrames(bpm)) / rate).toFixed(3)} s. ${tail ? "Starts from silence." : "Loops exactly, with ringing notes carried over the start."}`}
          {effects && !wet && " Effects are left out, so you can add them on the sampler."}
          {effects && wet && ` Effects are included, in ${channels}.`}
          {wet && !!params.fluxOn && params.fluxBlur >= 1000 && " Flux is on Hold, so its wash is not in the file. Turn Blur down to include it."}
        </p>
      </fieldset>
      <div className="exportActions">
        <Button variant="outline" onClick={saveProject}><FileJson />Save project file</Button>
        <Button loading={busy} disabled={empty} onClick={create}><Download />{zipped ? `Download ZIP (${pack || tonverk ? count : slots.length})` : "Download WAV"}</Button>
      </div>
      <div role="status" className="exportResult">
        {message && <span>{message}</span>}
        {file && <a href={file.url} download={file.name}>Download again</a>}
        {file && !zipped && <audio controls loop={file.loop} src={file.url} />}
      </div>
    </>
  );
}

export function ExportDialog(props) {
  return (
    <Dialog>
      <DialogTrigger asChild><Button variant="outline" size="sm"><Download />Export</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export</DialogTitle>
          <DialogDescription>Everything is rendered in this browser.</DialogDescription>
        </DialogHeader>
        <Options {...props} />
      </DialogContent>
    </Dialog>
  );
}
