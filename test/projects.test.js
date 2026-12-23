import test from "node:test";
import assert from "node:assert/strict";
import { blankProject, isUntouched, load, sameContent } from "../src/song.js";
import { allowed, deleteProject, listProjects, sameProject, saveProject } from "../src/storage.js";

function folder(files = {}) {
  let clock = 1000;
  const disk = new Map(Object.entries(files).map(([name, text]) => [name, { text, date: clock++ }]));
  const handle = (name) => ({
    kind: "file", name,
    getFile: async () => ({ name, size: disk.get(name).text.length, lastModified: disk.get(name).date, text: async () => disk.get(name).text }),
    createWritable: async () => { let text = ""; return { write: async (t) => { text += t; }, close: async () => { disk.set(name, { text, date: clock++ }); } }; },
  });
  return {
    disk,
    async *values() { yield { kind: "directory", name: "old.json" }; for (const name of [...disk.keys()]) yield handle(name); },
    getFileHandle: async (name) => handle(name),
    removeEntry: async (name) => { disk.delete(name); },
  };
}
const project = (title, bpm = 120) => { const p = load(); return { ...p, title, params: { ...p.params, bpm } }; };

test("a folder saves, updates, lists newest first and deletes", async () => {
  const dir = folder({ "notes.txt": "hello", "beat.rytvek.json": "{}", "broken.json": "{", "huge.json": " ".repeat(2_000_001) });
  await saveProject(dir, project("Night / shift"));
  await new Promise((r) => setTimeout(r, 2));
  await saveProject(dir, project("Dawn"));
  let { entries, skipped } = await listProjects(dir);
  assert.deepEqual(entries.map((e) => e.project.title), ["Dawn", "Night / shift"]);
  assert.equal(skipped, 3);
  assert.match(entries[1].id, /^Night-shift-\d+\.cluster\.json$/);
  await saveProject(dir, project("Night / shift", 150), sameProject(entries, " Night / shift ").id);
  ({ entries } = await listProjects(dir));
  assert.deepEqual(entries.map((e) => [e.project.title, e.project.params.bpm]), [["Night / shift", 150], ["Dawn", 120]]);
  await deleteProject(dir, entries[0].id);
  assert.deepEqual((await listProjects(dir)).entries.map((e) => e.project.title), ["Dawn"]);
  assert.ok(dir.disk.has("notes.txt") && dir.disk.has("broken.json"));
});
test("a plain list of files can be read", async () => {
  const dir = folder();
  await saveProject(dir, project("Listed"));
  const files = [];
  for await (const item of dir.values()) if (item.getFile) files.push(await item.getFile());
  assert.deepEqual((await listProjects(files)).entries.map((e) => e.project.title), ["Listed"]);
});
test("unsaved changes ignore the pattern on screen and a held drone", async () => {
  const dir = folder(), mine = project("Mine");
  await saveProject(dir, mine);
  const [{ project: stored }] = (await listProjects(dir)).entries;
  assert.ok(sameContent(stored, mine));
  assert.ok(sameContent(stored, { ...mine, song: { ...mine.song, slot: 3 }, params: { ...mine.params, drone: 1 } }));
  for (const change of [{ params: { ...mine.params, cutoff: 900 } }, { song: { ...mine.song, root: 2 } }, { gen: { ...mine.gen, density: 1 } }])
    assert.ok(!sameContent(stored, { ...mine, ...change }));
});
test("a new project is empty and counts as untouched", () => {
  const blank = blankProject("New");
  assert.ok(blank.song.slots.every((s) => s.steps.length === 16 && s.steps.every((x) => x === null)));
  assert.ok(isUntouched(blank) && isUntouched(load()) && !isUntouched(project("x", 99)));
});
test("folder permission is only assumed when granted", async () => {
  const dir = (query, request) => ({ queryPermission: async () => query, requestPermission: request });
  assert.equal(await allowed(dir("granted")), true);
  assert.equal(await allowed(dir("prompt", async () => "granted")), true);
  assert.equal(await allowed(dir("prompt", async () => "denied")), false);
  assert.equal(await allowed(dir("prompt", async () => { throw new Error("needs a click"); })), false);
});
