"use client";

import {
  animate,
  motion,
  useMotionValue,
  useReducedMotionConfig,
  useTransform,
} from "motion/react";
import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * A rotary control, as on a synth or an effects unit: drag it up or right to turn it up.
 *
 *   <Knob label="Cutoff" defaultValue={1200} min={20} max={20000} formatValue={(hz) => `${hz} Hz`} />
 *   <Knob label="Pan" bipolar min={-50} max={50} value={pan} onValueChange={setPan} />
 *
 * Drag up or right to raise it, down or left to lower it; hold Shift for fine control. When
 * it has focus, the arrow keys, Page Up and Page Down, Home and End, and the mouse wheel turn
 * it too. Double-click resets it to `resetValue` (the default value, or the centre of a
 * `bipolar` knob). A bipolar knob, for pan or detune, fills its arc from the centre and
 * catches there as you drag past. The value is controlled like any input, so a MIDI
 * controller can drive it: set `value` from its control-change messages.
 */

type KnobProps = Omit<React.ComponentProps<"div">, "defaultValue" | "onChange" | "children"> & {
  /** Names the knob, shown under it and read out by screen readers. */
  label: string;
  value?: number;
  defaultValue?: number;
  onValueChange?: (value: number) => void;
  /** Runs once a drag or key press has finished changing the value. */
  onValueCommit?: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Fills the arc from the centre, for values either side of zero such as pan. */
  bipolar?: boolean;
  /** The value a double-click returns to. */
  resetValue?: number;
  format?: Intl.NumberFormatOptions;
  locale?: string;
  /** Formats the value shown under the knob; overrides `format`. */
  formatValue?: (value: number) => string;
  /** Pixels of dragging that turn the knob through its whole range. Default 200. */
  sensitivity?: number;
  size?: "sm" | "md" | "lg";
  /** Hide the label and value under the knob, keeping the label for screen readers. */
  hideLabel?: boolean;
  disabled?: boolean;
};

const sizes = { sm: "size-10", md: "size-14", lg: "size-20" };

/** The sweep runs from 135° left of top, clockwise, to 135° right of top. */
const SWEEP = 270;
const START = -135;
const RADIUS = 42;

function point(degrees: number, radius: number) {
  const angle = (degrees * Math.PI) / 180;
  return { x: 50 + radius * Math.sin(angle), y: 50 - radius * Math.cos(angle) };
}

