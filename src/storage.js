// Saved projects, in this browser (IndexedDB) or as files in a folder the user chose.
import { projectFile, readProject } from "./song.js";
import { safeName } from "./wav.js";

const LARGEST = 2_000_000; // bytes; a full project is well under 100 kB

let db;
function connect() {
  return (db ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("cluster-projects", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("projects");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      db = null; // so the next attempt tries again
      reject(request.error);
    };
  }));
}
async function store(action, ...args) {
  const tx = (await connect()).transaction("projects", ["put", "delete"].includes(action) ? "readwrite" : "readonly");
  return new Promise((resolve, reject) => {
    const request = tx.objectStore("projects")[action](...args);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

// The chosen folder is kept with the projects. Its record has no id, so it is never listed.
export const savedFolder = async () => (await store("get", "folder"))?.dir ?? null;
export const rememberFolder = (dir) => (dir ? store("put", { dir }, "folder") : store("delete", "folder"));
/** After a restart the browser may ask again, which it only does in response to a click. */
export async function allowed(dir) {
  const mode = { mode: "readwrite" };
  if ((await dir.queryPermission(mode)) === "granted") return true;
  try {
    return (await dir.requestPermission(mode)) === "granted";
  } catch {
    return false;
  }
}

/**
 * Reads every project, newest first. `place` is null for this browser, a folder handle, or a
 * list of files where the browser cannot open folders.
 */
export async function listProjects(place) {
  const sources = [], entries = [];
  let skipped = 0;
  if (!place) {
    for (const { id, date, text } of await store("getAll")) if (id) sources.push({ id, date, read: () => text });
  } else {
    const files = Array.isArray(place) ? place : [];
    if (!Array.isArray(place)) for await (const item of place.values()) if (item.kind === "file" && /\.json$/i.test(item.name)) files.push(await item.getFile());
    for (const file of files) if (/\.json$/i.test(file.name)) sources.push({ id: file.name, date: file.lastModified, read: () => (file.size > LARGEST ? "" : file.text()) });
  }
  for (const { id, date, read } of sources) {
    try {
      entries.push({ id, date, project: readProject(await read()) });
    } catch {
      skipped++;
    }
  }
  return { entries: entries.sort((a, b) => b.date - a.date), skipped };
}

/** The newest entry with this name. Saving again updates it. */
export const sameProject = (entries, title) =>
  entries.filter((e) => e.project.title.trim() === title.trim()).reduce((a, b) => (a && a.date >= b.date ? a : b), undefined);

/** Saves under a new id, or over `id`. */
export async function saveProject(place, project, id) {
  const text = projectFile(project), date = Date.now();
  if (!place) return store("put", { id: id ?? `${date}`, date, text }, id ?? `${date}`);
  const file = await place.getFileHandle(id ?? `${safeName(project.title)}-${date}.cluster.json`, { create: true });
  const out = await file.createWritable();
  await out.write(text);
  await out.close();
}
export const deleteProject = (place, id) => (place ? place.removeEntry(id) : store("delete", id));
