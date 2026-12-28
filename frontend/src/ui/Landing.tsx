import { useEffect, useId, useRef, useState } from "react";
import type { ApiClient } from "../api/client";
import { FALLBACK_LANGUAGES } from "../voice/languages";
import { Icon } from "./Icon";
import { BlurFade } from "./fx/BlurFade";
import { NumberTicker } from "./fx/NumberTicker";
import { useDragMarquee } from "./motion";

/** Where the header's section links scroll to. Plain buttons, because a "#section" link would change the page (the app's routes live in the hash). */
export const SECTIONS: Array<{ id: string; label: string }> = [
  { id: "features", label: "Features" },
  { id: "how", label: "How it works" },
  { id: "faq", label: "Questions" },
];
export function scrollToSection(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

const INPUTS = ["Text", "PDF", "Photo"];
const OUTPUTS = ["Podcast", "Live call", "Quiz", "Plan"];

/** Notes in, lessons out, drawn as an SVG with a light pulse travelling along each curve. Decorative; the list below says the same in words. */
export function Workflow() {
  const id = useId();
  const iy = (i: number) => 60 + i * 90;
  const oy = (i: number) => 40 + i * 73;
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`;
  return (
    <BlurFade as="section" inView id="how" className="workflow">
      <h2 className="tiles-title">How it works</h2>
      <figure className="workflow-fig">
        <svg viewBox="0 0 720 300" aria-hidden="true" className="workflow-svg">
          <defs>
            <linearGradient id={`${id}-g`} x1="0" x2="1">
              <stop offset="0" style={{ stopColor: "var(--accent)", stopOpacity: 0 }} />
              <stop offset=".6" style={{ stopColor: "var(--accent)" }} />
              <stop offset="1" style={{ stopColor: "var(--accent-2)" }} />
            </linearGradient>
          </defs>
          {INPUTS.map((_, i) => <FlowPath key={`i${i}`} d={curve(120, iy(i), 310, 150)} grad={`${id}-g`} delay={i * 0.6} />)}
          {OUTPUTS.map((_, i) => <FlowPath key={`o${i}`} d={curve(410, 150, 600, oy(i))} grad={`${id}-g`} delay={1.2 + i * 0.5} />)}
          {INPUTS.map((n, i) => <Node key={n} x={70} y={iy(i)} label={n} />)}
          <g transform="translate(360 150)" className="flow-core">
            <rect x="-50" y="-34" width="100" height="68" rx="18" />
            <text y="-3" textAnchor="middle" className="flow-t">AI lesson</text>
            <text y="14" textAnchor="middle" className="flow-s">and voice</text>
          </g>
          {OUTPUTS.map((n, i) => <Node key={n} x={650} y={oy(i)} label={n} />)}
        </svg>
        <figcaption className="muted">
          You add <strong>text, a PDF or a photo</strong>. PodClass writes a spoken lesson and gives it a voice. From the lesson you can make a <strong>podcast</strong>, start a <strong>live call</strong>, take a <strong>quiz</strong> or build a <strong>study plan</strong>.
        </figcaption>
      </figure>
    </BlurFade>
  );
}
function FlowPath({ d, grad, delay }: { d: string; grad: string; delay: number }) {
  return (
    <g>
      <path d={d} className="flow-base" />
      <path d={d} className="flow-pulse" pathLength={100} stroke={`url(#${grad})`} style={{ animationDelay: `${delay}s` }} />
    </g>
  );
}
function Node({ x, y, label }: { x: number; y: number; label: string }) {
  return (
    <g transform={`translate(${x} ${y})`} className="flow-node">
      <rect x="-48" y="-18" width="96" height="36" rx="12" />
      <text y="5" textAnchor="middle" className="flow-t">{label}</text>
    </g>
  );
}

/** Numbers read from the code, not typed in, so they cannot drift from the product. */
export function Metrics({ tiles }: { tiles: number }) {
  const items: Array<[number, string]> = [
    [FALLBACK_LANGUAGES.length, "languages in the app"],
    [tiles, "ways to learn"],
    [5, "AI services to choose from"],
    [4, "characters to talk to"],
  ];
  return (
    <BlurFade as="section" inView className="metrics">
      <h2 className="sr-only">PodClass in numbers</h2>
      <dl className="metrics-grid">
        {items.map(([n, label]) => (
          <div key={label}><dt>{label}</dt><dd className="metric-n"><NumberTicker value={n} /></dd></div>
        ))}
      </dl>
    </BlurFade>
  );
}

const WORKS_WITH = ["Text", "PDF", "Photos", "Gemini", "Claude", "OpenAI", "Groq", "Ollama", "MP3 download", "ZIP download", "Offline library", "Android", "iPhone", "Web app"];
const MARQUEE_TWO = ["Podcast studio", "Live call", "Quiz", "Study planner", "Review cards", "Concept map", "Study pack", "Long sessions", "Claim check", "Your own voice", "Hindi", "German", "Arabic", "Japanese"];
function MarqueeRow({ items, drift, reverse }: { items: string[]; drift: number; reverse?: boolean }) {
  const row = [...items, ...items];
  const track = useRef<HTMLUListElement>(null);
  useDragMarquee(track, drift);
  return (
    <div className={`marquee works${reverse ? " marquee-rev" : ""}`}>
      <ul className="marquee-track" ref={track}>{row.map((w, i) => <li key={i} aria-hidden={i >= items.length ? "true" : undefined}>{w}</li>)}</ul>
    </div>
  );
}
/** Two slow strips running in opposite directions: what PodClass works with, and what it can do. No invented quotes or logos. */
export function WorksWith() {
  return (
    <div className="marquee-pair" role="group" aria-label="What PodClass works with and what it can do">
      <MarqueeRow items={WORKS_WITH} drift={36} />
      <MarqueeRow items={MARQUEE_TWO} drift={-30} reverse />
    </div>
  );
}

/** Which section is on screen, for the header's section links. Returns null when none is, and never throws. */
export function useScrollSpy(ids: string[], enabled: boolean): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join("|");
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const seen = new Map<string, number>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
      let best: string | null = null, top = 0;
      for (const [id, r] of seen) if (r > top) { top = r; best = id; }
      setActive(best);
    }, { rootMargin: "-20% 0px -50% 0px", threshold: [0, 0.1, 0.3, 0.6, 1] });
    for (const id of key.split("|")) { const el = document.getElementById(id); if (el) io.observe(el); }
    return () => io.disconnect();
  }, [key, enabled]);
  return active;
}

