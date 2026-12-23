import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Cable } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pick } from "./controls.jsx";

/** MIDI devices: notes in, and the clock's direction. Asks for permission only when used. */
export function MidiDevices({ audio, sync, onLit }) {
  const { access, denied, inputs, outputs, route } = useSyncExternalStore(sync.subscribe, () => sync.state);
  const [id, setId] = useState("off"), [channel, setChannel] = useState("0");
  const chosen = useRef(channel);
  chosen.current = channel;

  const input = inputs.some(([key]) => key === id) ? access.inputs.get(id) : null;
  useEffect(() => {
    if (!input) return;
    const lit = new Set();
    const receive = ({ data }) => {
      const [status, a, b] = data, kind = status & 0xf0;
      if (status >= 0xf0 || data.length < 3 || (+chosen.current && (status & 15) + 1 !== +chosen.current)) return;
      audio.midi(status, a, b);
      if (kind !== 0x90 && kind !== 0x80) return;
      if (kind === 0x90 && b) lit.add(a);
      else lit.delete(a);
      onLit([...lit]);
    };
    input.addEventListener("midimessage", receive);
    input.open().catch(() => sync.say("That MIDI input could not be opened. Another app may be using it."));
    return () => {
      input.removeEventListener("midimessage", receive);
      if (lit.size) audio.midi(0xb0, 123, 0);
      onLit([]);
    };
  }, [input, channel, audio, sync, onLit]);

  if (!navigator.requestMIDIAccess) return <span className="hint">This browser has no MIDI. Use Chrome, Edge or Firefox.</span>;
  if (!access)
    return (
      <Button variant="outline" size="sm" onClick={async () => { const first = await sync.connect(); if (first) setId(first); }}>
        <Cable />{denied ? "MIDI blocked, try again" : "Connect MIDI"}
      </Button>
    );
  const clocks = [["internal", "Internal"], ...inputs.map(([key, name]) => [`in:${key}`, `Follow ${name}`]), ...outputs.map(([key, name]) => [`out:${key}`, `Send to ${name}`])];
  return (
    <>
      <Pick label="Notes in" value={input ? id : "off"} onChange={setId} options={[["off", inputs.length ? "Off" : "No inputs found"], ...inputs]} />
      <Pick label="Channel" className="narrow" value={channel} onChange={setChannel} options={[[0, "All"], ...Array.from({ length: 16 }, (_, i) => [i + 1, String(i + 1)])]} />
      <Pick label="Clock" className="wide" value={route || "internal"} onChange={(v) => sync.setRoute(v === "internal" ? "" : v)} options={clocks} />
    </>
  );
}
