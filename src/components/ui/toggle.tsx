"use client";

import * as TogglePrimitive from "@radix-ui/react-toggle";
import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group";
import { cva, type VariantProps } from "class-variance-authority";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import * as React from "react";
import { duration, ease, spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A button that stays pressed, such as Bold in a text editor, and groups of them.
 *
 *   <Toggle aria-label="Bold"><BoldIcon /></Toggle>
 *
 *   <ToggleGroup type="single" defaultValue="left" aria-label="Alignment">
 *     <ToggleGroupItem value="left" aria-label="Left"><AlignLeftIcon /></ToggleGroupItem>
 *     <ToggleGroupItem value="center" aria-label="Center"><AlignCenterIcon /></ToggleGroupItem>
 *   </ToggleGroup>
 *
 * When pressed, a fill pops in behind the content. In a single-choice group the fill slides
 * from the old choice to the new one; in a multiple-choice group each item pops on its own.
 *
 * Pressing the chosen item of a single-choice group clears it, and `onValueChange` gets "". To
 * always keep one chosen, ignore that: `onValueChange={(next) => next && setValue(next)}`.
 */

const toggleVariants = cva(
  [
    "group/toggle relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap select-none",
    "text-muted-foreground hover:bg-muted hover:text-foreground data-[state=on]:text-accent-foreground data-[state=on]:hover:bg-transparent",
    "[transition:transform_var(--duration-slow)_var(--ease-spring),background-color_var(--duration-fast)_var(--ease-smooth),color_var(--duration-fast)_var(--ease-smooth)]",
    "active:scale-[0.94] active:[transition-duration:var(--duration-instant)]",
    "outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        default: "",
        outline: "border border-input bg-surface shadow-xs",
      },
      size: {
        sm: "h-8 min-w-8 px-2 text-xs [&_svg]:size-3.5",
        md: "h-9 min-w-9 px-2.5 text-sm [&_svg]:size-4",
        lg: "h-10 min-w-10 px-3 text-sm [&_svg]:size-4.5",
      },
    },
    defaultVariants: { variant: "default", size: "md" },
  },
);

type ToggleVariants = VariantProps<typeof toggleVariants>;

/** The fill behind a pressed toggle. With a layoutId it slides between toggles. */
function Fill({ layoutId }: { layoutId?: string }) {
  return (
    <motion.span
      aria-hidden="true"
      layoutId={layoutId}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{
        opacity: 0,
        scale: 0.8,
        transition: { duration: duration.fast, ease: ease.smooth },
      }}
      transition={spring.snappy}
      className="absolute inset-0 rounded-[inherit] bg-accent"
    />
  );
}

function Content({ children }: { children: React.ReactNode }) {
  return <span className="relative inline-flex items-center gap-[inherit]">{children}</span>;
}

type ToggleProps = React.ComponentProps<typeof TogglePrimitive.Root> & ToggleVariants;

function Toggle({
  pressed: pressedProp,
  defaultPressed = false,
  onPressedChange,
  variant,
  size,
  className,
  children,
  ...props
}: ToggleProps) {
  const [uncontrolled, setUncontrolled] = React.useState(defaultPressed);
  const pressed = pressedProp ?? uncontrolled;

  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      pressed={pressed}
      onPressedChange={(next) => {
        if (pressedProp === undefined) setUncontrolled(next);
        onPressedChange?.(next);
      }}
      className={cn(toggleVariants({ variant, size }), className)}
      {...props}
    >
      <AnimatePresence initial={false}>{pressed && <Fill />}</AnimatePresence>
      <Content>{children}</Content>
    </TogglePrimitive.Root>
  );
}

type GroupState = ToggleVariants & {
  isOn: (value: string) => boolean;
  /** Set for single-choice groups, so the fill slides between items. */
  fillId?: string;
};

const ToggleGroupContext = React.createContext<GroupState | null>(null);

