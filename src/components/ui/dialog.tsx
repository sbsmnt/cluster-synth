"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AnimatePresence, motion, useAnimate } from "motion/react";
import * as React from "react";
import { duration, ease, spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A modal window over the page. It rises and scales in over a dimmed backdrop, traps focus
 * while open and returns it to the trigger when it closes.
 *
 *   <Dialog>
 *     <DialogTrigger asChild><Button>Rename</Button></DialogTrigger>
 *     <DialogContent>
 *       <DialogHeader>
 *         <DialogTitle>Rename project</DialogTitle>
 *         <DialogDescription>…</DialogDescription>
 *       </DialogHeader>
 *       …
 *       <DialogFooter>…</DialogFooter>
 *     </DialogContent>
 *   </Dialog>
 *
 * With `dismissible={false}`, clicking outside or pressing Escape doesn't close it: the dialog
 * pulses instead, to say a choice is needed.
 */

const DialogOpenContext = React.createContext(false);

type DialogProps = React.ComponentProps<typeof DialogPrimitive.Root>;

function Dialog({ open: openProp, defaultOpen = false, onOpenChange, ...props }: DialogProps) {
  // Track the open state here too, so the content can play its exit animation.
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const open = openProp ?? uncontrolledOpen;

  return (
    <DialogOpenContext.Provider value={open}>
      <DialogPrimitive.Root
        open={open}
        onOpenChange={(next) => {
          if (openProp === undefined) setUncontrolledOpen(next);
          onOpenChange?.(next);
        }}
        {...props}
      />
    </DialogOpenContext.Provider>
  );
}

function DialogTrigger(props: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogClose(props: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

const sizes = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-2xl",
} as const;

type DialogContentProps = React.ComponentProps<typeof DialogPrimitive.Content> & {
  /** Panel width. `className` styles the panel itself, e.g. its padding. */
  size?: keyof typeof sizes;
  /** Show an × button in the top-right corner. */
  showCloseButton?: boolean;
  /** Close on a click outside or Escape. When false, the dialog pulses instead. */
  dismissible?: boolean;
  /** Props for the portal, e.g. a `container` to render into. Rarely needed. */
  portalProps?: React.ComponentProps<typeof DialogPrimitive.Portal>;
};

function DialogContent({
  className,
  size = "md",
  showCloseButton = true,
  dismissible = true,
  portalProps,
  onPointerDownOutside,
  onEscapeKeyDown,
  children,
  ...props
}: DialogContentProps) {
  const open = React.useContext(DialogOpenContext);
  const [panel, animate] = useAnimate<HTMLDivElement>();

  const refuse = (event: Event) => {
    event.preventDefault();
    if (panel.current) {
      animate(panel.current, { scale: [1, 1.025, 0.995, 1] }, { duration: 0.36, ease: "easeOut" });
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <DialogPrimitive.Portal forceMount {...portalProps}>
          {/* The backdrop fades with a CSS transition on Radix's open/closed state. */}
          <DialogPrimitive.Overlay
            forceMount
            data-slot="dialog-overlay"
            // A click on the backdrop would blur the focused control; when the dialog stays
            // open, keep focus where it was.
            onMouseDown={dismissible ? undefined : (event) => event.preventDefault()}
            className={cn(
              "fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] dark:bg-black/60",
              "transition-opacity duration-(--duration-base) ease-(--ease-smooth) starting:opacity-0 data-[state=closed]:opacity-0 data-[state=closed]:duration-(--duration-fast)",
            )}
          />
          <DialogPrimitive.Content
            forceMount
            asChild
            onPointerDownOutside={(event) => {
              onPointerDownOutside?.(event);
              if (!dismissible) refuse(event);
            }}
            onEscapeKeyDown={(event) => {
              onEscapeKeyDown?.(event);
              if (!dismissible) refuse(event);
            }}
            {...props}
          >
            <motion.div
              data-slot="dialog-content"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: spring.smooth }}
              exit={{
                opacity: 0,
                scale: 0.97,
                y: 6,
                transition: { duration: duration.fast, ease: ease.smooth },
              }}
              // inset-0 + m-auto + h-fit centres it without a transform, which Motion owns.
              className={cn(
                "fixed inset-0 z-50 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] outline-none",
                sizes[size],
              )}
            >
              <div
                ref={panel}
                className={cn(
                  "relative grid max-h-[inherit] gap-5 overflow-y-auto rounded-xl border bg-surface p-6 text-surface-foreground shadow-xl",
                  className,
                )}
              >
                {children}
                {showCloseButton && (
                  <DialogPrimitive.Close
                    aria-label="Close"
                    className={cn(
                      "absolute top-3.5 right-3.5 inline-flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none",
                      "transition-[background-color,color] duration-(--duration-fast) ease-(--ease-smooth)",
                      "hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring",
                      "[&>svg]:transition-transform [&>svg]:duration-(--duration-slow) [&>svg]:ease-(--ease-spring) hover:[&>svg]:rotate-90",
                    )}
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      className="size-4"
                    >
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </DialogPrimitive.Close>
                )}
              </div>
            </motion.div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      )}
    </AnimatePresence>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="dialog-header" className={cn("grid gap-1.5 pr-8", className)} {...props} />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-snug font-semibold", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  type DialogContentProps,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  type DialogProps,
  DialogTitle,
  DialogTrigger,
};
