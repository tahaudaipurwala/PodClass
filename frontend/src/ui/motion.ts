/**
 * Small, original motion helpers. Everything here is skipped when the person has asked their device for
 * reduced motion, and nothing changes colour or hides text (only position), so reading never depends on it.
 */
import { useEffect } from "react";
import { features } from "../config/features";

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
      const card = t?.closest<HTMLElement>(".card, .tile-link, .lib-card, .suggestion");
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

/* ------------------------------------------------------------------------------------------------
 * Patterns studied from the public pages of Smooothy (drag + lerp slider with per-slide parallax and
 * progress) and Osmo Supply (page wipes, masked text, velocity cursor, draggable marquee). Written from
 * scratch; no third-party code. All of it is skipped for reduced motion and, where noted, on touch.
 * ---------------------------------------------------------------------------------------------- */

/** Frame-rate independent smoothing: the same feel at 60 Hz and 120 Hz (the idea Smooothy describes as "damp speed"). */
export function damp(current: number, target: number, speed: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-speed * dt));
}

/**
 * Each slide of a horizontally scrolling track gets --p: -1 (far left) … 0 (centred) … 1 (far right).
 * CSS uses it for parallax (icons drift, cards lean). Works with native scrolling, so keyboard and
 * screen readers are untouched. Also reports the current slide for the dots.
 */
export function useSlideParallax(track: { current: HTMLElement | null }, onIndex?: (i: number) => void): void {
  useEffect(() => {
    const el = track.current;
    if (!el || reducedMotion()) return;
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = el.getBoundingClientRect();
        if (el.scrollWidth <= el.clientWidth + 2) return; // grid layout: no parallax
        const mid = box.left + box.width / 2;
        let best = 0;
        let bestD = Infinity;
        Array.from(el.children).forEach((child, i) => {
          const r = (child as HTMLElement).getBoundingClientRect();
          const d = (r.left + r.width / 2 - mid) / box.width;
          (child as HTMLElement).style.setProperty("--p", Math.max(-1, Math.min(1, d)).toFixed(3));
          if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = i; }
        });
        onIndex?.(best);
      });
    };
    el.addEventListener("scroll", run, { passive: true });
    window.addEventListener("resize", run);
    run();
    return () => {
      el.removeEventListener("scroll", run);
      window.removeEventListener("resize", run);
      cancelAnimationFrame(frame);
    };
  }, [track, onIndex]);
}

/**
 * A draggable, endless marquee. It drifts on its own, you can grab it and fling it, and it glides back to
 * its drift with damping. Moves by transform only (cheap). Pauses when off screen.
 */
export function useDragMarquee(track: { current: HTMLElement | null }, drift = 40): void {
  useEffect(() => {
    const el = track.current;
    if (!el || reducedMotion()) return;
    let x = 0, v = drift, dragging = false, hover = false, lastX = 0, lastT = 0, frame = 0, visible = true;
    const half = () => el.scrollWidth / 2;
    const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(([e]) => { visible = e?.isIntersecting ?? true; }) : null;
    io?.observe(el);
    const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastT = performance.now(); el.setPointerCapture?.(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now();
      const dx = e.clientX - lastX;
      x += dx;
      v = (dx / Math.max(1, now - lastT)) * 1000;
      lastX = e.clientX; lastT = now;
    };
    const up = () => { dragging = false; };
    const enter = (e: PointerEvent) => { if (e.pointerType === "mouse") hover = true; };
    const leave = () => { hover = false; };
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    let prev = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - prev) / 1000);
      prev = t;
      if (visible && !dragging && !hover) {
        v = damp(v, -drift, 2.2, dt); // glide back to the slow drift (leftwards)
        x += v * dt;
      }
      const h = half();
      if (h > 0) x = ((x % h) - h) % h; // endless loop
      el.style.transform = `translate3d(${x.toFixed(2)}px,0,0)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    el.classList.add("is-dragmarquee");
    return () => {
      cancelAnimationFrame(frame);
      io?.disconnect();
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.classList.remove("is-dragmarquee");
      el.style.transform = "";
    };
  }, [track, drift]);
}

/**
 * A soft ring that follows the mouse with damping, stretches with speed and grows over links and buttons.
 * Mouse only (not on touch); the real cursor stays visible, so nothing is hidden from anyone.
 */
export function useVelocityCursor(): void {
  useEffect(() => {
    if (!features.cursorRing || reducedMotion() || typeof window.matchMedia !== "function" || !window.matchMedia(FINE_HOVER).matches) return;
    const ring = document.createElement("div");
    ring.className = "cursor-ring";
    ring.setAttribute("aria-hidden", "true");
    document.body.appendChild(ring);
    let tx = -100, ty = -100, x = -100, y = -100, frame = 0, hot = false, prev = performance.now();
    const move = (e: PointerEvent) => {
      tx = e.clientX; ty = e.clientY;
      const t = e.target instanceof Element ? e.target : null;
      hot = !!t?.closest("a, button, [role=button], label, select, summary, input, textarea");
      ring.classList.toggle("hot", hot);
      ring.classList.add("on");
    };
    const leave = () => ring.classList.remove("on");
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      const nx = damp(x, tx, 18, dt), ny = damp(y, ty, 18, dt);
      const vx = nx - x, vy = ny - y;
      x = nx; y = ny;
      const speed = Math.min(1, Math.hypot(vx, vy) / 40);
      const angle = Math.atan2(vy, vx);
      ring.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%) rotate(${angle}rad) scale(${1 + speed * 0.7},${1 - speed * 0.25})`;
      frame = requestAnimationFrame(tick);
    };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      ring.remove();
    };
  }, []);
}

/**
 * A column wipe between pages (the idea behind Osmo's "Column Wipe" transition). Five bars slide across for
 * about 0.6 s when the address changes. Purely visual, ignores the pointer, and never blocks content.
 */
export function usePageWipe(): void {
  useEffect(() => {
    if (reducedMotion()) return;
    const host = document.createElement("div");
    host.className = "page-wipe";
    host.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 5; i++) host.appendChild(document.createElement("i"));
    document.body.appendChild(host);
    let timer = 0;
    const go = () => {
      host.classList.remove("run");
      void host.offsetWidth; // restart the animation
      host.classList.add("run");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => host.classList.remove("run"), 900);
    };
    window.addEventListener("hashchange", go);
    return () => {
      window.removeEventListener("hashchange", go);
      window.clearTimeout(timer);
      host.remove();
    };
  }, []);
}
