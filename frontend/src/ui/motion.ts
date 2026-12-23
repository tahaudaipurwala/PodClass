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
        let n = 0;
        for (const e of entries) {
          if (e.isIntersecting) {
            (e.target as HTMLElement).style.transitionDelay = `${Math.min(n, 5) * 80}ms`; // staggered, 80 ms apart
            n += 1;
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

const FINE_HOVER = "(hover: hover) and (pointer: fine)";

/**
 * Mouse-only effects, switched on only where the device really has a hover pointer (never on phones, so nothing
 * gets stuck in a hover state): a light that follows the pointer on cards and tiles (--mx/--my) and a gentle
 * pull of primary buttons toward the pointer (--tx/--ty, at most 6 px).
 */
export function usePointerEffects(): void {
  useEffect(() => {
    if (reducedMotion() || typeof window.matchMedia !== "function" || !window.matchMedia(FINE_HOVER).matches) return;
    let magnet: HTMLElement | null = null;
    const reset = () => {
      if (magnet) {
        magnet.style.removeProperty("--tx");
        magnet.style.removeProperty("--ty");
        magnet = null;
      }
    };
    const move = (e: PointerEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      const card = t?.closest<HTMLElement>(".card, .tile-link");
      if (card) trackPointer({ currentTarget: card, clientX: e.clientX, clientY: e.clientY });
      const btn = t?.closest<HTMLElement>("button.primary:not(:disabled), a.primary-link, .hero-actions .button");
      if (btn !== magnet) reset();
      if (btn) {
        magnet = btn;
        const r = btn.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
        const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
        btn.style.setProperty("--tx", `${(dx * 12).toFixed(1)}px`);
        btn.style.setProperty("--ty", `${(dy * 8).toFixed(1)}px`);
      }
    };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", reset);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", reset);
      reset();
    };
  }, []);
}

/** A 2 px line at the very top that fills as the page is scrolled. Decorative: hidden from screen readers. */
export function useScrollProgress(): void {
  useEffect(() => {
    let frame = 0;
    const bar = document.createElement("div");
    bar.className = "scroll-progress";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        bar.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0})`;
      });
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      cancelAnimationFrame(frame);
      bar.remove();
    };
  }, []);
}
