"use client";

import { useReducedMotionConfig } from "motion/react";
import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Soft light that drifts slowly behind a hero or a section.
 *
 *   <AuroraBackground className="rounded-2xl p-16">
 *     <h1>Good evening</h1>
 *   </AuroraBackground>
 *
 * Three shapes: "drift" is pools of colour that wander, "curtain" is tall rays that sway like
 * northern lights, and "horizon" glows from the bottom edge. The colours follow your theme,
 * or pass your own with `colors`. Turn `intensity` down if the text on top gets hard to read.
 *
 * It only moves, never repaints, so it's light to run. With reduced motion, or `paused`, it
 * stays still. Screen readers skip it.
 */

type AuroraVariant = "drift" | "curtain" | "horizon";

type Light = {
  /** Place and size, in percent of the background: left, top, width, height. */
  box: [number, number, number, number];
  /** How far it wanders, in percent of itself. */
  x: number;
  y: number;
  turn?: number;
  /** Seconds there and back. */
  time: number;
};

const lights: Record<AuroraVariant, Light[]> = {
  drift: [
    { box: [-20, -45, 85, 130], x: 22, y: 14, time: 23 },
    { box: [40, -35, 80, 120], x: -24, y: 18, time: 29 },
    { box: [5, 25, 80, 120], x: 18, y: -20, time: 26 },
    { box: [50, 35, 70, 110], x: -20, y: -16, time: 33 },
  ],
  curtain: [
    { box: [-4, -40, 26, 150], x: 45, y: 4, turn: 14, time: 17 },
    { box: [14, -55, 20, 150], x: -50, y: 8, turn: 10, time: 22 },
    { box: [30, -35, 28, 140], x: 40, y: -5, turn: 16, time: 19 },
    { box: [50, -50, 20, 150], x: -55, y: 6, turn: 11, time: 25 },
    { box: [64, -40, 28, 145], x: 35, y: 5, turn: 15, time: 21 },
    { box: [84, -55, 22, 150], x: -45, y: -6, turn: 12, time: 18 },
  ],
  horizon: [
    { box: [-25, 45, 150, 110], x: 5, y: -8, time: 24 },
    { box: [-15, 62, 80, 80], x: 28, y: -10, time: 28 },
    { box: [40, 60, 80, 85], x: -28, y: -12, time: 31 },
  ],
};

// React puts this in the head once, however many there are on the page.
const keyframes = `
@keyframes eira-aurora {
  from { transform: translate3d(0, 0, 0) scale(1); }
  50% { transform: translate3d(calc(var(--x) * 0.4), var(--y), 0) scale(1.15); }
  to { transform: translate3d(var(--x), calc(var(--y) * -0.5), 0) scale(0.92); }
}`;

type AuroraBackgroundProps = React.ComponentProps<"div"> & {
  /** Default "drift". */
  variant?: AuroraVariant;
  /** Any CSS colours, used in turn. Default: three from your theme. */
  colors?: string[];
  /** How strong the light is, from 0 to 1. Default 0.45. */
  intensity?: number;
  /** 2 is twice as fast, 0.5 half as fast. Default 1. */
  speed?: number;
  /** Holds it still, for a pause button. */
  paused?: boolean;
};

function AuroraBackground({
  variant = "drift",
  colors = ["var(--primary)", "var(--chart-5)", "var(--chart-3)"],
  intensity = 0.45,
  speed = 1,
  paused = false,
  className,
  children,
  ...props
}: AuroraBackgroundProps) {
  const reduced = useReducedMotionConfig();
  return (
    <div
      data-slot="aurora-background"
      data-variant={variant}
      className={cn("relative isolate overflow-hidden", className)}
      {...props}
    >
      <style href="eira-aurora" precedence="default">
        {keyframes}
      </style>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{ opacity: intensity }}
      >
        {lights[variant].map(({ box: [left, top, width, height], x, y, turn, time }, index) => {
          const color = colors[index % colors.length] ?? "var(--primary)";
          return (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: the lights never change places
              key={index}
              className="absolute"
              style={{
                left: `${left}%`,
                top: `${top}%`,
                width: `${width}%`,
                height: `${height}%`,
                rotate: turn ? `${turn}deg` : undefined,
              }}
            >
              <div
                data-slot="aurora-light"
                className="size-full motion-reduce:animate-none!"
                style={
                  {
                    "--x": `${x}%`,
                    "--y": `${y}%`,
                    // Falls off slowly at first, so it has no visible edge.
                    backgroundImage: `radial-gradient(closest-side, ${color}, color-mix(in oklab, ${color} 45%, transparent) 45%, color-mix(in oklab, ${color} 12%, transparent) 75%, transparent)`,
                    animation:
                      reduced || speed <= 0
                        ? undefined
                        : `eira-aurora ${time / 2 / speed}s ease-in-out ${-(index * 5) / speed}s infinite alternate ${paused ? "paused" : "running"}`,
                  } as React.CSSProperties
                }
              />
            </div>
          );
        })}
      </div>
      {children}
    </div>
  );
}

export { AuroraBackground, type AuroraBackgroundProps, type AuroraVariant };
