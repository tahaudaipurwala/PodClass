import type { ReactNode } from "react";
import { BlurFade } from "./fx/BlurFade";
import { Icon, type IconName } from "./Icon";

/** Small, decorative pictures of the real screens (drawn with plain markup, no screenshots to go stale). */
function Bars({ n = 28 }: { n?: number }) {
  return (
    <span className="tour-bars" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <i key={i} style={{ height: `${28 + ((i * 37) % 62)}%` }} />)}
    </span>
  );
}

function LessonMock() {
  return (
    <div className="mock" aria-hidden="true">
      <div className="mock-chips"><span>Text</span><span>PDF</span><span className="on">Photo</span></div>
      <div className="mock-card">
        <b>Ohm's law</b>
        <span className="mock-line w90" /><span className="mock-line w70" />
        <Bars />
        <div className="mock-row"><Icon name="play" size={16} /> Part 1 of 4 <span className="mock-pill">EN</span></div>
      </div>
    </div>
  );
}
function CallMock() {
  return (
    <div className="mock" aria-hidden="true">
      <div className="mock-who"><span className="mock-orb" /> <div><b>Arjun</b><small>Listening…</small></div></div>
      <div className="mock-bubble">So what happens to the current when the resistance doubles?</div>
      <div className="mock-bubble me">It halves, because V stays the same.</div>
      <div className="mock-bubble">Exactly. Try one with numbers.</div>
      <Bars n={18} />
    </div>
  );
}
function PodcastMock() {
  return (
    <div className="mock" aria-hidden="true">
      <div className="mock-hosts"><span className="mock-orb a" /><span className="mock-orb b" /><span className="mock-orb c" /></div>
      <div className="mock-script"><b>Host</b> Today: why the sky is blue.</div>
      <div className="mock-script"><b>Guest</b> It starts with how light scatters.</div>
      <Bars n={34} />
      <div className="mock-row"><span className="mock-pill">1×</span><span className="mock-pill on">1.25×</span><span className="mock-pill">1.5×</span></div>
    </div>
  );
}
function ReviewMock() {
  return (
    <div className="mock" aria-hidden="true">
      <div className="mock-rings"><span className="mock-ring r1"><b>12</b><small>due</small></span><span className="mock-ring r2"><b>86%</b><small>ready</small></span></div>
      <div className="mock-card">
        <b>What does V = I R link?</b>
        <span className="mock-opt">A · Energy</span>
        <span className="mock-opt right">B · Voltage ✓</span>
      </div>
    </div>
  );
}

const ROWS: { icon: IconName; kicker: string; title: string; text: string; points: string[]; art: ReactNode }[] = [
  { icon: "lesson", kicker: "Lessons", title: "Turn anything you have into a class", text: "Paste notes, add a PDF or snap a page. PodClass explains it step by step and reads it to you, part by part, in your language.", points: ["Text, PDFs and photos of pages", "Pause, repeat a part, change the speed", "Bookmarks, and picks up where you stopped"], art: <LessonMock /> },
  { icon: "live", kicker: "Live call", title: "Talk it through, out loud", text: "Pick a character and just speak. It answers in a natural voice, and you can interrupt any time, like a real call.", points: ["Four original characters", "Practise a language, with gentle corrections", "Type instead if you are somewhere quiet"], art: <CallMock /> },
  { icon: "podcast", kicker: "Podcast studio", title: "Make a podcast of your notes", text: "Two or three hosts discuss your material. Listen on a walk, with captions you can follow along.", points: ["Choose the hosts, the length and the language", "Edit the script, then hear it", "Download an MP3 or a ZIP"], art: <PodcastMock /> },
  { icon: "review", kicker: "Remember it", title: "Quizzes and a plan that fit your exam", text: "Review cards come back just before you would forget them, and the planner works back from your exam date.", points: ["Multiple-choice quizzes with explanations", "Daily review, never a pile of overdue cards", "A study plan with a day-by-day view"], art: <ReviewMock /> },
];

const FOR: { icon: IconName; title: string; text: string }[] = [
  { icon: "lesson", title: "Students", text: "Turn lecture notes and textbook pages into something you can listen to on the bus." },
  { icon: "voice", title: "Language learners", text: "Speak out loud with a patient partner that corrects you kindly, any time of day." },
  { icon: "plan", title: "People with an exam", text: "Tell it the date. It builds the daily plan and keeps the reviews small." },
];

export function Tour() {
  return (
    <section className="tour" aria-labelledby="tour-h">
      <h2 id="tour-h">Everything from one set of notes</h2>
      {ROWS.map((r, i) => (
        <BlurFade key={r.kicker} inView className="tour-row" delay={0.05 * (i % 2)}>
          <div className="tour-text">
            <span className="tour-kicker"><Icon name={r.icon} size={16} /> {r.kicker}</span>
            <h3>{r.title}</h3>
            <p className="muted">{r.text}</p>
            <ul>{r.points.map((p) => <li key={p}><Icon name="check" size={16} /> {p}</li>)}</ul>
          </div>
          <div className="tour-art">{r.art}</div>
        </BlurFade>
      ))}
    </section>
  );
}

export function WhoFor() {
  return (
    <section className="whofor" aria-labelledby="whofor-h">
      <h2 id="whofor-h">Made for how you actually study</h2>
      <ul>
        {FOR.map((f) => (
          <li key={f.title} className="card">
            <Icon name={f.icon} size={24} />
            <h3>{f.title}</h3>
            <p className="muted">{f.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
