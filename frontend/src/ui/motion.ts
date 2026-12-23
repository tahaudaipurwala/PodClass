/**
 * Small, original motion helpers. Everything here is skipped when the person has asked their device for
 * reduced motion, and nothing changes colour or hides text (only position), so reading never depends on it.
 */
import { useEffect } from "react";

const SELECTOR = "main .card, main .tile-link, main .segment";

function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Cards slide up a little the first time they scroll into view. Cards already visible on arrival do not move. */
export function useScrollReveal(routeKey: string): void {
  useEffect(() => {
    if (reducedMotion() || typeof IntersectionObserver === "undefined") return;
    const seen = new WeakSet<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("reveal-in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    const scan = () => {
      for (const el of Array.from(document.querySelectorAll(SELECTOR))) {
        if (seen.has(el)) continue;
        seen.add(el);
        const r = el.getBoundingClientRect();
        if (r.top < window.innerHeight) continue; // already on screen: leave it alone
        el.classList.add("reveal");
        io.observe(el);
      }
    };
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io.disconnect();
    };
  }, [routeKey]);
}

/** Lets a CSS glow follow the pointer over a card (sets --mx / --my in percent). */
export function trackPointer(e: { currentTarget: HTMLElement; clientX: number; clientY: number }): void {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return;
  el.style.setProperty("--mx", `${Math.round(((e.clientX - r.left) / r.width) * 100)}%`);
  el.style.setProperty("--my", `${Math.round(((e.clientY - r.top) / r.height) * 100)}%`);
}
