import { memo, useEffect, useRef, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

// A one-voice piano roll built the way Eira's StepSequencer is: an ARIA grid with one tab
// stop, arrow keys to move and Space or Enter to toggle. It adds pitch rows, note lengths,
// velocity and dragging, which the on/off sequencer does not have.
const PAGE = 16;
const RESIZE = 7; // pixels at a note's right edge that change its length

/** How long each note shows: a note ends where the next one starts. */
export function shownLength(steps, i) {
  let next = i + 1;
  while (next < steps.length && !steps[next]) next++;
  return Math.min(steps[i].len, next - i);
}
const place = (steps, i, note) => steps.with(i, { v: 100, len: 1, roll: 1, ...note });

const Cells = memo(function Cells({ rows, page, steps, names, scaleSize, cells, onKey }) {
  return rows.map((d) => (
    <div role="row" key={d} className={cn("noteRow", d % scaleSize === 0 && "root")}>
      <span role="rowheader">{names[d]}</span>
      {Array.from({ length: PAGE }, (_, column) => {
        const i = page * PAGE + column;
        return (
          <span role="gridcell" key={column}>
            <button
              type="button"
              ref={(el) => void (el ? cells.current.set(`${d}:${i}`, el) : cells.current.delete(`${d}:${i}`))}
              tabIndex={column === 0 && d === rows.at(-1) ? 0 : -1}
              aria-label={`${names[d]}, step ${i + 1}`}
              aria-pressed={steps[i]?.d === d}
              onKeyDown={(e) => onKey(e, i, d)}
            />
          </span>
        );
      })}
    </div>
  ));
});

function Playhead({ audio, page }) {
  const step = useSyncExternalStore(audio.subscribe, () => audio.step);
  const playing = useSyncExternalStore(audio.subscribe, () => audio.state.playing);
  if (!playing || step < 0 || Math.floor(step / PAGE) !== page) return null;
  return <i className="playhead" style={{ left: `${((step % PAGE) / PAGE) * 100}%` }} />;
}

export function NoteGrid({ audio, steps, page, names, scaleSize, onEdit, onDetails, onAudition }) {
  const layer = useRef(null), cells = useRef(new Map()), drag = useRef(null), count = useRef(0), hold = useRef();
  const top = names.length - 1, first = page * PAGE;
  const rows = Array.from({ length: names.length }, (_, i) => top - i);
  useEffect(() => () => clearTimeout(hold.current), []);

  const locate = (e) => {
    const box = layer.current.getBoundingClientRect();
    const x = first + ((e.clientX - box.left) / box.width) * PAGE;
    return { x, i: Math.min(first + PAGE - 1, Math.max(first, Math.floor(x))),
      d: Math.min(top, Math.max(0, top - Math.floor(((e.clientY - box.top) / box.height) * names.length))), stepWidth: box.width / PAGE };
  };
  const noteAt = ({ x, i, d }) => {
    let n = i;
    while (n >= 0 && !steps[n]) n--;
    // Short notes still fill their first step for the pointer.
    return n >= 0 && steps[n].d === d && x < n + Math.max(1, shownLength(steps, n)) ? n : -1;
  };
  const rect = (e) => new DOMRect(e.clientX, e.clientY, 0, 0);
  const add = (i, d) => { onEdit(() => place(steps, i, { d })); onAudition(d); };
  const click = (e, n) => {
    if (e.shiftKey) onEdit((s) => s.with(n, { ...s[n], v: s[n].v >= 112 ? 92 : 120 }));
    else onEdit((s) => s.with(n, null));
  };

  function down(e) {
    if (e.button !== 0 || e.ctrlKey) return;
    const at = locate(e), n = noteAt(at);
    const touch = e.pointerType === "touch";
    drag.current = { at, n, x: e.clientX, y: e.clientY, touch, base: steps, tag: `drag ${++count.current}`, moved: false, mode: "move" };
    if (touch) {
      // Dragging a finger scrolls; holding opens the details.
      clearTimeout(hold.current);
      const where = rect(e);
      hold.current = setTimeout(() => {
        drag.current = null;
        if (n >= 0) onDetails(n, where);
      }, 460);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const g = drag.current;
    if (n < 0) {
      Object.assign(g, { n: at.i, mode: "draw", base: place(steps, at.i, { d: at.d, v: e.shiftKey ? 120 : 100 }) });
      onEdit(() => g.base, g.tag);
      onAudition(at.d);
    } else if ((n + shownLength(steps, n) - at.x) * at.stepWidth < RESIZE && at.x < n + shownLength(steps, n) + 0.1) g.mode = "resize";
  }
  function move(e) {
    const g = drag.current, at = locate(e);
    if (!g) {
      const n = noteAt(at);
      layer.current.style.cursor = n < 0 ? "cell" : Math.abs((n + shownLength(steps, n) - at.x) * at.stepWidth) < RESIZE ? "ew-resize" : "grab";
      return;
    }
    if (g.touch) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
    g.moved = true;
    const note = g.base[g.n], limit = steps.length - g.n;
    if (g.mode === "move") {
      const to = Math.min(steps.length - 1, Math.max(0, g.n + at.i - g.at.i));
      const d = Math.min(top, Math.max(0, note.d + at.d - g.at.d));
      if (d !== g.d) { if (g.d !== undefined || d !== note.d) onAudition(d); g.d = d; }
      const next = [...g.base];
      if (!e.altKey) next[g.n] = null;
      next[to] = { ...note, d };
      onEdit(() => next, g.tag);
    } else {
      const length = g.mode === "draw" ? at.i - g.n + 1 : Math.round((at.x - g.n) * 4) / 4;
      onEdit(() => g.base.with(g.n, { ...note, len: Math.min(limit, Math.max(g.mode === "draw" ? 1 : 0.25, length)) }), g.tag);
    }
  }
  function up(e) {
    clearTimeout(hold.current);
    const g = drag.current;
    drag.current = null;
    if (!g || g.moved || g.mode === "draw") return;
    if (g.n >= 0) { if (g.mode === "move") click(e, g.n); }
    else add(g.at.i, g.at.d);
  }
  function key(e, i, d) {
    const moves = { ArrowUp: [i, d + 1], ArrowDown: [i, d - 1], ArrowLeft: [i - 1, d], ArrowRight: [i + 1, d], Home: [first, d], End: [first + PAGE - 1, d] };
    if (moves[e.key]) {
      const [ni, nd] = moves[e.key];
      cells.current.get(`${Math.min(top, Math.max(0, nd))}:${Math.min(first + PAGE - 1, Math.max(first, ni))}`)?.focus();
    } else if (e.key === " " || e.key === "Enter") {
      if (steps[i]?.d === d) click(e, i);
      else add(i, d);
    } else if ((e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && steps[i]) onDetails(i, e.currentTarget.getBoundingClientRect(), e.currentTarget);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  return (
    <div className="noteScroll">
      <div className="noteGrid" style={{ "--rows": names.length, "--row": names.length > 20 ? "17px" : "23px" }}>
        <div className="stepNumbers" aria-hidden="true">
          {Array.from({ length: PAGE }, (_, c) => <span key={c} className={c % 4 ? "" : "beat"}>{String(first + c + 1).padStart(2, "0")}</span>)}
        </div>
        <div className="noteArea">
          <div role="grid" aria-label="Melody. Arrow keys move, Space adds or removes a note, Shift and F10 opens its details." aria-rowcount={names.length} aria-colcount={PAGE}>
            <Cells {...{ rows, page, steps, names, scaleSize, cells }} onKey={key} />
          </div>
          <div
            className="noteLayer"
            ref={layer}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => { clearTimeout(hold.current); drag.current = null; }}
            onContextMenu={(e) => {
              e.preventDefault();
              const n = noteAt(locate(e));
              if (n >= 0) onDetails(n, rect(e));
            }}
          >
            <Playhead audio={audio} page={page} />
            {steps.map((step, i) => {
              if (!step) return null;
              const length = shownLength(steps, i);
              if (i + length <= first || i >= first + PAGE) return null;
              return (
                <i
                  key={i}
                  className={cn("note", step.v >= 112 && "accent", step.locks && "locked")}
                  style={{ left: `${((i - first) / PAGE) * 100}%`, width: `${(length / PAGE) * 100}%`, top: `${((top - step.d) / names.length) * 100}%`, "--v": 0.35 + (step.v / 127) * 0.65 }}
                >
                  {step.roll > 1 && <sup>×{step.roll}</sup>}
                </i>
              );
            })}
          </div>
        </div>
        <Velocities {...{ steps, first, onEdit }} />
      </div>
    </div>
  );
}

function Velocities({ steps, first, onEdit }) {
  const tag = useRef(null), count = useRef(0);
  function paint(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const i = first + Math.floor(((e.clientX - box.left) / box.width) * PAGE);
    const v = Math.round(127 - ((e.clientY - box.top) / box.height) * 126);
    if (i < first || i >= first + PAGE) return;
    onEdit((s) => (s[i] ? s.with(i, { ...s[i], v: Math.min(127, Math.max(1, v)) }) : s), tag.current);
  }
  return (
    <div className="velocities">
      <span>Velocity</span>
      <div
        aria-hidden="true"
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); tag.current = `velocity ${++count.current}`; paint(e); }}
        onPointerMove={(e) => tag.current && paint(e)}
        onPointerUp={() => (tag.current = null)}
        onPointerCancel={() => (tag.current = null)}
      >
        {Array.from({ length: PAGE }, (_, c) => {
          const s = steps[first + c];
          return <span key={c}>{s && <i className={s.v >= 112 ? "accent" : ""} style={{ height: `${(s.v / 127) * 100}%` }} />}</span>;
        })}
      </div>
    </div>
  );
}
