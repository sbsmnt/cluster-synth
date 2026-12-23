import { useEffect, useRef, useState } from "react";
import { Check, Dices, FileInput, FilePlus, FolderOpen, HardDrive, Library, Save, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle";
import { NOTE_NAMES, SCALES, topDegree } from "./melody.js";
import { shownLength } from "./note-grid.jsx";
import { SLOTS, blankProject, isUntouched, readProject, sameContent } from "./song.js";
import { allowed, deleteProject, listProjects, rememberFolder, sameProject, savedFolder, saveProject } from "./storage.js";
import { projectTitle } from "./titles.js";

const named = (project) => project.title.trim() || "Untitled";

function Miniature({ steps, top }) {
  return (
    <svg className="miniature" viewBox={`0 0 ${steps.length} ${top + 1}`} preserveAspectRatio="none" aria-hidden="true">
      {steps.map((s, i) => s && <rect key={i} className={s.v >= 112 ? "accent" : ""} x={i} y={top - s.d} width={Math.max(0.5, shownLength(steps, i)) - 0.1} height="1" />)}
    </svg>
  );
}

// A question in place, for steps that lose something. Focus starts on the safest answer.
const Ask = ({ label, text, children }) => (
  <div className="ask" role="group" aria-label={label}><p>{text}</p><div>{children}</div></div>
);

function Card({ entry, busy, onLoad, onDelete }) {
  const { project, date } = entry, { song, params } = project, title = named(project);
  const [slot, setSlot] = useState(song.slot), [asking, setAsking] = useState(false);
  const { steps } = song.slots[slot];
  return (
    <article className="project" aria-label={title}>
      <header>
        <strong title={title}>{title}</strong>
        {onDelete && <Button size="sm" variant="ghost" aria-label={`Delete ${title}`} title="Delete" disabled={busy || asking} onClick={() => setAsking(true)}><Trash2 /></Button>}
      </header>
      <p>{NOTE_NAMES[song.root]} {song.scale}, {params.bpm} BPM<br />{new Date(date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>
      <Miniature steps={steps} top={topDegree(SCALES[song.scale])} />
      {asking ? (
        <Ask label={`Delete ${title}`} text={`Delete “${title}”? This cannot be undone.`}>
          <Button size="sm" variant="destructive" disabled={busy} onClick={onDelete}>Delete</Button>
          <Button size="sm" variant="ghost" autoFocus onClick={() => setAsking(false)}>Cancel</Button>
        </Ask>
      ) : (
        <footer>
          <ToggleGroup type="single" size="sm" aria-label={`Preview a pattern of ${title}`} value={SLOTS[slot]} onValueChange={(v) => v && setSlot(SLOTS.indexOf(v))}>
            {SLOTS.map((name, i) => <ToggleGroupItem key={name} value={name} className={song.slots[i].steps.some(Boolean) ? "filled" : ""}>{name}</ToggleGroupItem>)}
          </ToggleGroup>
          <Button size="sm" variant="secondary" aria-label={`Load ${title}`} disabled={busy} onClick={() => onLoad({ ...project, song: { ...song, slot } })}>Load</Button>
        </footer>
      )}
    </article>
  );
}

function Browser({ project, onTitle, onOpen, place, setPlace }) {
  const [entries, setEntries] = useState([]), [message, setMessage] = useState(""), [busy, setBusy] = useState(true), [blocked, setBlocked] = useState(false);
  const [search, setSearch] = useState(""), [recent, setRecent] = useState([]);
  const [next, setNext] = useState(null); // a project waiting until unsaved work is dealt with
  const files = useRef(null), folder = useRef(null);
  const { title } = project, readOnly = Array.isArray(place);

  async function task(work) {
    setBusy(true);
    setMessage("");
    try {
      await work();
    } catch (error) {
      if (error.name === "QuotaExceededError") setMessage("There is no room left here. Delete a project or use a folder.");
      else if (error.name !== "AbortError") setMessage("This location could not be read or written. Choose another, or save a file from Export.");
    } finally {
      setBusy(false);
    }
  }
  async function refresh(where = place) {
    const { entries, skipped } = await listProjects(where);
    setEntries(entries);
    if (skipped) setMessage(`${skipped === 1 ? "1 file was" : `${skipped} files were`} skipped: not a Cluster project, or damaged.`);
    return entries;
  }
  // The folder is read each time the window opens. After a restart, look up the last one.
  async function reopen() {
    const where = place === undefined ? await savedFolder().catch(() => null) : place;
    setPlace(where);
    const closed = Boolean(where?.requestPermission) && !(await allowed(where));
    setBlocked(closed);
    if (!closed) await refresh(where);
  }
  useEffect(() => { task(reopen); }, []);
  async function choose(where) {
    await refresh(where);
    setPlace(where);
    setBlocked(false);
    // A list of files cannot be kept, and some browsers refuse to store a folder.
    await rememberFolder(Array.isArray(where) ? null : where).catch(() => {});
  }
  async function pickFolder() {
    if (window.showDirectoryPicker) await choose(await window.showDirectoryPicker({ mode: "readwrite" }));
    else folder.current.click();
  }

  async function snapshot() {
    // Look again first, since another tab may have changed something.
    const existing = sameProject(await refresh(), title);
    await saveProject(place, project, existing?.id);
    await refresh();
    setMessage(`${existing ? "Updated" : "Saved"} ${title}.`);
  }
  async function remove(entry) {
    await deleteProject(place, entry.id);
    await refresh();
    setMessage(`Deleted ${named(entry.project)}.`);
  }
  async function openFile(file) {
    let opened;
    try {
      opened = readProject(await file.text());
    } catch {
      return setMessage(`${file.name} is not a Cluster project, or it is damaged.`);
    }
    request(opened);
  }
  function rename(name) {
    setRecent((old) => [title, ...old].filter((t, i, all) => t.trim() && t !== name && all.indexOf(t) === i).slice(0, 5));
    onTitle(name);
  }

  const existing = sameProject(entries, title), saved = Boolean(existing) && sameContent(existing.project, project);
  const canSave = Boolean(title.trim()) && !readOnly && !blocked;
  // Loading and starting over replace the session, so unsaved work comes first.
  const request = (wanted) => (saved || isUntouched(project) ? onOpen(wanted) : setNext(wanted));
  const query = search.trim().toLowerCase();
  const results = entries.filter(({ project: p }) => [p.title, NOTE_NAMES[p.song.root], p.song.scale].join(" ").toLowerCase().includes(query));

  return (
    <div className="projects">
      <div className="projectRow">
        <Input size="sm" aria-label="Project name" placeholder="Project name" maxLength={40} value={title} onChange={(e) => onTitle(e.target.value)} />
        <Button size="sm" variant="outline" aria-label="Random name" title="Random name" onClick={() => rename(projectTitle([title, ...recent, ...entries.map((e) => e.project.title)]))}><Dices /></Button>
        <Button size="sm" disabled={!canSave || busy || saved} onClick={() => task(snapshot)}>{saved ? <Check /> : <Save />}{saved ? "Saved" : existing ? "Update" : "Save"}</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => request(blankProject(projectTitle(entries.map((e) => e.project.title))))}><FilePlus />New</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => files.current.click()}><FileInput />Open file</Button>
        <input ref={files} hidden type="file" accept=".json,application/json" aria-label="Project file" onChange={(e) => { const [file] = e.target.files; e.target.value = ""; if (file) openFile(file); }} />
      </div>
      {recent.length > 0 && (
        <div className="projectRow recent"><span>Recent names</span>{recent.map((name) => <Button key={name} size="sm" variant="ghost" onClick={() => rename(name)}>{name}</Button>)}</div>
      )}
      {next && (
        <Ask label="Unsaved changes" text={`“${named(project)}” has unsaved changes. Continue to “${named(next)}”?`}>
          {canSave && <Button size="sm" autoFocus disabled={busy} onClick={() => task(async () => { await snapshot(); onOpen(next); })}>{existing ? "Update" : "Save"} and continue</Button>}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onOpen(next)}>Continue without saving</Button>
          <Button size="sm" variant="ghost" autoFocus={!canSave} onClick={() => setNext(null)}>Cancel</Button>
        </Ask>
      )}
      <div className="projectRow">
        <ToggleGroup type="single" size="sm" variant="outline" aria-label="Where projects are kept" disabled={busy} value={place ? "folder" : "browser"}
          onValueChange={(v) => {
            // Pressing the chosen one gives "": for a folder, that picks another.
            if (v === "browser") task(() => choose(null));
            else if (v === "folder" || place) task(pickFolder);
          }}>
          <ToggleGroupItem value="browser"><HardDrive />This browser</ToggleGroupItem>
          <ToggleGroupItem value="folder"><FolderOpen />{place ? (readOnly ? "Folder" : place.name) : "Folder"}</ToggleGroupItem>
        </ToggleGroup>
        <input ref={folder} hidden type="file" webkitdirectory="" multiple aria-label="Project folder" onChange={(e) => { const list = [...e.target.files]; e.target.value = ""; if (list.length) task(() => choose(list)); }} />
        <Input size="sm" type="search" wrapperClassName="find" startIcon={<Search />} aria-label="Find a project" placeholder="Find by name, key or scale" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {blocked && !busy && (
        <Ask label="Folder access" text={`The browser needs your permission again to use “${place.name}”.`}>
          <Button size="sm" onClick={() => task(reopen)}><FolderOpen />Allow access</Button>
        </Ask>
      )}
      <p role="status" className="hint">
        {message || (busy ? "Reading…" : blocked ? "" : readOnly ? "This browser can only read folders. To save, use This browser or Export."
          : !entries.length ? "No projects saved here yet." : !results.length ? "No project matches." : `${results.length} ${results.length === 1 ? "project" : "projects"}`)}
      </p>
      {!blocked && results.length > 0 && (
        <div className="collection">
          {results.map((entry) => <Card key={entry.id + entry.date} entry={entry} busy={busy} onLoad={request} onDelete={readOnly ? null : () => task(() => remove(entry))} />)}
        </div>
      )}
    </div>
  );
}

export function ProjectsDialog({ onOpen, ...props }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState(); // undefined until looked up, then null for this browser
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" size="sm"><Library />Projects</Button></DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Projects</DialogTitle>
          <DialogDescription>Saving under the same name updates that project. A new name adds another.</DialogDescription>
        </DialogHeader>
        <Browser {...props} place={place} setPlace={setPlace} onOpen={(project) => { setOpen(false); onOpen(project); }} />
      </DialogContent>
    </Dialog>
  );
}