/** The arc between two angles, clockwise. */
function arc(from: number, to: number) {
  const start = point(Math.min(from, to), RADIUS);
  const end = point(Math.max(from, to), RADIUS);
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${RADIUS} ${RADIUS} 0 ${large} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function decimalsOf(step: number) {
  const text = String(step);
  return text.includes(".") ? (text.split(".")[1]?.length ?? 0) : 0;
}

function Knob({
  label,
  value: valueProp,
  defaultValue,
  onValueChange,
  onValueCommit,
  min = 0,
  max = 100,
  step = 1,
  bipolar = false,
  resetValue,
  format,
  locale,
  formatValue,
  sensitivity = 200,
  size = "md",
  hideLabel = false,
  disabled = false,
  className,
  onKeyDown,
  ...props
}: KnobProps) {
  const reduced = useReducedMotionConfig();
  const centre = (min + max) / 2;
  const initial = defaultValue ?? (bipolar ? centre : min);
  const [uncontrolled, setUncontrolled] = React.useState(initial);
  const value = valueProp ?? uncontrolled;
  const [dragging, setDragging] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const range = max - min || 1;
  const decimals = decimalsOf(step);

  const snap = React.useCallback(
    (raw: number) => {
      const stepped = Math.round((raw - min) / step) * step + min;
      return Number(Math.min(max, Math.max(min, stepped)).toFixed(decimals));
    },
    [min, max, step, decimals],
  );

  const latest = React.useRef(value);
  latest.current = value;
  const setValue = React.useCallback(
    (next: number) => {
      const snapped = snap(next);
      if (snapped === latest.current) return;
      latest.current = snapped;
      if (valueProp === undefined) setUncontrolled(snapped);
      onValueChange?.(snapped);
    },
    [snap, valueProp, onValueChange],
  );

  // The drawn position springs after the value, so even jumps from a MIDI controller glide.
  const fraction = (Math.min(max, Math.max(min, value)) - min) / range;
  const shown = useMotionValue(fraction);
  React.useEffect(() => {
    const controls = animate(
      shown,
      fraction,
      reduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 },
    );
    return () => controls.stop();
  }, [shown, fraction, reduced]);

  const centreFraction = bipolar ? 0.5 : 0;
  const fill = useTransform(shown, (f) => {
    const from = START + centreFraction * SWEEP;
    const to = START + f * SWEEP;
    return Math.abs(to - from) < 0.5 ? "" : arc(from, to);
  });
  const pointer = useTransform(shown, (f) => {
    const angle = START + f * SWEEP;
    const inner = point(angle, 14);
    const outer = point(angle, 27);
    return `M ${inner.x.toFixed(2)} ${inner.y.toFixed(2)} L ${outer.x.toFixed(2)} ${outer.y.toFixed(2)}`;
  });

  // Dragging: every pixel up or right adds range / sensitivity, a tenth of that with Shift.
  const drag = React.useRef<{ x: number; y: number; raw: number } | null>(null);
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.currentTarget.focus();
    drag.current = { x: event.clientX, y: event.clientY, raw: value };
    setDragging(true);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    const moved = state.y - event.clientY + (event.clientX - state.x);
    state.x = event.clientX;
    state.y = event.clientY;
    state.raw += (moved / sensitivity) * range * (event.shiftKey ? 0.1 : 1);
    state.raw = Math.min(max, Math.max(min, state.raw));
    // A bipolar knob catches at the centre.
    const caught = bipolar && Math.abs(state.raw - centre) < range * 0.025 ? centre : state.raw;
    setValue(caught);
  };
  const endDrag = () => {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    onValueCommit?.(latest.current);
  };

  // The wheel turns the knob only while it has focus, so scrolling past it never does.
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (disabled || document.activeElement !== element) return;
      event.preventDefault();
      setValue(latest.current + (event.deltaY < 0 ? step : -step) * (event.shiftKey ? 1 : 2));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [disabled, setValue, step]);

  const keys: Record<string, number> = {
    ArrowUp: step,
    ArrowRight: step,
    ArrowDown: -step,
    ArrowLeft: -step,
    PageUp: step * 10,
    PageDown: -step * 10,
  };

  const text = formatValue
    ? formatValue(value)
    : new Intl.NumberFormat(locale, { maximumFractionDigits: decimals, ...format }).format(value);

  return (
    <div
      data-slot="knob"
      data-dragging={dragging || undefined}
      data-disabled={disabled || undefined}
      className={cn(
        "inline-grid justify-items-center gap-1.5",
        disabled && "opacity-50",
        className,
      )}
      {...props}
    >
      <div
        ref={ref}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        aria-disabled={disabled || undefined}
        aria-orientation="vertical"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => {
          if (disabled) return;
          setValue(resetValue ?? initial);
          onValueCommit?.(latest.current);
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (disabled || event.defaultPrevented) return;
          const delta = keys[event.key];
          let next: number | undefined;
          if (delta !== undefined) next = latest.current + delta * (event.shiftKey ? 0.1 : 1);
          else if (event.key === "Home") next = min;
          else if (event.key === "End") next = max;
          if (next === undefined) return;
          event.preventDefault();
          setValue(next);
          onValueCommit?.(latest.current);
        }}
        className={cn(
          "relative shrink-0 cursor-ns-resize touch-none rounded-full outline-none select-none",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          disabled && "cursor-not-allowed",
          sizes[size],
        )}
      >
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="size-full overflow-visible"
          fill="none"
        >
          <path
            d={arc(START, START + SWEEP)}
            className="stroke-muted"
            strokeWidth={8}
            strokeLinecap="round"
          />
          {bipolar && (
            <line
              x1={50}
              y1={2}
              x2={50}
              y2={10}
              className="stroke-muted-foreground/50"
              strokeWidth={2}
            />
          )}
          <motion.path
            d={fill}
            className="stroke-primary"
            strokeWidth={8}
            strokeLinecap="round"
            animate={{ opacity: dragging ? 1 : 0.85 }}
          />
          <motion.g
            // The knob body is centred in its box, so scaling from the box centre keeps it in place.
            style={{ originX: 0.5, originY: 0.5 }}
            animate={{ scale: dragging ? 0.94 : 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 28 }}
          >
            <circle
              cx={50}
              cy={50}
              r={31}
              className="fill-surface stroke-border"
              strokeWidth={1.5}
            />
            <circle cx={50} cy={50} r={26} className="fill-muted/60" />
            <motion.path
              d={pointer}
              className="stroke-foreground"
              strokeWidth={4.5}
              strokeLinecap="round"
            />
          </motion.g>
        </svg>
      </div>
      {!hideLabel && (
        <div aria-hidden="true" className="grid justify-items-center leading-tight">
          <span className="text-xs text-muted-foreground">{label}</span>
          <span
            className={cn(
              "text-sm font-medium tabular-nums transition-colors duration-(--duration-fast)",
              dragging && "text-primary",
            )}
          >
            {text}
          </span>
        </div>
      )}
    </div>
  );
}

export { Knob, type KnobProps };