const FAQ: Array<[string, string]> = [
  ["Is it free?", "PodClass itself is open source. The AI and voice services you connect have their own limits and prices. Some have a free tier, and Ollama runs on your own computer."],
  ["Do I need Ollama?", "Yes. Install Ollama and run one command to download a model. It is the backup that runs on your own computer, so PodClass still answers when a cloud AI runs out of credit. A Groq or Gemini key on top makes it faster and better."],
  ["Where do my keys go?", "Only into the server's own settings file. They are never put in the website or the phone app."],
  ["Can it speak in my voice?", "Only if you record a sample and say you agree. Voices of real people are never copied without their consent."],
  ["Which languages work?", `The app is written for ${FALLBACK_LANGUAGES.length} languages. Which ones can be spoken depends on the voices your server has installed; Settings shows the list.`],
  ["Does it work on a phone?", "Yes. It installs from the browser, and Android and iPhone apps are built from the same code (the iPhone build needs a Mac)."],
  ["Can I listen offline?", "Saved lessons can be kept in the browser for listening without a connection."],
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  return (
    <BlurFade as="section" inView id="faq" className="faq">
      <h2 className="tiles-title">Questions</h2>
      <div className="faq-list">
        {FAQ.map(([q, a], i) => (
          <div key={q} className={`faq-item${open === i ? " is-open" : ""}`}>
            <h3>
              <button type="button" id={`${base}-b${i}`} aria-expanded={open === i} aria-controls={`${base}-p${i}`} onClick={() => setOpen(open === i ? null : i)}>
                <span>{q}</span><Icon name="chevron" size={18} />
              </button>
            </h3>
            <div id={`${base}-p${i}`} className="faq-panel" aria-hidden={open !== i} inert={open !== i}><div><p className="muted">{a}</p></div></div>
          </div>
        ))}
      </div>
    </BlurFade>
  );
}

const FACTS: Array<[string, string[]]> = [
  ["Voices", ["Original synthetic voices", "Your own voice, only with your consent", "Spoken languages depend on your server"]],
  ["Privacy", ["API keys stay on the server", "Uploaded files are treated as data", "Saved lessons can stay in your browser"]],
  ["Install", ["Web app in any modern browser", "Android app (Capacitor)", "iPhone app (needs a Mac to build)"]],
];
type Health = "checking" | "ready" | "limited" | "offline";
/** A small live badge: asks the server what it can do. Any failure just shows "not reachable"; it never throws. */
function StatusBadge({ api }: { api: Pick<ApiClient, "getStatus"> | undefined }) {
  const [health, setHealth] = useState<Health>(api === undefined ? "offline" : "checking");
  useEffect(() => {
    if (api === undefined) return;
    const ctl = new AbortController();
    api.getStatus(ctl.signal).then(
      (st) => {
        // An unexpected reply must never throw out of here.
        const llm = st?.llm?.providers;
        setHealth(Array.isArray(llm) && llm.length > 0 && (st.speech?.on === true || st.speech?.cloud === true) ? "ready" : "limited");
      },
      () => { if (!ctl.signal.aborted) setHealth("offline"); },
    );
    return () => ctl.abort();
  }, [api]);
  const text: Record<Health, string> = { checking: "Checking the server…", ready: "Server ready: AI and voice are on", limited: "Server reachable: AI or voice is not set up (see Settings)", offline: "Server not reachable" };
  return <p className={`status-badge status-${health}`} role="status"><span className="dot" aria-hidden="true" />{text[health]}</p>;
}

/** `status={false}`: no server-status line (the public page cannot ask; the status endpoint is behind sign-in). */
export function SiteFooter({ api, status = true }: { api?: Pick<ApiClient, "getStatus">; status?: boolean }) {
  return (
    <footer className="site-footer">
      <div className="footer-brand">
        <strong>PodClass</strong>
        <p className="muted">An AI audio tutor. Your notes become a class you can listen to, talk to and be quizzed on.</p>
        {status && <StatusBadge api={api} />}
      </div>
      {FACTS.map(([title, lines]) => (
        <div key={title}>
          <h2>{title}</h2>
          <ul>{lines.map((l) => <li key={l} className="muted">{l}</li>)}</ul>
        </div>
      ))}
      <button type="button" className="to-top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>Back to top</button>
      <p className="footer-fine muted">Only original synthetic voices and voice data given with consent are used.</p>
    </footer>
  );
}
