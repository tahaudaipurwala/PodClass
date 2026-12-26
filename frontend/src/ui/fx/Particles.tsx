import { useEffect, useRef } from "react";

interface P { x: number; y: number; vx: number; vy: number; r: number; c: 0 | 1 }

function read(): [string, string] {
  const s = getComputedStyle(document.documentElement);
  return [s.getPropertyValue("--particle-a").trim() || "#6366f1", s.getPropertyValue("--particle-b").trim() || "#f59e0b"];
}

/**
 * Soft drifting dots behind the hero (Magic UI's Particles idea, a small canvas of our own).
 * Colours come from the theme tokens (--particle-a / --particle-b) and follow the Light/Dark switch.
 * Reduced motion: one still frame, no animation. Paused while the tab is hidden or the hero is off screen.
 */
export function Particles({ count = 46 }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    let reduce = mq?.matches ?? false;
    let colours = read();
    let w = 0, h = 0, raf = 0, visible = true;
    const dots: P[] = [];
    // Phones and tablets get fewer dots, no filaments and no pointer glow: smoother scrolling and kinder to the battery.
    const touch = typeof window.matchMedia === "function" && (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768);
    const mouse = { x: -999, y: -999, on: false };
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const seed = () => {
      dots.length = 0;
      const n = touch ? Math.round(count * 0.45) : count;
      for (let i = 0; i < n; i++) dots.push({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.25, vy: -0.08 - Math.random() * 0.22, r: 0.8 + Math.random() * 1.8, c: Math.random() < 0.72 ? 0 : 1 });
    };
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      if (mouse.on && !touch) {
        const g = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 180);
        g.addColorStop(0, colours[0] + "30"); g.addColorStop(1, colours[0] + "00");
        ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
      if (!touch) {
        ctx.lineWidth = 0.6; ctx.strokeStyle = colours[0];
        for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) {
          const a = dots[i]!, b = dots[j]!; const dx = a.x - b.x, dy = a.y - b.y; const d2 = dx * dx + dy * dy;
          if (d2 < 7000) { ctx.globalAlpha = (1 - d2 / 7000) * 0.22; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        }
      }
      for (const d of dots) {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = colours[d.c];
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      }
    };
    const tick = () => {
      raf = 0;
      if (reduce || !visible || document.hidden) return;
      for (const d of dots) {
        d.x += d.vx; d.y += d.vy;
        if (d.y < -4) { d.y = h + 4; d.x = Math.random() * w; }
        if (d.x < -4) d.x = w + 4; else if (d.x > w + 4) d.x = -4;
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    const start = () => { if (!raf && !reduce && visible && !document.hidden) raf = requestAnimationFrame(tick); };
    const refresh = () => { colours = read(); draw(); };
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = mouse.x >= 0 && mouse.y >= 0 && mouse.x <= r.width && mouse.y <= r.height;
      if (reduce) draw();
    };
    if (!touch) window.addEventListener("pointermove", onMove, { passive: true });
    size(); seed(); draw(); start();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { size(); seed(); draw(); }) : null;
    ro?.observe(canvas);
    const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((e) => { visible = e[0]?.isIntersecting ?? true; start(); }) : null;
    io?.observe(canvas);
    const theme = new MutationObserver(refresh);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const scheme = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const onMotion = () => { reduce = mq?.matches ?? false; if (reduce && raf) { cancelAnimationFrame(raf); raf = 0; } draw(); start(); };
    scheme?.addEventListener?.("change", refresh);
    mq?.addEventListener?.("change", onMotion);
    document.addEventListener("visibilitychange", start);
    return () => {
      cancelAnimationFrame(raf); ro?.disconnect(); io?.disconnect(); theme.disconnect();
      scheme?.removeEventListener?.("change", refresh); mq?.removeEventListener?.("change", onMotion);
      document.removeEventListener("visibilitychange", start);
      window.removeEventListener("pointermove", onMove);
    };
  }, [count]);
  return <canvas ref={ref} className="particles" aria-hidden="true" />;
}
