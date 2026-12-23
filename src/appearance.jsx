import { memo, useLayoutEffect, useState } from "react";
import { Check, RotateCcw, Settings } from "lucide-react";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { Button } from "@/components/ui/button";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle";
import favicon from "./favicon.svg?raw";

// Rytvek's tints, plus the orange that is Cluster's own.
const TINTS = [["Coral", 5], ["Orange", 24], ["Amber", 38], ["Lime", 82], ["Mint", 155], ["Cyan", 185], ["Blue", 219], ["Violet", 270], ["Pink", 325]];
const AURORAS = ["Curtain", "Drift", "Horizon", "Off"];
const LIGHTS = ["var(--primary)", "var(--aurora-2)", "var(--aurora-3)"];
const KEY = "cluster.appearance";
const defaults = { hue: 24, aurora: "Curtain" };

function load() {
  try {
    const { hue, aurora } = JSON.parse(localStorage.getItem(KEY));
    if (Number.isInteger(hue) && hue >= 0 && hue <= 359 && AURORAS.includes(aurora)) return { hue, aurora };
  } catch {
    // Nothing saved, or storage is blocked.
  }
  return defaults;
}
// Blue and violet are lighter so dark button labels stay legible. Orange is deeper, or it turns to peach.
function tint(hue) {
  const near = (at, width) => Math.max(0, 1 - Math.abs(at - hue) / width);
  return `hsl(${hue} 100% ${Math.round(67 + 14 * near(240, 65) - 11 * near(24, 14))}%)`;
}

/** The header: title with its aurora, the project name, whatever is passed in, and the appearance settings. */
export const Header = memo(function Header({ project, children }) {
  const [settings, setSettings] = useState(load), { hue, aurora } = settings;
  const set = (change) => setSettings((s) => ({ ...s, ...change }));
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    style.setProperty("--hue", hue);
    style.setProperty("--primary", tint(hue));
    document.querySelector("link[rel=icon]").href = `data:image/svg+xml,${encodeURIComponent(favicon.replace("#ff6a1a", tint(hue)))}`;
  }, [hue]);
  useLayoutEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // The choice lasts until the page closes.
    }
  }, [settings]);
  return (
    <header className="top">
      <h1>
        {aurora !== "Off" && (
          <AuroraBackground className="titleLights" aria-hidden="true" variant={aurora.toLowerCase()} intensity={aurora === "Curtain" ? 0.59 : 0.49} colors={LIGHTS} />
        )}
        cluster
      </h1>
      <span className="projectName" title={project}>{project}</span>
      <i className="hatch" aria-hidden="true" />
      {children}
      <Popover>
        <PopoverTrigger asChild><Button size="sm" variant="outline" aria-label="Appearance" title="Appearance"><Settings /></Button></PopoverTrigger>
        <PopoverContent align="end" className="appearance" aria-label="Appearance">
          <div className="appearanceRow"><h3>Tint</h3><output>{TINTS.find(([, h]) => h === hue)?.[0] ?? "Custom"} {hue}°</output></div>
          <div className="swatches" role="group" aria-label="Tint">
            {TINTS.map(([name, h]) => (
              <button type="button" key={name} aria-label={name} title={name} aria-pressed={h === hue} style={{ background: tint(h) }} onClick={() => set({ hue: h })}>
                {h === hue && <Check />}
              </button>
            ))}
          </div>
          <Slider className="hueSlider" aria-label="Hue" min={0} max={359} value={[hue]} formatValue={(v) => `${v}°`} onValueChange={([v]) => set({ hue: v })} />
          <h3>Title aurora</h3>
          <ToggleGroup type="single" size="sm" variant="outline" aria-label="Title aurora" value={aurora} onValueChange={(v) => v && set({ aurora: v })}>
            {AURORAS.map((name) => <ToggleGroupItem key={name} value={name}>{name}</ToggleGroupItem>)}
          </ToggleGroup>
          <div className="appearanceRow">
            <Button size="sm" variant="ghost" onClick={() => setSettings(defaults)}><RotateCcw />Reset</Button>
            <PopoverClose asChild><Button size="sm">Done</Button></PopoverClose>
          </div>
        </PopoverContent>
      </Popover>
    </header>
  );
});
