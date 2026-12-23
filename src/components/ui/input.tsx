"use client";

import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { useFieldControlProps, useShakeOnInvalid } from "@/components/ui/field";
import { cn } from "@/lib/utils";

const inputVariants = cva(
  [
    "peer w-full min-w-0 rounded-md border border-input bg-surface text-surface-foreground shadow-xs",
    "placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground",
    // Hide the browser's own clear button on type="search": pair it with an endIcon instead.
    "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none",
    "transition-[border-color,box-shadow,background-color] duration-(--duration-fast) ease-(--ease-smooth)",
    "hover:border-ring/60",
    "outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25",
    "aria-invalid:border-destructive aria-invalid:hover:border-destructive aria-invalid:focus-visible:ring-destructive/20",
    "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 disabled:shadow-none",
    "[&[readonly]]:bg-muted [&[readonly]]:focus-visible:ring-0",
    "file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
  ],
  {
    variants: {
      size: {
        sm: "h-8 px-2.5 text-sm",
        md: "h-10 px-3 text-sm",
        lg: "h-12 px-4 text-base rounded-lg",
      },
    },
    defaultVariants: { size: "md" },
  },
);

const iconPadding = {
  sm: { start: "pl-8", end: "pr-8" },
  md: { start: "pl-9", end: "pr-9" },
  lg: { start: "pl-11", end: "pr-11" },
} as const;

const iconInset = {
  sm: { start: "left-2.5", end: "right-2.5" },
  md: { start: "left-3", end: "right-3" },
  lg: { start: "left-4", end: "right-4" },
} as const;

type InputProps = Omit<React.ComponentProps<"input">, "size"> &
  VariantProps<typeof inputVariants> & {
    /** Decorative icon before the text, e.g. a search or mail icon. */
    startIcon?: React.ReactNode;
    /** Icon or small control after the text, e.g. a unit or a clear button. */
    endIcon?: React.ReactNode;
    /** Classes for the wrapper rendered when an icon is present. */
    wrapperClassName?: string;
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
 * A text field, with optional icons, that takes its label, hint and error from a Field.
 *
 *   <Field>
 *     <FieldLabel>Email</FieldLabel>
 *     <Input type="email" placeholder="you@example.com" startIcon={<Mail />} />
 *     <FieldDescription>We'll only use it for receipts.</FieldDescription>
 *   </Field>
 *   <Input size="sm" aria-label="Search" startIcon={<Search />} />
 *
 * Sizes are sm, md and lg. Inside a Field it's labelled and described for screen readers
 * without any ids, and it shakes once when it turns invalid.
 */
function Input({
  className,
  wrapperClassName,
  size,
  type = "text",
  startIcon,
  endIcon,
  ref,
  ...props
}: InputProps) {
  const controlProps = useFieldControlProps(props);
  const invalid = controlProps["aria-invalid"] === true || controlProps["aria-invalid"] === "true";
  const resolvedSize = size ?? "md";
  const hasIcons = startIcon != null || endIcon != null;

  const shakeInput = useShakeOnInvalid<HTMLInputElement>(invalid);
  const shakeWrapper = useShakeOnInvalid<HTMLDivElement>(invalid);

  const input = (
    <input
      data-slot="input"
      type={type}
      ref={hasIcons ? ref : mergeRefs(ref, shakeInput)}
      className={cn(
        inputVariants({ size }),
        startIcon != null && iconPadding[resolvedSize].start,
        endIcon != null && iconPadding[resolvedSize].end,
        className,
      )}
      {...controlProps}
    />
  );

  if (!hasIcons) return input;

  const iconClass =
    "pointer-events-none absolute top-1/2 flex -translate-y-1/2 items-center text-muted-foreground transition-colors duration-(--duration-fast) peer-focus-visible:text-foreground peer-aria-invalid:text-destructive [&_svg]:size-4";

  return (
    <div
      ref={shakeWrapper}
      data-slot="input-wrapper"
      className={cn("relative w-full", wrapperClassName)}
    >
      {input}
      {startIcon != null && (
        <span aria-hidden="true" className={cn(iconClass, iconInset[resolvedSize].start)}>
          {startIcon}
        </span>
      )}
      {endIcon != null && (
        <span
          className={cn(iconClass, "[&_button]:pointer-events-auto", iconInset[resolvedSize].end)}
        >
          {endIcon}
        </span>
      )}
    </div>
  );
}

export { Input, type InputProps, inputVariants };
