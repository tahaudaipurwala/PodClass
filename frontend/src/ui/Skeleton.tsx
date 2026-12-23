/** A loading placeholder that shimmers and says what is loading to screen readers. */
export function Loading({ label = "Loading…", lines = 3 }: { label?: string; lines?: number }) {
  return (
    <div className="skeleton" role="status" aria-live="polite">
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <i key={i} aria-hidden="true" style={{ width: `${92 - i * 14}%` }} />
      ))}
    </div>
  );
}
