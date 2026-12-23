"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { duration, ease, spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A floating panel anchored to a trigger. It springs open from the side nearest the
 * trigger and fades out when it closes.
 *
 *   <Popover>
 *     <PopoverTrigger asChild><Button>Share</Button></PopoverTrigger>
 *     <PopoverContent>…</PopoverContent>
 *   </Popover>
 */

const PopoverOpenContext = React.createContext(false);

type PopoverProps = React.ComponentProps<typeof PopoverPrimitive.Root>;

function Popover({ open: openProp, defaultOpen = false, onOpenChange, ...props }: PopoverProps) {
  // Track the open state here too, so the content can play its exit animation.
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const open = openProp ?? uncontrolledOpen;

  return (
    <PopoverOpenContext.Provider value={open}>
      <PopoverPrimitive.Root
        open={open}
        onOpenChange={(next) => {
          if (openProp === undefined) setUncontrolledOpen(next);
          onOpenChange?.(next);
        }}
        {...props}
      />
    </PopoverOpenContext.Provider>
  );
}

function PopoverTrigger(props: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

/** Positions the content against something other than the trigger, e.g. a whole input row. */
function PopoverAnchor(props: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />;
}

function PopoverClose(props: React.ComponentProps<typeof PopoverPrimitive.Close>) {
  return <PopoverPrimitive.Close data-slot="popover-close" {...props} />;
}

type PopoverContentProps = React.ComponentProps<typeof PopoverPrimitive.Content> & {
  /** Props for the portal, e.g. a `container` to render into. Rarely needed. */
  portalProps?: React.ComponentProps<typeof PopoverPrimitive.Portal>;
};

function PopoverContent({
  className,
  align = "center",
  sideOffset = 6,
  collisionPadding = 8,
  portalProps,
  children,
  ...props
}: PopoverContentProps) {
  const open = React.useContext(PopoverOpenContext);

  return (
    <AnimatePresence>
      {open && (
        <PopoverPrimitive.Portal forceMount {...portalProps}>
          <PopoverPrimitive.Content
            forceMount
            asChild
            align={align}
            sideOffset={sideOffset}
            collisionPadding={collisionPadding}
            {...props}
          >
            <motion.div
              data-slot="popover-content"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1, transition: spring.snappy }}
              exit={{
                opacity: 0,
                scale: 0.97,
                transition: { duration: duration.fast, ease: ease.smooth },
              }}
              className={cn(
                "z-50 w-72 origin-(--radix-popover-content-transform-origin) rounded-lg border bg-surface p-4 text-sm text-surface-foreground shadow-lg outline-none",
                className,
              )}
            >
              {children}
            </motion.div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      )}
    </AnimatePresence>
  );
}

export {
  Popover,
  PopoverAnchor,
  PopoverClose,
  PopoverContent,
  type PopoverContentProps,
  type PopoverProps,
  PopoverTrigger,
};
