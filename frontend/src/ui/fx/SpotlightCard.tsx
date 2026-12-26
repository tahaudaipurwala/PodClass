import { useRef, type ElementType, type ReactNode } from "react";

/** A card with a soft light that follows the pointer (Magic UI's MagicCard idea, in CSS variables so React never re-renders). */
export function SpotlightCard({ children, className = "", as: Tag = "div", "aria-labelledby": labelledBy }: { children: ReactNode; className?: string; as?: ElementType; "aria-labelledby"?: string }) {
  const ref = useRef<HTMLElement>(null);
  return (
    <Tag
      ref={ref}
      className={`spot ${className}`.trim()}
      aria-labelledby={labelledBy}
      onPointerMove={(e: React.PointerEvent<HTMLElement>) => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        ref.current?.style.setProperty("--mx", `${e.clientX - r.left}px`);
        ref.current?.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
    >
      {children}
    </Tag>
  );
}
