/** A progress ring. Decorative: the sentence next to it carries the same facts for screen readers, so it is hidden from them. */
export function ProgressRing({ value, display, label, size = 92 }: { value: number; display: string; label: string; size?: number }) {
  const v = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  const r = 40;
  const c = 2 * Math.PI * r;
  return (
    <span className="ring" style={{ width: size, height: size + 22 }} data-label={label} aria-hidden="true">
      <svg viewBox="0 0 100 100" width={size} height={size}>
        <circle cx="50" cy="50" r={r} className="ring-track" />
        <circle cx="50" cy="50" r={r} className="ring-bar" strokeDasharray={c} strokeDashoffset={c * (1 - v)} transform="rotate(-90 50 50)" />
      </svg>
      <b className="ring-n" style={{ height: size }}>{display}</b>
    </span>
  );
}
