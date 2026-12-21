import { useEffect, useMemo, useState } from "react";
import type { ApiClient } from "../api/client";
import type { ConceptMap } from "../api/types";
import { lessonHash } from "../router";
import { layoutMap } from "../map/layout";

type Api = Pick<ApiClient, "getConceptMap">;

/** A finished lesson drawn as ideas joined by labelled arrows, with the same links also written out as a list. */
export function ConceptMapPage({ api, lessonId }: { api: Api; lessonId: string }) {
  const [map, setMap] = useState<ConceptMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);

  async function load(refresh: boolean) {
    setBusy(true);
    setError(null);
    try {
      setMap(await api.getConceptMap(lessonId, refresh));
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make the map.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId]);

  const drawing = useMemo(() => (map ? layoutMap(map.nodes, map.edges) : null), [map]);
  const label = (id: string) => map?.nodes.find((n) => n.id === id)?.label ?? id;
  const chosen = map?.nodes.find((n) => n.id === selected) ?? null;

  return (
    <section>
      <h1>Concept map</h1>
      <p><a href={lessonHash(lessonId)}>Back to the lesson</a></p>
      {busy && <p role="status">Drawing the map… this takes a little while.</p>}
      {error && <p role="alert">{error}</p>}
      {map && drawing && (
        <>
          <p className="muted">{map.title}. The AI drew this from the lesson, so check it: it can miss or invent a link.</p>
          <div style={{ overflowX: "auto" }}>
            <svg viewBox={`0 0 ${drawing.width} ${drawing.height}`} width={drawing.width} height={drawing.height} role="group" aria-label="Concept map. The same links are listed below.">
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0 0 L10 5 L0 10 z" fill="currentColor" />
                </marker>
              </defs>
              {map.edges.map((e, i) => {
                const a = drawing.placed.find((p) => p.id === e.from);
                const b = drawing.placed.find((p) => p.id === e.to);
                if (!a || !b) return null;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                return (
                  <g key={`${e.from}-${e.to}-${i}`} data-testid="edge" color="currentColor">
                    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="currentColor" strokeOpacity="0.5" markerEnd="url(#arrow)" />
                    {e.label && <text x={mx} y={my - 4} fontSize="11" textAnchor="middle" fill="currentColor" stroke="var(--card)" strokeWidth="3" paintOrder="stroke">{e.label}</text>}
                  </g>
                );
              })}
              {map.nodes.map((n) => {
                const p = drawing.placed.find((q) => q.id === n.id);
                if (!p) return null;
                return (
                  <g
                    key={n.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={selected === n.id}
                    aria-label={n.label}
                    onClick={() => setSelected(n.id)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter" || ev.key === " ") {
                        ev.preventDefault();
                        setSelected(n.id);
                      }
                    }}
                    style={{ cursor: "pointer" }}
                  >
                    <rect x={p.x - p.width / 2} y={p.y - p.height / 2} width={p.width} height={p.height} rx="10" fill="var(--card)" stroke={selected === n.id ? "var(--accent)" : "currentColor"} strokeWidth={selected === n.id ? 3 : 1.5} />
                    <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize="13" fill="currentColor">{n.label.length > 26 ? `${n.label.slice(0, 25)}…` : n.label}</text>
                  </g>
                );
              })}
            </svg>
          </div>
          {chosen && (
            <div className="card" role="status">
              <strong>{chosen.label}</strong>
              <p>{chosen.summary}</p>
            </div>
          )}
          <h2>The links, in words</h2>
          <ul>
            {map.edges.map((e, i) => (
              <li key={i}>{label(e.from)} → {e.label || "is linked to"} → {label(e.to)}</li>
            ))}
          </ul>
          <button type="button" onClick={() => void load(true)} disabled={busy}>Draw it again</button>
        </>
      )}
    </section>
  );
}
