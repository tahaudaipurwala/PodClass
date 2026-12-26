import type { ReactNode } from "react";

/** Items travelling on a circle around a centre (Magic UI's OrbitingCircles idea). Pure CSS transforms, so it stays on the GPU. */
export function OrbitingChips({ items, centre, radius = 92, duration = 24 }: { items: string[]; centre: ReactNode; radius?: number; duration?: number }) {
  return (
    <div className="orbit" style={{ ["--r" as string]: `${radius}px`, ["--d" as string]: `${duration}s` }} aria-hidden="true">
      <div className="orbit-centre">{centre}</div>
      <span className="orbit-ring" />
      {items.map((t, i) => (
        <span key={t} className="orbit-item" style={{ ["--a" as string]: `${(360 / items.length) * i}deg` }}>
          <span className="orbit-chip">{t}</span>
        </span>
      ))}
    </div>
  );
}
