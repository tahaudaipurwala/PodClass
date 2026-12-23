import { trackPointer } from "./motion";
import { useEffect, useRef } from "react";
import { Icon, type IconName } from "./Icon";
import { libraryHash, sessionsHash, studioHash } from "../router";

/** The 3D scene is decoration only (hidden from screen readers). It tilts a little with the pointer unless motion is reduced. */
function Scene() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !window.matchMedia("(pointer: fine)").matches) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const x = e.clientX / window.innerWidth - 0.5;
        const y = e.clientY / window.innerHeight - 0.5;
        el.style.setProperty("--ry", `${(x * 14).toFixed(1)}deg`);
        el.style.setProperty("--rx", `${(-y * 10).toFixed(1)}deg`);
      });
    };
    window.addEventListener("pointermove", move);
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div className="scene" ref={ref} aria-hidden="true">
      <div className="stage">
        <div className="ring" />
        <div className="slab slab-notes"><div className="bar" /><div className="bar" /><div className="bar" /><div className="bar" /></div>
        <div className="slab slab-wave"><div className="eq">{Array.from({ length: 11 }, (_, i) => <i key={i} />)}</div></div>
        <div className="slab slab-quiz">
          <div className="opt">A  Energy</div>
          <div className="opt good">B  Voltage ✓</div>
          <div className="opt">C  Mass</div>
        </div>
        <span className="orb orb-1" /><span className="orb orb-2" /><span className="orb orb-3" />
      </div>
    </div>
  );
}

export function Hero({ onStart }: { onStart: () => void }) {
  return (
    <section className="hero" aria-label="Welcome">
      <div className="hero-copy">
        <span className="eyebrow"><Icon name="spark" size={16} /> Your AI audio tutor</span>
        <p className="hero-title">
          Learn by <span className="grad-text">listening</span>, not just reading.
        </p>
        <p className="hero-sub">Paste your notes, a photo or a PDF. Get a spoken class, then turn it into a podcast, a live chat with a character, a quiz and a study plan.</p>
        <div className="hero-actions">
          <button type="button" className="primary" onClick={onStart}>Make a lesson</button>
          <a className="button" href={studioHash}>Make an episode</a>
        </div>
      </div>
      <Scene />
    </section>
  );
}

const TILES: { href: string; icon: IconName; title: string; text: string }[] = [
  { href: studioHash, icon: "podcast", title: "Make a two-voice episode", text: "Two hosts discuss your topic. Download as MP3 or ZIP." },
  { href: "#/live", icon: "live", title: "Talk with a character", text: "Speak, and they answer and fix your mistakes." },
  { href: sessionsHash, icon: "session", title: "Hour-long listening", text: "Break a big topic into parts and pick up where you stopped." },
  { href: "#/plan", icon: "plan", title: "Plan my exam", text: "Study days with spaced revision, tick as you go." },
  { href: "#/review", icon: "review", title: "Daily flashcards", text: "A few questions a day, timed so you remember." },
  { href: "#/claims", icon: "claims", title: "Fact-check a statement", text: "See if your notes really say it." },
  { href: "#/my-voice", icon: "voice", title: "Use your own voice", text: "Record a sample with your consent; hear lessons in it." },
  { href: libraryHash, icon: "library", title: "Saved lessons", text: "Everything you made, searchable and offline." },
];

export function FeatureTiles() {
  return (
    <section aria-labelledby="tiles-title">
      <h2 id="tiles-title" className="tiles-title">More ways to learn</h2>
      <ul className="tiles">
        {TILES.map((t) => (
          <li key={t.href}>
            <a className="tile-link" href={t.href} onPointerMove={trackPointer}>
              <span className="tile-icon"><Icon name={t.icon} /></span>
              <span className="tile-text"><strong>{t.title}</strong><span>{t.text}</span></span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const HELLOS: Array<[string, string]> = [
  ["Hello", "en"], ["नमस्ते", "hi"], ["வணக்கம்", "ta"], ["Hola", "es"], ["Bonjour", "fr"], ["こんにちは", "ja"],
  ["안녕하세요", "ko"], ["Olá", "pt"], ["مرحبا", "ar"], ["Привет", "ru"], ["Hallo", "de"], ["Ciao", "it"], ["নমস্কার", "bn"], ["Merhaba", "tr"],
];

/** A slow, decorative strip of greetings. Screen readers skip it; the sentence beside it says the same in words. */
export function LanguageStrip() {
  const row = [...HELLOS, ...HELLOS];
  return (
    <div className="marquee" aria-hidden="true">
      <ul className="marquee-track">
        {row.map(([word, lang], i) => (
          <li key={i} lang={lang}>{word}</li>
        ))}
      </ul>
    </div>
  );
}
