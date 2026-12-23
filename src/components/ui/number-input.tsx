"use client";

import { useAnimate, useReducedMotionConfig } from "motion/react";
import * as React from "react";
import { useFieldControlProps, useShakeOnInvalid } from "@/components/ui/field";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A number field with − and + buttons (hold to repeat), arrow-key stepping and an optional
 * handle you drag sideways to scrub the value. It shows the number formatted for the locale
 * (currency, units, grouping) and switches to plain digits while you edit.
 *
 *   <Field>
 *     <FieldLabel>Price</FieldLabel>
 *     <NumberInput defaultValue={24} min={0} step={0.5}
 *       formatOptions={{ style: "currency", currency: "EUR" }} />
 *   </Field>
 */

type NumberInputProps = Omit<
  React.ComponentProps<"input">,
  "value" | "defaultValue" | "onChange" | "size" | "type" | "min" | "max" | "step" | "children"
> & {
  value?: number | null;
  defaultValue?: number | null;
  /** Called with the new number, or null when the field is emptied. */
  onValueChange?: (value: number | null) => void;
  min?: number;
  max?: number;
  /** How much the buttons and arrow keys change the value. Shift steps ten times as far. */
  step?: number;
  /** How the value is shown when the field isn't being edited, e.g. `{ style: "currency", currency: "EUR" }`. */
  formatOptions?: Intl.NumberFormatOptions;
  /** Locale for formatting and parsing. Defaults to the browser's. */
  locale?: string;
  /** Show a handle that changes the value when dragged sideways. */
  scrub?: boolean;
  size?: "sm" | "md" | "lg";
  /** Classes for the outer wrapper. */
  wrapperClassName?: string;
};

const sizes = {
  sm: { wrapper: "h-8 text-sm", button: "w-7" },
  md: { wrapper: "h-10 text-sm", button: "w-8" },
  lg: { wrapper: "h-12 text-base rounded-lg", button: "w-10" },
} as const;

/** Pixels of drag per step while scrubbing. */
const SCRUB_DISTANCE = 4;

function decimalsOf(step: number) {
  const text = String(step);
  return text.includes(".") ? (text.split(".")[1]?.length ?? 0) : 0;
}

/** The locale's decimal separator and the characters to ignore when parsing (grouping, spaces). */
function separators(locale?: string) {
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  return {
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
    group: parts.find((part) => part.type === "group")?.value ?? ",",
  };
}

function parse(text: string, locale?: string): number | null {
  const { decimal, group } = separators(locale);
  const cleaned = text
    .replaceAll(group, "")
    .replace(/[\s  ]/g, "")
    .replace(decimal, ".")
    .replace(/[^\d.+-]/g, "");
  if (cleaned === "" || cleaned === "-" || cleaned === ".") return null;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : null;
}

