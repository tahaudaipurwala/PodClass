import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./Icon";
import { useDragMarquee, useSlideParallax } from "./motion";
import { SafariFrame, Iphone15ProFrame } from "./DeviceFrames";
import { BorderBeam } from "./fx/BorderBeam";
import { Particles } from "./fx/Particles";
import { libraryHash, sessionsHash, studioHash } from "../router";

/** The 3D scene is decoration only (hidden from screen readers). It tilts a little with the pointer unless motion is reduced. */
function Scene() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const mm = typeof window.matchMedia === "function" ? window.matchMedia.bind(window) : null;
    // Pointer tilt only for a mouse on a wide screen, and never when motion is reduced (phones and tablets keep a still stage: cheaper, steadier scrolling).
    if (!el || mm === null || mm("(prefers-reduced-motion: reduce)").matches || !mm("(pointer: fine)").matches || !mm("(min-width: 880px)").matches) return;
    const LIMIT = 5; // degrees, both ways
    let tx = 0, ty = 0, cx = 0, cy = 0, frame = 0;
    const clamp = (v: number) => Math.max(-LIMIT, Math.min(LIMIT, v));
    // Damped spring-like follow: each frame moves 9% of the way to the target, so the stage glides instead of snapping.
    const step = () => {
      cx += (tx - cx) * 0.09; cy += (ty - cy) * 0.09;
      el.style.setProperty("--ry", `${cx.toFixed(2)}deg`);
      el.style.setProperty("--rx", `${cy.toFixed(2)}deg`);
      frame = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.01 ? requestAnimationFrame(step) : 0;
    };
    const move = (e: PointerEvent) => {
      tx = clamp((e.clientX / window.innerWidth - 0.5) * 2 * LIMIT);
      ty = clamp(-(e.clientY / window.innerHeight - 0.5) * 2 * LIMIT);
      if (frame === 0) frame = requestAnimationFrame(step);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div className="scene" ref={ref} aria-hidden="true">
      <div className="rig">
        <div className="rig-safari">
          <SafariFrame url="podclass.app/lesson">
            <div className="mini-lesson">
              <span className="mini-title" />
              <div className="mini-wave">{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ ["--d" as string]: `${(i * 0.11) % 1.3}s` }} />)}</div>
              <div className="mini-progress"><span /></div>
              <div className="bar" /><div className="bar" /><div className="bar" />
              <div className="mini-opts"><span className="opt">A  Energy</span><span className="opt good">B  Voltage ✓</span></div>
            </div>
          </SafariFrame>
          <BorderBeam size={120} duration={7} />
        </div>
        <span className="rig-badge rig-badge-a"><i />Live call</span>
        <span className="rig-badge rig-badge-b">EN → HI</span>
        <div className="rig-phone">
          <Iphone15ProFrame>
            <div className="mini-call">
              <span className="mini-avatar" />
              <b>Arjun</b>
              <small>Listening…</small>
              <div className="mini-wave small">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ["--d" as string]: `${(i * 0.13) % 1.1}s` }} />)}</div>
              <span className="mini-mic" />
            </div>
          </Iphone15ProFrame>
        </div>
      </div>
    </div>
  );
}

/** Words rise out of a mask one after another (masked text reveal). The words stay real text for screen readers. */
function MaskWord({ children, i, grad }: { children: string; i: number; grad?: boolean }) {
  return (
    <span className="mask-word">
      <span className={grad ? "grad-text aurora-text" : undefined} style={{ ["--i" as string]: i }}>{children}</span>
    </span>
  );
}

export interface HeroActions {
  primary: { label: string; href: string };
  secondary: { label: string; href: string };
}

/** `actions` turns the two buttons into plain links; the public site uses it so signed-out visitors go to sign-up, not into the app. */
export function Hero({ onStart, actions }: { onStart: () => void; actions?: HeroActions }) {
  return (
    <section className="hero" aria-label="Welcome">
      <Particles />
      <div className="hero-copy">
        <span className="eyebrow"><Icon name="spark" size={16} /> Your AI audio tutor</span>
        <p className="hero-title">
          <MaskWord i={0}>Learn</MaskWord> <MaskWord i={1}>by</MaskWord> <MaskWord i={2} grad>listening</MaskWord>
          <span aria-hidden="true">,</span> <MaskWord i={3}>not</MaskWord> <MaskWord i={4}>just</MaskWord> <MaskWord i={5}>reading.</MaskWord>
        </p>
        <p className="hero-sub">Paste your notes, a photo or a PDF. Get a spoken class, then turn it into a podcast, a live chat with a character, a quiz and a study plan.</p>
        <div className="hero-actions">
          {actions !== undefined ? (
            <>
              <a className="button primary shimmer" href={actions.primary.href}>{actions.primary.label}</a>
              <a className="button" href={actions.secondary.href}>{actions.secondary.label}</a>
            </>
          ) : (
            <>
              <button type="button" className="primary shimmer" onClick={onStart}>Make a lesson</button>
              <a className="button" href={studioHash}>Make an episode</a>
            </>
          )}
        </div>
      </div>
      <Scene />
    </section>
  );
}

export const TILES: { href: string; icon: IconName; title: string; text: string }[] = [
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
  const track = useRef<HTMLUListElement>(null);
  const [page, setPage] = useState(0);
  // On a phone the tiles are a swipeable track; the dots show where you are. On a computer they are a grid and the dots are hidden.
  const onScroll = () => {
    const el = track.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    setPage(Math.round((el.scrollLeft / (el.scrollWidth - el.clientWidth)) * (TILES.length - 1)));
  };
  useSlideParallax(track);
  return (
    <section aria-labelledby="tiles-title">
      <h2 id="tiles-title" className="tiles-title">More ways to learn</h2>
      <ul className="tiles" ref={track} onScroll={onScroll}>
        {TILES.map((t) => (
          <li key={t.href}>
            <a className="tile-link" href={t.href}>
              <span className="tile-icon"><Icon name={t.icon} /></span>
              <span className="tile-text"><strong>{t.title}</strong><span>{t.text}</span></span>
            </a>
          </li>
        ))}
      </ul>
      <div className="dots" aria-hidden="true">
        {TILES.map((t, i) => <i key={t.href} className={i === page ? "on" : ""} />)}
      </div>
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
  const track = useRef<HTMLUListElement>(null);
  useDragMarquee(track, 36);
  return (
    <div className="marquee" aria-hidden="true">
      <ul className="marquee-track" ref={track}>
        {row.map(([word, lang], i) => (
          <li key={i} lang={lang}>{word}</li>
        ))}
      </ul>
    </div>
  );
}
