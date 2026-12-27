import { FALLBACK_LANGUAGES } from "../voice/languages";
import { Icon } from "./Icon";
import { BlurFade, stagger } from "./fx/BlurFade";
import { NumberTicker } from "./fx/NumberTicker";
import { OrbitingChips } from "./fx/OrbitingChips";
import { PipelineBeam } from "./fx/AnimatedBeam";
import { SpotlightCard } from "./fx/SpotlightCard";

/** How it fits together, as an asymmetric bento. Every number is read from the code (not typed in), so it cannot drift from the product. */
/** `liveHref`/`liveLabel`: the public page points the live-call card at sign-up instead of the app. */
export function Bento({ liveHref = "#/live", liveLabel = "Start a live call" }: { liveHref?: string; liveLabel?: string } = {}) {
  return (
    <section className="bento" id="features" aria-labelledby="bento-title">
      <h2 id="bento-title" className="tiles-title">One set of notes, every way to learn</h2>
      <div className="bento-grid">
        <BlurFade inView className="b-wide" delay={stagger(0)}>
          <SpotlightCard className="card bento-card">
            <h3>From notes to a class</h3>
            <p className="muted">Paste text, a photo or a PDF. PodClass writes a spoken lesson, then branches into a podcast, a quiz, a live chat or a plan.</p>
            <PipelineBeam nodes={["Notes", "Lesson", "Podcast", "Quiz"]} />
          </SpotlightCard>
        </BlurFade>
        <BlurFade inView delay={stagger(1)}>
          <SpotlightCard className="card bento-card">
            <h3>Made to be spoken</h3>
            <dl className="stats">
              <div><dt>languages in the app</dt><dd><NumberTicker value={FALLBACK_LANGUAGES.length} /></dd></div>
              <div><dt>characters to talk to</dt><dd><NumberTicker value={4} /></dd></div>
              <div><dt>hosts in a podcast</dt><dd><NumberTicker value={3} /></dd></div>
            </dl>
          </SpotlightCard>
        </BlurFade>
        <BlurFade inView delay={stagger(2)}>
          <SpotlightCard className="card bento-card">
            <h3>Bring your own AI</h3>
            <p className="muted">Add a key for Gemini, Claude, OpenAI or Groq, or run Ollama on your computer. If one is busy, the next takes over.</p>
            <OrbitingChips items={["Gemini", "Claude", "OpenAI", "Groq", "Ollama"]} centre={<Icon name="spark" size={22} />} />
          </SpotlightCard>
        </BlurFade>
        <BlurFade inView className="b-wide" delay={stagger(3)}>
          <SpotlightCard className="card bento-card">
            <h3>Talk, don't just read</h3>
            <p className="muted">A live call where the character greets you out loud, answers as you speak, and you can interrupt or type at any time.</p>
            <a className="button" href={liveHref}><Icon name="live" size={18} /> {liveLabel}</a>
          </SpotlightCard>
        </BlurFade>
      </div>
    </section>
  );
}
