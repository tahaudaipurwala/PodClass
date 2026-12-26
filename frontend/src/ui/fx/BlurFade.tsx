import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Entrance (on mount, or with `inView` when it first scrolls into view, once): rises a few pixels, un-blurs and fades in. Give siblings an increasing `delay` (see `stagger`) to choreograph a page.
 * Pattern from Magic UI's BlurFade (MIT); written for this app and switched off for people who ask for reduced motion.
 */
export function BlurFade({
  children, delay = 0, duration = 0.5, y = 12, blur = 8, className, as = "div", inView = false, id,
}: { children: ReactNode; inView?: boolean; id?: string; delay?: number; duration?: number; y?: number; blur?: number; className?: string; as?: "div" | "section" | "li" }) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  const ref = useRef<HTMLElement | null>(null);
  // "pending" = waiting to scroll into view; "show" = animate in; "instant" = it is already behind the reader (scrolled past, or the page reloaded
  // part-way down), so it just appears. Content can therefore never stay hidden.
  const [state, setState] = useState<"pending" | "show" | "instant">(inView ? "pending" : "show");
  useEffect(() => {
    if (!inView || reduce) return;
    const el = ref.current;
    if (el === null || typeof IntersectionObserver === "undefined") { setState("instant"); return; }
    const rect = el.getBoundingClientRect();
    if (rect.bottom < 0) { setState("instant"); return; }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) { setState("show"); io.disconnect(); return; }
        if (e.boundingClientRect.bottom < 0) { setState("instant"); io.disconnect(); return; }
      }
    }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    // Safety net: whatever happens (hidden tab, odd scroll container), nothing stays invisible for more than a few seconds.
    const t = window.setTimeout(() => setState((cur) => (cur === "pending" ? "instant" : cur)), 4000);
    return () => { io.disconnect(); window.clearTimeout(t); };
  }, [inView, reduce]);
  if (reduce) return <Tag className={className} id={id}>{children}</Tag>;
  const hidden = state === "pending";
  return (
    <Tag
      ref={ref as never}
      className={className}
      id={id}
      initial={inView ? false : { opacity: 0, y, filter: `blur(${blur}px)` }}
      animate={hidden ? { opacity: 0, y, filter: `blur(${blur}px)` } : { opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={state === "instant" ? { duration: 0 } : { type: "spring", stiffness: 140, damping: 22, mass: 0.9, delay, opacity: { duration, delay }, filter: { duration, delay } }}
    >
      {children}
    </Tag>
  );
}

/** Delay for the i-th item of a staggered group. */
export const stagger = (i: number, step = 0.06, base = 0.04): number => base + i * step;
