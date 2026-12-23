import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const WHITE = [0, 2, 4, 5, 7, 9, 11], TYPED = "awsedftgyhujk";

/** Plays by pointer and computer keys. Keys of the chosen scale carry a mark. */
export function Keyboard({ audio, inScale, midiLit, children }) {
  const [base, setBase] = useState(48), [lit, setLit] = useState([]);
  const [octaves, setOctaves] = useState(() => (innerWidth < 640 ? 1 : 3));
  const held = useRef(new Map()), box = useRef(null), latest = useRef({});
  const show = () => setLit([...held.current.values()].filter((n) => n !== null));
  const on = (id, note) => {
    const old = held.current.get(id);
    if (old === note) return;
    if (note !== null) audio.midi(0x90, note, 100); // before the old note off, so sliding is legato
    if (old != null) audio.midi(0x80, old, 0);
    held.current.set(id, note);
    show();
  };
  const off = (id) => {
    const note = held.current.get(id);
    if (!held.current.delete(id)) return;
    if (note !== null) audio.midi(0x80, note, 0);
    show();
  };
  const releaseAll = () => { for (const id of [...held.current.keys()]) off(id); };
  const shift = (by) => { releaseAll(); setBase((b) => Math.min(84, Math.max(12, b + by * 12))); };
  latest.current = { on, off, shift, base, releaseAll };

  useEffect(() => {
    const down = (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input,[role=listbox],[role=combobox],[role=dialog]")) return;
      const key = e.key.toLowerCase(), i = key.length === 1 ? TYPED.indexOf(key) : -1;
      if (key === "z") latest.current.shift(-1);
      else if (key === "x") latest.current.shift(1);
      else if (i >= 0) latest.current.on(e.code, latest.current.base + i);
    };
    const up = (e) => latest.current.off(e.code);
    const blur = () => latest.current.releaseAll();
    const resize = () => setOctaves(innerWidth < 640 ? 1 : 3);
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("blur", blur);
    addEventListener("resize", resize);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      removeEventListener("blur", blur);
      removeEventListener("resize", resize);
    };
  }, []);

  const under = (e) => {
    const key = document.elementFromPoint(e.clientX, e.clientY)?.closest(".key");
    return key && box.current.contains(key) ? +key.dataset.note : null;
  };
  const whites = octaves * 7 + 1;
  return (
    <section className="panel keyboard" aria-label="Keyboard">
      <div className="bar">
        <h2>Keyboard</h2>
        <div className="stepper">
          <Button size="sm" variant="ghost" aria-label="Octave down" onClick={() => shift(-1)}><Minus /></Button>
          <output>C{base / 12 - 1}</output>
          <Button size="sm" variant="ghost" aria-label="Octave up" onClick={() => shift(1)}><Plus /></Button>
        </div>
        {children}
        <span className="hint">A to K play, Z and X change octave, Space starts the sequencer</span>
      </div>
      <div
        className="keys"
        ref={box}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); on(e.pointerId, under(e)); }}
        onPointerMove={(e) => held.current.has(e.pointerId) && on(e.pointerId, under(e))}
        onPointerUp={(e) => off(e.pointerId)}
        onPointerCancel={(e) => off(e.pointerId)}
      >
        {Array.from({ length: octaves * 12 + 1 }, (_, i) => {
          const at = WHITE.indexOf(i % 12), black = at < 0, note = base + i;
          const column = Math.floor(i / 12) * 7 + (black ? WHITE.indexOf((i % 12) - 1) + 1 : at);
          return (
            <div
              key={note}
              data-note={note}
              className={cn("key", black && "black", inScale(note) && "scale", (lit.includes(note) || midiLit.includes(note)) && "on")}
              style={{ width: `${(100 / whites) * (black ? 0.6 : 1)}%`, left: `${(100 / whites) * (column - (black ? 0.3 : 0))}%` }}
            />
          );
        })}
      </div>
    </section>
  );
}
