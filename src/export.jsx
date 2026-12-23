import { useEffect, useRef, useState } from "react";
import { AudioLines, Download, FileJson, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle";
import { Pick } from "./controls.jsx";
import { SCALES } from "./melody.js";
import { LETTERS, inventory, patternWav, samplePack, stepFrames } from "./render.js";
import { projectFile } from "./song.js";
import { rate, safeName } from "./wav.js";

const FORMATS = [[16, "16-bit"], [24, "24-bit"]];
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
  const [notes, setNotes] = useState("used"), [hold, setHold] = useState(4), [normalize, setNormalize] = useState(true), [locks, setLocks] = useState(false);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [file, setFile] = useState(null);
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);

  // Changing an option makes the last result out of date.
  const change = (set) => (value) => { set(value); setFile(null); setMessage(""); };
  const pack = type === "pack";
  const used = [0, 1, 2, 3].filter((i) => song.slots[i].steps.some(Boolean)), letters = used.map((i) => LETTERS[i]).join(", ");
  const slots = scope === "all" ? used : [song.slot], length = slots.reduce((n, i) => n + song.slots[i].steps.length, 0);
  const options = { slots, notes, locks: true }, all = inventory(project, scale, options).length;
  const plain = inventory(project, scale, { ...options, locks: false }).length, variants = all - plain, count = locks ? all : plain;
  const empty = pack ? !count : !slots.some((i) => song.slots[i].steps.some(Boolean));

  async function create() {
    setFile(null);
    setBusy(true);
    const progress = (part) => open.current && setMessage(`Rendering ${Math.round(part * 100)}%`);
    try {
      const result = pack
        ? await samplePack(project, scale, { slots, notes, locks, hold, normalize, bits, bpm, progress })
        : await patternWav(project, scale, { slots, bits, tail, bpm, progress });
      if (!open.current) return;
      const url = URL.createObjectURL(new Blob([result.data], { type: pack ? "application/zip" : "audio/wav" }));
      setFile({ url, name: result.filename, loop: result.loop });
      setMessage(pack
        ? `${result.count} WAV files${result.skipped.length ? `. Silent notes skipped: ${result.skipped.join(", ")}` : ""}`
        : `${result.duration.toFixed(3)} s, mono WAV`);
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
        </ToggleGroup>
        <div className="picks">
          <Field className="pick wide"><FieldLabel>Name</FieldLabel><Input size="sm" maxLength={40} value={title} onChange={(e) => { onTitle(e.target.value); change(() => {})(); }} /></Field>
          <Pick label="Patterns" className="wide" value={scope} onChange={change(setScope)}
            options={[["one", `Pattern ${LETTERS[song.slot]}`], ...(used.length ? [["all", `All (${letters})`]] : [])]} />
          <Pick label="Format" value={bits} onChange={(v) => change(setBits)(+v)} options={FORMATS} />
          {pack && (
            <>
              <Pick label="Notes" className="wide" value={notes} onChange={change(setNotes)} options={[["used", "Used in patterns"], ["scale", "Whole scale, 2 octaves"]]} />
              <Pick label="Note length" value={hold} onChange={(v) => change(setHold)(+v)} options={HOLDS} />
            </>
          )}
        </div>
        {pack ? (
          <div>
            <Line label="Normalize each note to −1 dBFS" checked={normalize} onCheckedChange={change(setNormalize)} />
            <Line label={`Add notes with their own locks (${variants})`} disabled={!variants} checked={locks && variants > 0} onCheckedChange={change(setLocks)} />
          </div>
        ) : (
          <div><Line label="Let the last notes ring out, up to 3 seconds" checked={tail} onCheckedChange={change(setTail)} /></div>
        )}
        <p className="hint">
          {empty ? "There are no notes to export yet."
            : pack ? `One 48 kHz mono file per note, held for the note length plus Release, at ${bpm} BPM.`
              : `${length} steps at ${bpm} BPM, ${((length * stepFrames(bpm)) / rate).toFixed(3)} s. ${tail ? "Starts from silence." : "Loops exactly, with ringing notes carried over the start."}`}
        </p>
      </fieldset>
      <div className="exportActions">
        <Button variant="outline" onClick={saveProject}><FileJson />Save project file</Button>
        <Button loading={busy} disabled={empty} onClick={create}><Download />{pack ? `Download ZIP (${count})` : "Download WAV"}</Button>
      </div>
      <div role="status" className="exportResult">
        {message && <span>{message}</span>}
        {file && <a href={file.url} download={file.name}>Download again</a>}
        {file && !pack && <audio controls loop={file.loop} src={file.url} />}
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