type ToggleGroupProps = (
  | (Omit<ToggleGroupPrimitive.ToggleGroupSingleProps, "value" | "defaultValue"> & {
      type: "single";
      value?: string;
      defaultValue?: string;
      onValueChange?: (value: string) => void;
    })
  | (Omit<ToggleGroupPrimitive.ToggleGroupMultipleProps, "value" | "defaultValue"> & {
      type: "multiple";
      value?: string[];
      defaultValue?: string[];
      onValueChange?: (value: string[]) => void;
    })
) &
  ToggleVariants & {
    className?: string;
    children?: React.ReactNode;
    ref?: React.Ref<HTMLDivElement>;
  };

const groupVariants = {
  default: "gap-1",
  outline: "gap-1 rounded-lg border bg-surface p-1 shadow-xs",
} as const;

function ToggleGroup(props: ToggleGroupProps) {
  const fillId = React.useId();
  const [uncontrolled, setUncontrolled] = React.useState<string | string[]>(
    props.defaultValue ?? (props.type === "single" ? "" : []),
  );
  const value = props.value ?? uncontrolled;
  const isOn = (item: string) => (Array.isArray(value) ? value.includes(item) : value === item);
  const { variant = "default", size, className, children } = props;

  const shared = {
    "data-slot": "toggle-group",
    "data-variant": variant,
    className: cn("inline-flex w-fit items-center", groupVariants[variant ?? "default"], className),
  };

  const setValue = (next: string | string[]) => {
    if (props.value === undefined) setUncontrolled(next);
  };

  // Radix types the two kinds of group separately, so each gets its own branch.
  const root =
    props.type === "single" ? (
      <ToggleGroupPrimitive.Root
        {...omitOwn(props)}
        {...shared}
        type="single"
        value={value as string}
        onValueChange={(next) => {
          setValue(next);
          props.onValueChange?.(next);
        }}
      >
        {children}
      </ToggleGroupPrimitive.Root>
    ) : (
      <ToggleGroupPrimitive.Root
        {...omitOwn(props)}
        {...shared}
        type="multiple"
        value={value as string[]}
        onValueChange={(next) => {
          setValue(next);
          props.onValueChange?.(next);
        }}
      >
        {children}
      </ToggleGroupPrimitive.Root>
    );

  return (
    <ToggleGroupContext.Provider
      value={{ variant, size, isOn, fillId: props.type === "single" ? fillId : undefined }}
    >
      <LayoutGroup id={fillId}>{root}</LayoutGroup>
    </ToggleGroupContext.Provider>
  );
}

/** Drops the props ToggleGroup handles itself before the rest go to Radix. */
function omitOwn<P extends ToggleGroupProps>(props: P) {
  const {
    type: _type,
    value: _value,
    defaultValue: _defaultValue,
    onValueChange: _onValueChange,
    variant: _variant,
    size: _size,
    className: _className,
    children: _children,
    ...rest
  } = props;
  return rest;
}

type ToggleGroupItemProps = React.ComponentProps<typeof ToggleGroupPrimitive.Item> & ToggleVariants;

function ToggleGroupItem({
  value,
  variant,
  size,
  className,
  children,
  ...props
}: ToggleGroupItemProps) {
  const group = React.useContext(ToggleGroupContext);
  const on = group?.isOn(value) ?? false;
  // Items in an outline group sit inside its border, so they don't get their own.
  const itemVariant = variant ?? (group?.variant === "outline" ? "default" : group?.variant);

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      value={value}
      className={cn(toggleVariants({ variant: itemVariant, size: size ?? group?.size }), className)}
      {...props}
    >
      {group?.fillId ? (
        on && <Fill layoutId="toggle-fill" />
      ) : (
        <AnimatePresence initial={false}>{on && <Fill />}</AnimatePresence>
      )}
      <Content>{children}</Content>
    </ToggleGroupPrimitive.Item>
  );
}

export {
  Toggle,
  ToggleGroup,
  ToggleGroupItem,
  type ToggleGroupItemProps,
  type ToggleGroupProps,
  type ToggleProps,
  toggleVariants,
};
