import { useReducedMotion } from "motion/react";

/** A light that travels along the border of its (position: relative) parent. Pattern from Magic UI's BorderBeam (MIT). */
export function BorderBeam({ size = 90, duration = 6, from = "var(--accent-2)", to = "var(--accent)", active = true }: { size?: number; duration?: number; from?: string; to?: string; active?: boolean }) {
  const reduce = useReducedMotion();
  if (reduce || !active) return null;
  return (
    <span className="beam" aria-hidden="true">
      <span className="beam-dot" style={{ width: size, height: size, animationDuration: `${duration}s`, background: `linear-gradient(to left, ${from}, ${to}, transparent)` }} />
    </span>
  );
}
