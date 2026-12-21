import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiClient } from "../api/client";
import type { SocraticTurn, SpeechInput, VivaExam } from "../api/types";
import { lessonHash } from "../router";
import { MAX_RECORDING_SECONDS, useRecorder, type RecorderDeps } from "../voice/useRecorder";

type Api = Pick<ApiClient, "startViva" | "answerViva" | "socraticNext" | "getSpeechInput" | "transcribe">;

const SCORE_TEXT = ["Not yet", "A fragment", "Mostly there", "Complete"];

function message(e: unknown): string {
  return e instanceof Error ? e.message : "That did not work.";
}

/** An answer box with an optional microphone. The words are always shown and can be edited before sending. */
function AnswerBox({ api, label, value, onChange, disabled, recorderDeps }: {
  api: Api;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  recorderDeps?: RecorderDeps | undefined;
}) {
  const recorder = useRecorder(recorderDeps);
  const [speech, setSpeech] = useState<SpeechInput | null>(null);
  const [hearing, setHearing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const recording = recorder.state.status === "recording";
  const seconds = recorder.state.status === "recording" ? recorder.state.seconds : 0;
  useEffect(() => {
    if (recording && seconds >= MAX_RECORDING_SECONDS) void toggle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, seconds]);
  useEffect(() => {
    api.getSpeechInput().then(setSpeech).catch(() => setSpeech(null));
  }, [api]);

  async function toggle() {
    setProblem(null);
    if (!recording) {
      await recorder.start();
      return;
    }
    const blob = await recorder.stop();
    if (!blob) return;
    setHearing(true);
    try {
      const t = await api.transcribe(blob);
      onChange(value === "" ? t.text : `${value} ${t.text}`);
    } catch (e) {
      setProblem(message(e));
    } finally {
      setHearing(false);
    }
  }

  return (
    <div>
      <label htmlFor="practice-answer">{label}</label>
      <textarea id="practice-answer" rows={4} value={value} maxLength={2000} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
      {speech?.available && (
        <button type="button" onClick={() => void toggle()} disabled={disabled || hearing}>
          {recording ? "Stop and write it down" : hearing ? "Listening…" : "Answer by voice"}
        </button>
      )}
      {(recorder.state.error ?? problem) && <p role="alert">{recorder.state.error ?? problem}</p>}
      {speech?.available && <p className="muted">Check the words before you send them: speech recognition can make mistakes.</p>}
    </div>
  );
}

function Viva({ api, lessonId, recorderDeps }: { api: Api; lessonId: string; recorderDeps?: RecorderDeps | undefined }) {
  const [count, setCount] = useState(5);
  const [exam, setExam] = useState<VivaExam | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      setExam(await api.startViva(lessonId, count));
      setAnswer("");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function send(index: number) {
    if (!exam) return;
    setBusy(true);
    setError(null);
    try {
      setExam(await api.answerViva(exam.id, index, answer.trim()));
      setAnswer("");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  if (!exam) {
    return (
      <section aria-labelledby="viva-heading">
        <h2 id="viva-heading">Viva: an oral exam on this lesson</h2>
        <p className="muted">The AI asks questions from the lesson, you answer in your own words (typed or by voice), and each answer is marked with feedback.</p>
        <label htmlFor="viva-count">Number of questions</label>
        <select id="viva-count" value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={busy}>
          {[3, 4, 5, 6, 8].map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <button type="button" className="primary" onClick={() => void start()} disabled={busy}>{busy ? "Writing questions…" : "Start the viva"}</button>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }

  const current = exam.questions.find((q) => !q.answered);
  return (
    <section aria-labelledby="viva-heading">
      <h2 id="viva-heading">Viva</h2>
      <p role="status">Marks so far: {exam.total} of {exam.maximum} ({exam.answered} of {exam.questions.length} answered)</p>
      <ol>
        {exam.questions.filter((q) => q.answered).map((q) => (
          <li key={q.index}>
            <strong>{q.question}</strong>
            <p>You said: {q.answer}</p>
            <p><strong>{q.score ?? 0} / 3 · {SCORE_TEXT[q.score ?? 0]}.</strong> {q.feedback}</p>
            {q.missed.length > 0 && <p>Missed: {q.missed.join("; ")}</p>}
            {q.keyPoints.length > 0 && <details><summary>A good answer includes</summary><ul>{q.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul></details>}
          </li>
        ))}
      </ol>
      {current ? (
        <div>
          <h3>Question {current.index + 1}</h3>
          <p>{current.question}</p>
          <AnswerBox api={api} label="Your answer" value={answer} onChange={setAnswer} disabled={busy} recorderDeps={recorderDeps} />
          <button type="button" className="primary" onClick={() => void send(current.index)} disabled={busy || answer.trim() === ""}>{busy ? "Marking…" : "Send answer"}</button>
        </div>
      ) : (
        <div>
          <p><strong>Finished: {exam.total} of {exam.maximum}.</strong> These marks are an AI's judgement against the lesson, not an official grade.</p>
          <button type="button" onClick={() => setExam(null)}>Try again with new questions</button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function Socratic({ api, lessonId, recorderDeps }: { api: Api; lessonId: string; recorderDeps?: RecorderDeps | undefined }) {
  const [turns, setTurns] = useState<SocraticTurn[]>([]);
  const [wrapUp, setWrapUp] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const turnsRef = useRef<SocraticTurn[]>([]);

  const next = useCallback(async (history: SocraticTurn[]) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.socraticNext(lessonId, history);
      if (r.understood) {
        setWrapUp(r.wrapUp);
      } else {
        const updated = [...history, { role: "tutor" as const, text: r.question }];
        turnsRef.current = updated;
        setTurns(updated);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }, [api, lessonId]);

  async function reply() {
    const updated = [...turnsRef.current, { role: "student" as const, text: text.trim() }];
    turnsRef.current = updated;
    setTurns(updated);
    setText("");
    await next(updated);
  }

  if (!started) {
    return (
      <section aria-labelledby="socratic-heading">
        <h2 id="socratic-heading">Socratic: work it out with guiding questions</h2>
        <p className="muted">The tutor will not tell you the answer. It asks one question at a time and nudges you until you can explain the idea yourself.</p>
        <button type="button" className="primary" onClick={() => { setStarted(true); void next([]); }}>Start</button>
      </section>
    );
  }
  const waitingForStudent = !busy && !wrapUp && turns.length > 0 && turns[turns.length - 1]!.role === "tutor";
  return (
    <section aria-labelledby="socratic-heading">
      <h2 id="socratic-heading">Socratic</h2>
      <ul className="chat">
        {turns.map((t, i) => (
          <li key={i}><strong>{t.role === "tutor" ? "Tutor" : "You"}:</strong> {t.text}</li>
        ))}
      </ul>
      {busy && <p role="status">Thinking…</p>}
      {wrapUp !== null && (
        <div role="status">
          <p><strong>You got it.</strong> {wrapUp}</p>
          <button type="button" onClick={() => { setTurns([]); turnsRef.current = []; setWrapUp(null); setStarted(false); }}>Start again</button>
        </div>
      )}
      {waitingForStudent && (
        <div>
          <AnswerBox api={api} label="Your reply" value={text} onChange={setText} disabled={busy} recorderDeps={recorderDeps} />
          <button type="button" className="primary" onClick={() => void reply()} disabled={text.trim() === ""}>Reply</button>
        </div>
      )}
      {turns.length >= 14 && !wrapUp && <p className="muted">This conversation is getting long. Start again to keep it sharp.</p>}
      {error && (
        <p role="alert">{error} <button type="button" onClick={() => void next(turnsRef.current)}>Try again</button></p>
      )}
    </section>
  );
}

/** Practise a finished lesson by being asked: a viva (oral exam) or a Socratic conversation. */
export function PracticePage({ api, lessonId, recorderDeps }: { api: Api; lessonId: string; recorderDeps?: RecorderDeps | undefined }) {
  const [mode, setMode] = useState<"viva" | "socratic">("viva");
  return (
    <section>
      <h1>Practise this lesson</h1>
      <p><a href={lessonHash(lessonId)}>Back to the lesson</a></p>
      <div role="tablist" aria-label="Practice mode" className="row">
        <button role="tab" aria-selected={mode === "viva"} onClick={() => setMode("viva")}>Viva</button>
        <button role="tab" aria-selected={mode === "socratic"} onClick={() => setMode("socratic")}>Socratic</button>
      </div>
      {mode === "viva" ? <Viva api={api} lessonId={lessonId} recorderDeps={recorderDeps} /> : <Socratic api={api} lessonId={lessonId} recorderDeps={recorderDeps} />}
    </section>
  );
}
