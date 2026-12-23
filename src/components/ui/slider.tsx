"use client";

import * as SliderPrimitive from "@radix-ui/react-slider";
import * as React from "react";
import { useField, useFieldControlProps, useShakeOnInvalid } from "@/components/ui/field";
import { cn } from "@/lib/utils";

type SliderProps = React.ComponentProps<typeof SliderPrimitive.Root> & {
  /** Show the value in a bubble above the thumb while it's hovered, focused or dragged. */
  showValue?: boolean;
  /** Formats the value in the bubble and for screen readers, e.g. `(v) => \`${v}%\``. */
  formatValue?: (value: number) => string;
  /** Accessible names for each thumb of a range, e.g. `["Minimum", "Maximum"]`. `aria-label` or `aria-labelledby` names a single thumb. */
  thumbLabels?: string[];
};

function mergeRefs<T>(...refs: (React.Ref<T> | undefined)[]) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    }
  };
}

/**
 * Picks a number, or a range with two thumbs, by dragging or with the arrow keys.
 *
 *   <Slider defaultValue={[40]} aria-label="Volume" showValue />
 *   <Slider
 *     defaultValue={[20, 80]}
 *     thumbLabels={["Minimum", "Maximum"]}
 *     formatValue={(value) => `€${value}`}
 *   />
 *
 * The thumb grows under the pointer and springs back on release. Inside a Field it's
 * labelled by the FieldLabel.
 */
function Slider({
  className,
  value,
  defaultValue,
  onValueChange,
  min = 0,
  max = 100,
  showValue = false,
  formatValue = String,
  thumbLabels,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  ref,
  ...props
}: SliderProps) {
  const field = useField();
  const {
    id,
    "aria-invalid": ariaInvalid,
    "aria-describedby": describedBy,
    ...rootProps
  } = useFieldControlProps(props);
  const invalid = ariaInvalid === true || ariaInvalid === "true";
  const shake = useShakeOnInvalid<HTMLSpanElement>(invalid);

  // Mirror the values so the thumbs know what to show, whether or not they're controlled.
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue ?? [min]);
  const values = value ?? uncontrolled;

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      ref={mergeRefs(ref, shake)}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => {
        setUncontrolled(next);
        onValueChange?.(next);
      }}
      min={min}
      max={max}
      className={cn(
        "relative flex w-full touch-none items-center select-none py-1.5",
        "data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col data-[orientation=vertical]:px-1.5",
        "data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...rootProps}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className={cn(
          "relative grow overflow-hidden rounded-full bg-muted",
          "data-[orientation=horizontal]:h-1.5 data-[orientation=vertical]:w-1.5",
        )}
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className={cn(
            "absolute bg-primary data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full",
            invalid && "bg-destructive",
          )}
        />
      </SliderPrimitive.Track>
      {values.map((thumbValue, index) => (
        <SliderPrimitive.Thumb
          // Thumbs are positional: the first is always the lower value.
          // biome-ignore lint/suspicious/noArrayIndexKey: thumbs have no identity beyond position
          key={index}
          data-slot="slider-thumb"
          id={index === 0 ? id : undefined}
          aria-label={thumbLabels?.[index] ?? ariaLabel}
          aria-labelledby={
            thumbLabels?.[index] || ariaLabel
              ? undefined
              : (ariaLabelledBy ?? (field ? field.labelId : undefined))
          }
          aria-describedby={describedBy}
          aria-invalid={ariaInvalid}
          aria-valuetext={formatValue(thumbValue)}
          className={cn(
            "group/thumb relative block size-4.5 cursor-grab rounded-full border-2 border-primary bg-surface shadow-sm",
            "[transition:scale_var(--duration-slow)_var(--ease-spring),box-shadow_var(--duration-fast)_var(--ease-smooth)]",
            "hover:scale-110 active:scale-125 active:cursor-grabbing",
            "outline-none focus-visible:ring-4 focus-visible:ring-ring/30",
            invalid && "border-destructive",
            "data-disabled:pointer-events-none",
          )}
        >
          {showValue && (
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 rounded-md bg-foreground px-1.5 py-0.5 font-mono text-xs whitespace-nowrap text-background tabular-nums shadow-md",
                "origin-bottom scale-75 opacity-0",
                "[transition:scale_var(--duration-base)_var(--ease-spring),opacity_var(--duration-fast)_var(--ease-smooth)]",
                "group-hover/thumb:scale-[0.8] group-hover/thumb:opacity-100 group-focus-visible/thumb:scale-[0.8] group-focus-visible/thumb:opacity-100 group-active/thumb:scale-[0.8] group-active/thumb:opacity-100",
              )}
            >
              {formatValue(thumbValue)}
            </span>
          )}
        </SliderPrimitive.Thumb>
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider, type SliderProps };
