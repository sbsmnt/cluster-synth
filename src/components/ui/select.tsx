"use client";

import * as SelectPrimitive from "@radix-ui/react-select";
import { cva, type VariantProps } from "class-variance-authority";
import { LayoutGroup, motion } from "motion/react";
import * as React from "react";
import { useField, useFieldControlProps, useShakeOnInvalid } from "@/components/ui/field";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Picks one option from a list. Keyboard, typeahead and form submission come from Radix;
 * Eira adds a highlight that slides between options and a check that draws itself in.
 *
 *   <Field>
 *     <FieldLabel>Country</FieldLabel>
 *     <Select defaultValue="pt">
 *       <SelectTrigger><SelectValue placeholder="Choose a country" /></SelectTrigger>
 *       <SelectContent>
 *         <SelectItem value="pt">Portugal</SelectItem>
 *         <SelectItem value="es">Spain</SelectItem>
 *       </SelectContent>
 *     </Select>
 *   </Field>
 */

function mergeRefs<T>(...refs: (React.Ref<T> | undefined)[]) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    }
  };
}

type SelectProps = React.ComponentProps<typeof SelectPrimitive.Root>;

/** Takes disabled and required from a surrounding Field. */
function Select({ disabled, required, ...props }: SelectProps) {
  const field = useField();
  return (
    <SelectPrimitive.Root
      disabled={disabled ?? (field?.disabled || undefined)}
      required={required ?? (field?.required || undefined)}
      {...props}
    />
  );
}

const selectTriggerVariants = cva(
  [
    "group/select flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-surface text-left text-surface-foreground shadow-xs",
    "transition-[border-color,box-shadow,background-color] duration-(--duration-fast) ease-(--ease-smooth)",
    "hover:border-ring/60 data-[state=open]:border-ring data-[state=open]:ring-3 data-[state=open]:ring-ring/25",
    "outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25",
    "aria-invalid:border-destructive aria-invalid:hover:border-destructive aria-invalid:focus-visible:ring-destructive/20",
    "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 disabled:shadow-none",
    "data-placeholder:text-muted-foreground [&>span]:truncate",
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

type SelectTriggerProps = React.ComponentProps<typeof SelectPrimitive.Trigger> &
  VariantProps<typeof selectTriggerVariants>;

function SelectTrigger({ className, size, children, ref, ...props }: SelectTriggerProps) {
  // Disabled and required live on Select (the Root), so the Field's copies are dropped here.
  const controlProps = {
    ...useFieldControlProps(props),
    disabled: props.disabled,
    required: undefined,
  };
  const invalid = controlProps["aria-invalid"] === true || controlProps["aria-invalid"] === "true";
  const shake = useShakeOnInvalid<HTMLButtonElement>(invalid);

  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      ref={mergeRefs(ref, shake)}
      className={cn(selectTriggerVariants({ size }), className)}
      {...controlProps}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn(
            "size-4 shrink-0 text-muted-foreground",
            "[transition:rotate_var(--duration-slow)_var(--ease-spring)] group-data-[state=open]/select:rotate-180",
          )}
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectValue(props: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

type Highlight = {
  highlighted: string | null;
  setHighlighted: (value: string | null) => void;
};

const HighlightContext = React.createContext<Highlight | null>(null);

type SelectContentProps = Omit<React.ComponentProps<typeof SelectPrimitive.Content>, "position"> & {
  /**
   * Where the list is rendered; the end of the body by default. Pass an element inside a
   * themed area (one that sets its own colour variables) so the list picks up its colours.
   */
  container?: HTMLElement | null;
};

/** The list. It opens below the trigger (or above, near the bottom of the screen). */
function SelectContent({
  className,
  children,
  container,
  sideOffset = 6,
  collisionPadding = 8,
  onPointerLeave,
  ...props
}: SelectContentProps) {
  const [highlighted, setHighlighted] = React.useState<string | null>(null);
  const layoutId = React.useId();

  return (
    <SelectPrimitive.Portal container={container}>
      <SelectPrimitive.Content
        data-slot="select-content"
        position="popper"
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        onPointerLeave={(event) => {
          setHighlighted(null);
          onPointerLeave?.(event);
        }}
        className={cn(
          "z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width)",
          "origin-(--radix-select-content-transform-origin)",
          className,
        )}
        {...props}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={spring.snappy}
          className="flex max-h-[inherit] origin-(--radix-select-content-transform-origin) flex-col overflow-hidden rounded-lg border bg-surface text-surface-foreground shadow-lg"
        >
          <SelectPrimitive.ScrollUpButton className="flex h-6 cursor-default items-center justify-center text-muted-foreground">
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
            >
              <path d="m4 10 4-4 4 4" />
            </svg>
          </SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport className="p-1">
            <HighlightContext.Provider value={{ highlighted, setHighlighted }}>
              <LayoutGroup id={layoutId}>{children}</LayoutGroup>
            </HighlightContext.Provider>
          </SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className="flex h-6 cursor-default items-center justify-center text-muted-foreground">
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
            >
              <path d="m4 6 4 4 4-4" />
            </svg>
          </SelectPrimitive.ScrollDownButton>
        </motion.div>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

type SelectItemProps = React.ComponentProps<typeof SelectPrimitive.Item> & {
  /** A second line under the label, e.g. a short explanation. Not part of the selected value. */
  description?: React.ReactNode;
};

function SelectItem({
  className,
  children,
  description,
  value,
  onFocus,
  ...props
}: SelectItemProps) {
  const highlight = React.useContext(HighlightContext);
  const isHighlighted = highlight?.highlighted === value;

  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      value={value}
      onFocus={(event) => {
        highlight?.setHighlighted(value);
        onFocus?.(event);
      }}
      className={cn(
        "relative flex w-full cursor-pointer items-start gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm outline-none select-none",
        "data-disabled:pointer-events-none data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {isHighlighted && (
        <motion.span
          layoutId="select-highlight"
          aria-hidden="true"
          transition={spring.snappy}
          className="absolute inset-0 rounded-md bg-accent"
        />
      )}
      <span className="relative grid gap-0.5">
        <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
        {description && <span className="text-xs text-muted-foreground">{description}</span>}
      </span>
      <SelectPrimitive.ItemIndicator className="absolute top-2 right-2 flex size-4 items-center justify-center text-primary">
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-4"
        >
          <motion.path
            d="M3.5 8.5 6.5 11.5 12.5 4.5"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.24, ease: "easeOut", delay: 0.05 }}
          />
        </svg>
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

function SelectGroup(props: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

function SelectLabel({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn("px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground", className)}
      {...props}
    />
  );
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

export {
  Select,
  SelectContent,
  type SelectContentProps,
  SelectGroup,
  SelectItem,
  type SelectItemProps,
  SelectLabel,
  type SelectProps,
  SelectSeparator,
  SelectTrigger,
  type SelectTriggerProps,
  SelectValue,
  selectTriggerVariants,
};
