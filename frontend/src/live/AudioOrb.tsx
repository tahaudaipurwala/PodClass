import { useEffect, useRef } from "react";

export type OrbMood = "idle" | "listening" | "thinking" | "speaking";

/**
 * An audio-reactive orb drawn on a canvas. It breathes when idle, ripples with the student's voice while listening,
 * orbits while thinking, and pulses with the character's voice while speaking. `level` is read every frame (0..1).
 * When the device's own voice is speaking there is no audio to measure, so a soft speech-like rhythm is drawn instead.
 */
export function AudioOrb({ mood, level, color, label }: { mood: OrbMood; level: () => number; color: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ mood, level, color });
  live.current = { mood, level, color };

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let amp = 0;
    const t0 = performance.now();
    const size = () => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.max(2, Math.round(r.width * dpr));
      el.height = Math.max(2, Math.round(r.height * dpr));
      return { w: el.width, h: el.height };
    };
    let { w, h } = size();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => { ({ w, h } = size()); }) : null;
    ro?.observe(el);
    const draw = (now: number) => {
      const t = (now - t0) / 1000;
      const { mood: m, level: lv, color: c } = live.current;
      let target = m === "idle" ? 0.05 : m === "thinking" ? 0.12 : lv();
      if (m === "speaking" && target < 0.02) target = 0.25 + 0.2 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 2.9)); // device voice: no audio to read
      amp += (target - amp) * 0.18;
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, base = Math.min(w, h) * 0.26;
      const grow = reduce ? 0 : amp;
      // soft glow
      const glow = ctx.createRadialGradient(cx, cy, base * 0.4, cx, cy, base * (2.1 + grow));
      glow.addColorStop(0, `${c}aa`);
      glow.addColorStop(1, `${c}00`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      // ripples: rings that spread and fade while someone is making sound
      if (!reduce && (m === "listening" || m === "speaking")) {
        for (let i = 0; i < 3; i++) {
          const p = ((t * 0.55 + i / 3) % 1);
          ctx.beginPath();
          ctx.arc(cx, cy, base * (1.05 + p * (0.9 + grow * 1.4)), 0, Math.PI * 2);
          ctx.strokeStyle = `${c}${Math.round((1 - p) * 120 * Math.min(1, 0.35 + grow * 2)).toString(16).padStart(2, "0")}`;
          ctx.lineWidth = Math.max(1, w * 0.004);
          ctx.stroke();
        }
      }
      // the orb: a wobbling blob, wobble grows with the level
      const body = ctx.createRadialGradient(cx - base * 0.3, cy - base * 0.35, base * 0.1, cx, cy, base * 1.25);
      body.addColorStop(0, "#fff3e6");
      body.addColorStop(0.35, c);
      body.addColorStop(1, "#5a1d0a");
      ctx.beginPath();
      const points = 72;
      for (let i = 0; i <= points; i++) {
        const a = (i / points) * Math.PI * 2;
        const wob = reduce ? 0 : (Math.sin(a * 3 + t * 2.1) * 0.5 + Math.sin(a * 5 - t * 1.4) * 0.35) * (0.03 + grow * 0.16);
        const breathe = reduce ? 0 : Math.sin(t * 1.6) * 0.015;
        const r = base * (1 + breathe + wob + grow * 0.12);
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = body;
      ctx.shadowColor = c;
      ctx.shadowBlur = base * 0.5;
      ctx.fill();
      ctx.shadowBlur = 0;
      // thinking: three dots orbit the orb
      if (m === "thinking" && !reduce) {
        for (let i = 0; i < 3; i++) {
          const a = t * 2.2 + (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * base * 1.45, cy + Math.sin(a) * base * 1.45, base * 0.07, 0, Math.PI * 2);
          ctx.fillStyle = "#fff3e6";
          ctx.fill();
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      ro?.disconnect();
    };
  }, []);

  return <canvas ref={canvas} className="audio-orb" role="img" aria-label={label} data-testid="orb" />;
}

/** Five bars that follow the microphone level. Writes styles directly each frame, so React does not re-render. */
export function MicBars({ level, muted }: { level: () => number; muted: boolean }) {
  const root = useRef<HTMLSpanElement>(null);
  const live = useRef({ level, muted });
  live.current = { level, muted };
  useEffect(() => {
    let frame = 0;
    const tick = (now: number) => {
      const bars = root.current?.children;
      if (bars) {
        const l = live.current.muted ? 0 : live.current.level();
        for (let i = 0; i < bars.length; i++) {
          const shape = 0.55 + 0.45 * Math.sin(now / 130 + i * 1.3);
          (bars[i] as HTMLElement).style.height = `${Math.round(4 + Math.min(1, l * 1.4) * shape * 20)}px`;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <span ref={root} className="vc-self-bars" aria-hidden="true"><i /><i /><i /><i /><i /></span>;
}
