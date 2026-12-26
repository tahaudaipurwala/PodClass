import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

/**
 * Entrance: rises a few pixels, un-blurs and fades in. Give siblings an increasing `delay` (see `stagger`) to choreograph a page.
 * Pattern from Magic UI's BlurFade (MIT); written for this app and switched off for people who ask for reduced motion.
 */
export function BlurFade({
  children, delay = 0, duration = 0.5, y = 12, blur = 8, className, as = "div",
}: { children: ReactNode; delay?: number; duration?: number; y?: number; blur?: number; className?: string; as?: "div" | "section" | "li" }) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  if (reduce) return <Tag className={className}>{children}</Tag>;
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y, filter: `blur(${blur}px)` }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ type: "spring", stiffness: 140, damping: 22, mass: 0.9, delay, opacity: { duration, delay }, filter: { duration, delay } }}
    >
      {children}
    </Tag>
  );
}

/** Delay for the i-th item of a staggered group. */
export const stagger = (i: number, step = 0.06, base = 0.04): number => base + i * step;
