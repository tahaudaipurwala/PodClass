import { useId } from "react";

/**
 * A pipeline drawing: nodes joined by curves with a light travelling along them (Magic UI's AnimatedBeam idea, as plain SVG).
 * Decorative: the text beside it says the same in words.
 */
export function PipelineBeam({ nodes }: { nodes: string[] }) {
  const id = useId();
  const w = 420;
  const step = w / (nodes.length - 1);
  const y = (i: number) => (i % 2 === 0 ? 62 : 38);
  return (
    <svg className="beam-svg" viewBox={`0 0 ${w + 40} 100`} role="presentation" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" x2="1">
          <stop offset="0" style={{ stopColor: "var(--accent-2)", stopOpacity: 0 }} />
          <stop offset=".5" style={{ stopColor: "var(--accent)" }} />
          <stop offset="1" style={{ stopColor: "var(--accent-2)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      {nodes.slice(0, -1).map((_, i) => {
        const x1 = 20 + i * step, x2 = 20 + (i + 1) * step;
        const d = `M${x1} ${y(i)} C ${x1 + step / 2} ${y(i)}, ${x2 - step / 2} ${y(i + 1)}, ${x2} ${y(i + 1)}`;
        return (
          <g key={i}>
            <path d={d} className="beam-path" />
            <path d={d} className="beam-run" stroke={`url(#${id}-g)`} style={{ animationDelay: `${i * 0.5}s` }} />
          </g>
        );
      })}
      {nodes.map((n, i) => (
        <g key={n} transform={`translate(${20 + i * step} ${y(i)})`}>
          <circle r="16" className="beam-node" />
          <text y="34" textAnchor="middle" className="beam-label">{n}</text>
        </g>
      ))}
    </svg>
  );
}