function NumberInput({
  value: valueProp,
  defaultValue = null,
  onValueChange,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  step = 1,
  formatOptions,
  locale,
  scrub = false,
  size = "md",
  className,
  wrapperClassName,
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: NumberInputProps) {
  const controlProps = useFieldControlProps(props);
  const invalid = controlProps["aria-invalid"] === true || controlProps["aria-invalid"] === "true";
  const disabled = !!controlProps.disabled;
  const readOnly = !!controlProps.readOnly;
  const shake = useShakeOnInvalid<HTMLDivElement>(invalid);
  const [textScope, animate] = useAnimate<HTMLInputElement>();
  const reducedMotion = useReducedMotionConfig();

  const [uncontrolled, setUncontrolled] = React.useState(defaultValue);
  const value = valueProp === undefined ? uncontrolled : valueProp;
  // The text being typed; null while not editing, when the formatted value is shown instead.
  const [draft, setDraft] = React.useState<string | null>(null);

  const decimals = decimalsOf(step);
  const display = React.useMemo(
    () => new Intl.NumberFormat(locale, formatOptions),
    [locale, formatOptions],
  );
  const plain = React.useMemo(
    () => new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 20 }),
    [locale],
  );

  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const round = (n: number) => Number(n.toFixed(Math.max(decimals, 0)));

  function commit(next: number | null) {
    const settled = next === null ? null : clamp(round(next));
    if (settled !== value) {
      if (valueProp === undefined) setUncontrolled(settled);
      onValueChange?.(settled);
    }
    return settled;
  }

  /** Nudges the text up or down with the step, or bumps it back when it hits a limit. */
  function nudge(direction: 1 | -1, blocked: boolean) {
    if (reducedMotion || !textScope.current) return;
    animate(
      textScope.current,
      blocked ? { x: [0, direction * 3, 0] } : { y: [direction * -5, 0], opacity: [0.5, 1] },
      blocked ? { duration: 0.2, ease: "easeOut" } : spring.snappy,
    );
  }

  function stepBy(direction: 1 | -1, multiplier = 1) {
    if (disabled || readOnly) return;
    const base = draft !== null ? (parse(draft, locale) ?? value) : value;
    const start = base ?? (min > Number.NEGATIVE_INFINITY ? min : 0);
    const target = base === null ? start : start + direction * step * multiplier;
    const settled = commit(target);
    if (draft !== null && settled !== null) setDraft(plain.format(settled));
    nudge(direction, settled === base);
  }

  // Press and hold a button to keep stepping, faster after a short pause.
  const repeat = React.useRef<{ timeout?: number; interval?: number }>({});
  const stopRepeat = React.useCallback(() => {
    window.clearTimeout(repeat.current.timeout);
    window.clearInterval(repeat.current.interval);
  }, []);
  React.useEffect(() => stopRepeat, [stopRepeat]);
  // The latest stepBy, so the repeating timer always steps from the current value.
  const stepRef = React.useRef(stepBy);
  stepRef.current = stepBy;

  function startRepeat(direction: 1 | -1, event: React.PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    stepRef.current(direction, event.shiftKey ? 10 : 1);
    stopRepeat();
    repeat.current.timeout = window.setTimeout(() => {
      repeat.current.interval = window.setInterval(() => stepRef.current(direction), 60);
    }, 400);
  }

  // Drag the handle sideways to scrub.
  const scrubStart = React.useRef<{ x: number; value: number } | null>(null);

  const atMin = value !== null && value <= min;
  const atMax = value !== null && value >= max;
  const valueText = value === null ? undefined : display.format(value);

  const stepButton = (direction: 1 | -1) => (
    <button
      type="button"
      tabIndex={-1}
      aria-label={direction > 0 ? "Increase" : "Decrease"}
      disabled={disabled || readOnly || (direction > 0 ? atMax : atMin)}
      onPointerDown={(event) => startRepeat(direction, event)}
      onPointerUp={stopRepeat}
      onPointerLeave={stopRepeat}
      onPointerCancel={stopRepeat}
      // Keyboard and assistive tech click without pointer events.
      onClick={(event) => {
        if (event.detail === 0) stepBy(direction);
      }}
      className={cn(
        "grid h-full shrink-0 cursor-pointer place-items-center text-muted-foreground select-none",
        "transition-[background-color,color,scale] duration-(--duration-fast) ease-(--ease-smooth)",
        "hover:bg-accent hover:text-accent-foreground active:[&>svg]:scale-75",
        "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
        sizes[size].button,
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        className="size-4 [transition:scale_var(--duration-slow)_var(--ease-spring)]"
      >
        <path d={direction > 0 ? "M8 3.5v9M3.5 8h9" : "M3.5 8h9"} />
      </svg>
    </button>
  );

  return (
    <div
      ref={shake}
      data-slot="number-input"
      data-disabled={disabled || undefined}
      className={cn(
        "group/number flex w-full min-w-0 items-stretch overflow-hidden rounded-md border border-input bg-surface text-surface-foreground shadow-xs",
        "transition-[border-color,box-shadow,background-color] duration-(--duration-fast) ease-(--ease-smooth)",
        "hover:border-ring/60 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/25",
        "has-aria-invalid:border-destructive has-aria-invalid:has-focus-visible:ring-destructive/20",
        "data-disabled:cursor-not-allowed data-disabled:bg-muted data-disabled:opacity-60 data-disabled:shadow-none",
        sizes[size].wrapper,
        wrapperClassName,
      )}
    >
      {scrub && (
        <span
          aria-hidden="true"
          title="Drag to change"
          onPointerDown={(event) => {
            if (disabled || readOnly || event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            scrubStart.current = {
              x: event.clientX,
              value: value ?? (min > Number.NEGATIVE_INFINITY ? min : 0),
            };
          }}
          onPointerMove={(event) => {
            const start = scrubStart.current;
            if (!start) return;
            const steps = Math.round((event.clientX - start.x) / SCRUB_DISTANCE);
            commit(start.value + steps * step * (event.shiftKey ? 10 : 1));
          }}
          onPointerUp={() => {
            scrubStart.current = null;
          }}
          onPointerCancel={() => {
            scrubStart.current = null;
          }}
          className={cn(
            "grid w-7 shrink-0 cursor-ew-resize touch-none place-items-center border-r text-muted-foreground",
            "transition-colors duration-(--duration-fast) hover:bg-accent hover:text-accent-foreground active:bg-accent",
            "group-data-disabled/number:pointer-events-none",
          )}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
          >
            <path d="m5 5-3 3 3 3M11 5l3 3-3 3" />
          </svg>
        </span>
      )}
      <input
        ref={textScope}
        type="text"
        inputMode={decimals > 0 || min < 0 ? "decimal" : "numeric"}
        role="spinbutton"
        autoComplete="off"
        spellCheck={false}
        aria-valuenow={value ?? undefined}
        aria-valuemin={Number.isFinite(min) ? min : undefined}
        aria-valuemax={Number.isFinite(max) ? max : undefined}
        aria-valuetext={valueText}
        value={draft ?? (value === null ? "" : display.format(value))}
        onFocus={(event) => {
          setDraft(value === null ? "" : plain.format(value));
          onFocus?.(event);
        }}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => {
          if (draft !== null) commit(parse(draft, locale));
          setDraft(null);
          onBlur?.(event);
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.defaultPrevented) return;
          const multiplier = event.shiftKey ? 10 : 1;
          if (event.key === "ArrowUp") {
            event.preventDefault();
            stepBy(1, multiplier);
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            stepBy(-1, multiplier);
          } else if (event.key === "PageUp") {
            event.preventDefault();
            stepBy(1, 10);
          } else if (event.key === "PageDown") {
            event.preventDefault();
            stepBy(-1, 10);
          } else if (event.key === "Home" && Number.isFinite(min)) {
            event.preventDefault();
            const settled = commit(min);
            setDraft(settled === null ? "" : plain.format(settled));
          } else if (event.key === "End" && Number.isFinite(max)) {
            event.preventDefault();
            const settled = commit(max);
            setDraft(settled === null ? "" : plain.format(settled));
          } else if (event.key === "Enter" && draft !== null) {
            const settled = commit(parse(draft, locale));
            setDraft(settled === null ? "" : plain.format(settled));
          }
        }}
        className={cn(
          "w-full min-w-0 flex-1 bg-transparent px-3 tabular-nums outline-none",
          "placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground",
          "disabled:cursor-not-allowed",
          className,
        )}
        {...controlProps}
      />
      <div className="flex shrink-0 items-stretch border-l">
        {stepButton(-1)}
        <span aria-hidden="true" className="w-px bg-border" />
        {stepButton(1)}
      </div>
    </div>
  );
}

export { NumberInput, type NumberInputProps };
