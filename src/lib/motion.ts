import type { Transition } from "motion/react";

/**
 * Eira motion tokens for Motion (motion/react).
 *
 * They mirror the CSS tokens in styles/eira.css (`--duration-*`, `--ease-*`),
 * so CSS-only and JS-driven animations feel like one system.
 * Wrap your app in `<MotionConfig reducedMotion="user">` so these honour
 * the user's reduced-motion preference.
 */

/** Durations in seconds (Motion's unit). */
export const duration = {
  instant: 0.08,
  fast: 0.14,
  base: 0.22,
  slow: 0.36,
} as const;

/** Cubic-bézier easings, matching `--ease-smooth` and `--ease-emphasized`. */
export const ease = {
  smooth: [0.22, 1, 0.36, 1],
  emphasized: [0.65, 0, 0.35, 1],
} as const;

export const spring = {
  /** Small, immediate feedback: presses, toggles, icon swaps. */
  snappy: { type: "spring", stiffness: 520, damping: 34, mass: 0.8 },
  /** Default for elements entering, leaving or moving. */
  smooth: { type: "spring", stiffness: 260, damping: 30 },
  /** Playful overshoot for celebratory or attention-grabbing moments. */
  bouncy: { type: "spring", stiffness: 380, damping: 16 },
} as const satisfies Record<string, Transition>;

/** Common enter/exit pairs, ready to spread onto a motion element. */
export const presets = {
  fade: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { duration: duration.fast, ease: ease.smooth },
  },
  pop: {
    initial: { opacity: 0, scale: 0.6 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.6 },
    transition: spring.snappy,
  },
} as const;
