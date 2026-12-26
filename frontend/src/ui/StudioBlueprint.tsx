/** The right-hand pane of a studio screen: what you are about to make, drawn from the form's own values (nothing here is a promise about the AI's wording). */
export function StudioBlueprint({ title, minutes, hosts = [], steps, notesCharacters }: {
  title: string;
  minutes: number;
  hosts?: string[];
  steps: string[];
  notesCharacters: number;
}) {
  const valid = Number.isFinite(minutes) && minutes > 0;
  const words = valid ? Math.round(minutes * 150) : 0; // about 150 spoken words a minute
  const bars = Math.max(12, Math.min(48, valid ? Math.round(minutes * 3) : 12));
  return (
    <aside className="blueprint" aria-label={title}>
      <h2>{title}</h2>
      <div className="blueprint-wave" aria-hidden="true">
        {Array.from({ length: bars }, (_, i) => <i key={i} style={{ ["--d" as string]: `${(i * 0.09) % 1.4}s`, height: `${28 + ((i * 37) % 60)}%` }} />)}
      </div>
      <dl className="blueprint-stats">
        <div><dt>Length</dt><dd>{valid ? `about ${minutes} min` : "choose a length"}</dd></div>
        <div><dt>Spoken words</dt><dd>{valid ? `about ${words.toLocaleString("en-US")}` : "-"}</dd></div>
        <div><dt>Your notes</dt><dd>{notesCharacters.toLocaleString("en-US")} characters</dd></div>
      </dl>
      {hosts.length > 0 && (
        <ul className="blueprint-hosts" aria-label="Hosts">
          {hosts.map((h, i) => <li key={h}><span className={`host-dot host-${i}`} aria-hidden="true" />{h}</li>)}
        </ul>
      )}
      <h3>What happens next</h3>
      <ol className="blueprint-steps">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
    </aside>
  );
}
