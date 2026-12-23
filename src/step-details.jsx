import { useRef } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle";
import { INFO, toPosition, toValue } from "./controls.jsx";
import { PARAMS } from "./voice.js";
import { LOCKABLE } from "./sequencer.js";

const lengthText = (v) => `${v} ${v === 1 ? "step" : "steps"}`;

/** Velocity, length, repeats and parameter locks of one note. */
export function StepDetails({ target, step, name, limit, params, onChange, onRemove, onClose }) {
  const anchor = useRef(null);
  anchor.current = { getBoundingClientRect: () => target.rect };
  const change = (values, tag) => onChange({ ...step, ...values }, tag);
  const lock = (id, value) => {
    const locks = { ...step.locks };
    if (value === null) delete locks[id];
    else locks[id] = value;
    change({ locks: Object.keys(locks).length ? locks : undefined }, `lock ${id}`);
  };
  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        side="bottom"
        className="details"
        aria-label={`${name}, step ${target.i + 1}`}
        onCloseAutoFocus={(e) => { e.preventDefault(); target.from?.focus(); }}
      >
        <header>
          <strong>{name}</strong>
          <span>Step {target.i + 1}</span>
          <Button size="sm" variant="ghost" aria-label="Remove note" onClick={onRemove}><Trash2 /></Button>
        </header>
        <div className="line">
          <span>Velocity</span><output>{step.v}</output>
          <Slider aria-label="Velocity" min={1} max={127} value={[step.v]} onValueChange={([v]) => change({ v }, "velocity")} />
        </div>
        <div className="line">
          <span>Length</span><output>{lengthText(step.len)}</output>
          <Slider aria-label="Length" min={0.25} max={Math.min(16, limit)} step={0.25} value={[step.len]} formatValue={lengthText} onValueChange={([len]) => change({ len }, "length")} />
        </div>
        <div className="line">
          <span>Repeats</span>
          <ToggleGroup type="single" size="sm" aria-label="Repeats inside the step" value={String(step.roll)} onValueChange={(v) => v && change({ roll: +v })}>
            {[1, 2, 3, 4].map((n) => <ToggleGroupItem key={n} value={String(n)}>×{n}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <h3>Locks</h3>
        <p>Set a different sound for this note only.</p>
        {LOCKABLE.map((id) => {
          const on = step.locks && id in step.locks, value = on ? step.locks[id] : params[id];
          const { min, max, curve } = PARAMS[id], curved = curve !== undefined;
          return (
            <div className="line lock" key={id} data-on={on || undefined}>
              <span>{INFO[id].label}</span><output>{INFO[id].text(value, params)}</output>
              <Switch size="sm" aria-label={`Lock ${INFO[id].label}`} checked={!!on} onCheckedChange={(c) => lock(id, c ? params[id] : null)} />
              {on && (
                <Slider
                  aria-label={`${INFO[id].label} lock`}
                  min={curved ? 0 : min} max={curved ? 1000 : max} step={5}
                  value={[curved ? toPosition(id, value) : value]}
                  formatValue={() => INFO[id].text(value, params)}
                  onValueChange={([v]) => lock(id, curved ? toValue(id, v) : v)}
                />
              )}
            </div>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
