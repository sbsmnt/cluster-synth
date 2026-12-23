import { useState } from "react";
import { Info } from "lucide-react";
import { Knob } from "@/components/ui/knob";
import { Field, FieldLabel } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { delaySeconds } from "./delay.js";
import { FX } from "./effects.js";
import { blurTime } from "./flux.js";
import { PARAMS as VOICE } from "./voice.js";

const PARAMS = { ...VOICE, ...FX };

export const DESTINATIONS = ["Off", "Timbre", "Harm", "Morph", "Cutoff"];
export const SHAPES = ["Triangle", "Sine", "Square", "Random"];
export const SYNCS = ["Free", "1/64", "1/32", "1/16", "1/8 T", "1/16 D", "1/8", "1/4 T", "1/8 D", "1/4", "1/2 T", "1/2", "1 bar"];
const STACKS = ["Unison", "Seconds", "Thirds", "Fourths", "Fifths"];

const ms = (v) => (v < 1000 ? `${v} ms` : `${(v / 1000).toFixed(2)} s`);
const hertz = (v) => (v < 1000 ? `${v} Hz` : `${(v / 1000).toFixed(1)} kHz`);
const lowCut = (v) => (v <= 20 ? "Off" : hertz(v));
const percent = (v) => `${Math.round(v / 10)}%`;
const signed = (v, digits, unit) => `${v > 0 ? "+" : ""}${v.toFixed(digits)}${unit}`;
const rate = (sync) => (v, params) => (params[sync] ? SYNCS[params[sync]] : `${(v / 1000).toFixed(2)} Hz`);
export const INFO = {
  timbre: { label: "Timbre", bipolar: true, step: 5, text: (v) => (Math.abs(v - 500) <= 10 ? "Clean" : v < 500 ? `PM ${Math.round((500 - v) / 5)}%` : `X-mod ${Math.round((v - 500) / 5)}%`) },
  harm: { label: "Harm", bipolar: true, step: 5, text: (v) => (v < 500 ? `±${((500 - v) * 0.024).toFixed(1)} st` : STACKS[Math.trunc((v / 1000 - 0.5) * 9.99)]) },
  morph: { label: "Morph", step: 5, text: (v) => `Wave ${(1 + v * 0.015).toFixed(1)}` },
  seed: { label: "Seed", text: (v) => String(v + 1) },
  attack: { label: "Attack", text: ms },
  release: { label: "Release", text: ms },
  cutoff: { label: "Cutoff", text: hertz },
  reso: { label: "Reso", step: 5, text: percent },
  gain: { label: "Gain", bipolar: true, step: 100, text: (v) => signed(v / 1000, 1, " dB") },
  envAmount: { label: "Amount", bipolar: true, text: (v) => signed(v, 0, "%") },
  envAttack: { label: "Attack", text: ms },
  envDecay: { label: "Decay", text: ms },
  lfoRate: { label: "Speed", text: rate("lfoSync") },
  lfoAmount: { label: "Amount", step: 5, text: percent },
  lfo2Rate: { label: "Speed", text: rate("lfo2Sync") },
  lfo2Amount: { label: "Amount", step: 5, text: percent },
  fluxBlur: { label: "Blur", step: 5, text: (v) => (v >= 1000 ? "Hold" : ms(Math.round(blurTime(v) * 1000))) },
  fluxWander: { label: "Wander", step: 5, text: (v) => (!v ? "Still" : v <= 500 ? `±${Math.round(v / 10)} ct` : `Cloud ${Math.round(v / 5 - 100)}%`) },
  fluxTone: { label: "Tone", bipolar: true, step: 5, text: (v) => signed((v - 500) / 5, 0, "%") },
  fluxLevel: { label: "Level", step: 5, text: (v) => (v ? signed(20 * Math.log10(v / 500), 1, " dB") : "Off") },
  fluxMix: { label: "Mix", step: 5, text: percent },
  delayTime: { label: "Time", text: (v, params) => ms(Math.round(delaySeconds(params, params.bpm) * 1000)) },
  delayFeedback: { label: "Repeats", step: 5, text: percent },
  delayDrive: { label: "Drive", step: 5, text: percent },
  delayDrift: { label: "Drift", step: 5, text: percent },
  delayLowCut: { label: "Low cut", text: lowCut },
  delayHighCut: { label: "High cut", text: hertz },
  delayMix: { label: "Mix", step: 5, text: percent },
  reverbDecay: { label: "Decay", text: (v) => `${(v / 1000).toFixed(1)} s` },
  reverbSize: { label: "Size", step: 5, text: percent },
  reverbMotion: { label: "Motion", step: 5, text: percent },
  reverbFuzz: { label: "Fuzz", step: 5, text: percent },
  reverbLowCut: { label: "Low cut", text: lowCut },
  reverbHighCut: { label: "High cut", text: hertz },
  reverbMix: { label: "Mix", step: 5, text: percent },
};

// Knob travel. Times, cutoff and rates turn logarithmically, as the device's encoders do.
const TRAVEL = 1000;
export function toPosition(id, v) {
  const { min, max, curve } = PARAMS[id];
  return (TRAVEL * Math.log((v + curve) / (min + curve))) / Math.log((max + curve) / (min + curve));
}
export function toValue(id, position) {
  const { min, max, curve } = PARAMS[id];
  return Math.round((min + curve) * ((max + curve) / (min + curve)) ** (position / TRAVEL) - curve);
}

export function ParamKnob({ id, params, set, size = "md", disabled }) {
  const { min, max, def, curve } = PARAMS[id], { label, bipolar, step = 1, text } = INFO[id];
  const value = params[id], curved = curve !== undefined;
  // Several positions can round to one value, so the knob keeps its own place.
  const [place, setPlace] = useState(0);
  const position = curved && toValue(id, place) !== value ? toPosition(id, value) : place;
  return (
    <Knob
      label={label}
      size={size}
      disabled={disabled}
      bipolar={bipolar}
      className="param"
      {...(curved
        ? { min: 0, max: TRAVEL, step: 5, value: position, resetValue: toPosition(id, def) }
        : { min, max, step, value, resetValue: def })}
      formatValue={() => text(value, params)}
      onValueChange={(v) => {
        if (curved) setPlace(v);
        set(id, curved ? toValue(id, v) : v);
      }}
    />
  );
}

/** A label with a button that explains the setting. Without `help` it is just the label. */
export function Explained({ name, help, children }) {
  if (!help) return children;
  return (
    <div className="explained">
      {children}
      <Popover>
        <PopoverTrigger className="info" aria-label={`About ${name}`}><Info aria-hidden="true" /></PopoverTrigger>
        <PopoverContent side="top" align="start" sideOffset={10} className="help" aria-label={`About ${name}`}>
          <strong>{name}</strong>
          {help.map((text) => <p key={text}>{text}</p>)}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** A labelled select. `options` are [value, label, description?] rows. */
export function Pick({ label, help, value, options, onChange, className, disabled }) {
  return (
    <Field className={"pick " + (className ?? "")}>
      <Explained name={label} help={help}><FieldLabel>{label}</FieldLabel></Explained>
      <Select value={String(value)} onValueChange={(v) => v !== "" && onChange(v)} disabled={disabled}>
        <SelectTrigger size="sm"><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-80">
          {options.map(([v, text, description]) => (
            <SelectItem key={v} value={String(v)} description={description}>{text}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
export const listed = (names) => names.map((name, i) => [i, name]);
