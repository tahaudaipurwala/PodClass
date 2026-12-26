import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

/**
 * Entrance (on mount, or with `inView` when it first scrolls into view, once): rises a few pixels, un-blurs and fades in. Give siblings an increasing `delay` (see `stagger`) to choreograph a page.
 * Pattern from Magic UI's BlurFade (MIT); written for this app and switched off for people who ask for reduced motion.
 */
export function BlurFade({
  children, delay = 0, duration = 0.5, y = 12, blur = 8, className, as = "div", inView = false, id,
}: { children: ReactNode; inView?: boolean; id?: string; delay?: number; duration?: number; y?: number; blur?: number; className?: string; as?: "div" | "section" | "li" }) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  if (reduce) return <Tag className={className} id={id}>{children}</Tag>;
  return (
    <Tag
      className={className}
      id={id}
      initial={{ opacity: 0, y, filter: `blur(${blur}px)` }}
      {...(inView ? { whileInView: { opacity: 1, y: 0, filter: "blur(0px)" }, viewport: { once: true, margin: "0px 0px -8% 0px" } } : { animate: { opacity: 1, y: 0, filter: "blur(0px)" } })}
      transition={{ type: "spring", stiffness: 140, damping: 22, mass: 0.9, delay, opacity: { duration, delay }, filter: { duration, delay } }}
    >
      {children}
    </Tag>
  );
}

/** Delay for the i-th item of a staggered group. */
export const stagger = (i: number, step = 0.06, base = 0.04): number => base + i * step;
