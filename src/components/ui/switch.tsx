"use client";

import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { useFieldControlProps, useShakeOnInvalid } from "@/components/ui/field";
import { cn } from "@/lib/utils";

// The thumb springs across, and stretches while pressed, towards where it's about to go.
const switchVariants = cva(
  [
    "group/switch peer relative inline-flex shrink-0 cursor-pointer items-center rounded-full p-0.5 shadow-xs",
    "bg-input transition-colors duration-(--duration-base) ease-(--ease-smooth) data-[state=checked]:bg-primary",
    "hover:data-[state=unchecked]:bg-ring/40",
    "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "aria-invalid:ring-2 aria-invalid:ring-destructive/40",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ],
  {
    variants: {
      size: {
        sm: "h-5 w-8 [--thumb:--spacing(4)] [--travel:--spacing(3)]",
        md: "h-6 w-10.5 [--thumb:--spacing(5)] [--travel:--spacing(4.5)]",
      },
    },
    defaultVariants: { size: "md" },
  },
);

type SwitchProps = React.ComponentProps<typeof SwitchPrimitive.Root> &
  VariantProps<typeof switchVariants>;

function mergeRefs<T>(...refs: (React.Ref<T> | undefined)[]) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    }
  };
}

/**
 * An on/off toggle for settings that apply at once.
 *
 *   <Switch id="wifi" checked={on} onCheckedChange={setOn} />
 *   <Label htmlFor="wifi">Wi-Fi</Label>
 *   <Switch size="sm" aria-label="Notifications" defaultChecked />
 *
 * Sizes are sm and md. Joins a Field automatically.
 */
function Switch({ className, size, ref, ...props }: SwitchProps) {
  const controlProps = useFieldControlProps(props);
  const invalid = controlProps["aria-invalid"] === true || controlProps["aria-invalid"] === "true";
  const shake = useShakeOnInvalid<HTMLButtonElement>(invalid);

  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      ref={mergeRefs(ref, shake)}
      className={cn(switchVariants({ size }), className)}
      {...controlProps}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "pointer-events-none block h-(--thumb) w-(--thumb) rounded-full bg-surface shadow-sm ring-0",
          "[transition:translate_var(--duration-slow)_var(--ease-spring),width_var(--duration-base)_var(--ease-spring)]",
          "data-[state=checked]:translate-x-(--travel)",
          // Pressing stretches the thumb; when on, it grows to the left so its right edge stays put.
          "group-active/switch:w-[calc(var(--thumb)_+_--spacing(1.5))]",
          "group-active/switch:data-[state=checked]:translate-x-[calc(var(--travel)_-_--spacing(1.5))]",
          "group-disabled/switch:w-(--thumb)",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch, type SwitchProps, switchVariants };
