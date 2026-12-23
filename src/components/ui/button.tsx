"use client";

import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { AnimatePresence, motion } from "motion/react";
import type * as React from "react";
import { presets } from "@/lib/motion";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2",
    "whitespace-nowrap rounded-md font-medium",
    // Colours ease out quickly; transform uses the spring easing so a release
    // springs back with a slight overshoot.
    "[transition:transform_var(--duration-slow)_var(--ease-spring),background-color_var(--duration-fast)_var(--ease-smooth),color_var(--duration-fast)_var(--ease-smooth),box-shadow_var(--duration-base)_var(--ease-smooth),opacity_var(--duration-fast)_var(--ease-smooth)]",
    // Press feedback: a quick squash while held.
    "active:scale-[0.96] active:[transition-duration:var(--duration-instant)]",
    "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:opacity-50",
    "aria-busy:pointer-events-none aria-busy:cursor-progress",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:shadow-md hover:shadow-primary/25",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/75",
        outline:
          "border border-input bg-surface text-surface-foreground shadow-xs hover:bg-accent hover:text-accent-foreground",
        ghost: "text-foreground hover:bg-accent hover:text-accent-foreground",
        destructive:
          "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90 hover:shadow-md hover:shadow-destructive/25 focus-visible:ring-destructive",
        link: "text-primary underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        sm: "h-8 px-3 text-sm gap-1.5 [&_svg]:size-3.5",
        md: "h-10 px-4 text-sm [&_svg]:size-4",
        lg: "h-12 px-6 text-base rounded-lg [&_svg]:size-5",
        icon: "size-10 [&_svg]:size-4",
      },
    },
    // A link takes no more room than its text. Here rather than above, as the size would win.
    compoundVariants: [{ variant: "link", size: ["sm", "md", "lg"], className: "h-auto px-0" }],
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /**
     * Render the child element (e.g. a link) with button styles instead of a `<button>`.
     * `loading` is not supported together with `asChild`.
     */
    asChild?: boolean;
    /** Shows a spinner, keeps the button's width, and ignores clicks while true. */
    loading?: boolean;
    /** Text announced to assistive technology while loading. */
    loadingLabel?: string;
  };

/**
 * A button that presses in when clicked, with a variant for every kind of action.
 *
 *   <Button>Save changes</Button>
 *   <Button variant="outline" size="sm">Cancel</Button>
 *   <Button variant="destructive" loading={deleting}>Delete project</Button>
 *   <Button asChild variant="link">
 *     <a href="/pricing">See pricing</a>
 *   </Button>
 *
 * Variants are primary, secondary, outline, ghost, destructive and link; sizes are sm, md,
 * lg and icon (give an icon-only button an aria-label). `loading` shows a spinner, keeps the
 * width and ignores clicks. Buttons are type="button" unless told otherwise, so they never
 * submit a form by accident.
 */
function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  loadingLabel = "Loading",
  type = "button",
  children,
  onClick,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);

  if (asChild) {
    return (
      <Slot data-slot="button" className={classes} {...props}>
        {children}
      </Slot>
    );
  }

  return (
    <button
      data-slot="button"
      type={type}
      className={classes}
      aria-busy={loading || undefined}
      onClick={(event) => {
        if (loading) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      {...props}
    >
      {/* The label stays in the layout while loading so the width never jumps. */}
      <span
        className={cn(
          "inline-flex items-center gap-[inherit] transition-opacity duration-(--duration-fast)",
          loading && "opacity-0",
        )}
      >
        {children}
      </span>
      <AnimatePresence initial={false}>
        {loading && (
          <motion.span
            key="spinner"
            className="absolute inset-0 grid place-items-center"
            {...presets.pop}
          >
            <Spinner />
            <span className="sr-only">{loadingLabel}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

function Spinner() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className="animate-spin motion-reduce:animate-[spin_1.5s_linear_infinite]"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export { Button, type ButtonProps, buttonVariants };
