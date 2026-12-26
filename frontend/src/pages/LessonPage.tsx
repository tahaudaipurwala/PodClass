import { Loading } from "../ui/Skeleton";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, type ApiClient } from "../api/client";
import type { LessonStatus, Segment } from "../api/types";
import type { Connection } from "../lesson/lessonState";
import { OfflineButton } from "../offline/OfflineControls";
import type { OfflineLibrary } from "../offline/offlineLibrary";
import { useLesson, type EventSourceFactory } from "../lesson/useLesson";
import { PlayerBar, formatTime } from "../player/PlayerBar";
import { usePlaybackMemory } from "../player/usePlaybackMemory";
import { usePlayer, type AudioFactory } from "../player/usePlayer";
import { ShareControl } from "./ShareControl";
import { RichText } from "../rich/RichText";
import type { LessonStore } from "../storage/store";
import { mapHash, packHash, practiceHash, quizHash } from "../router";
import { TutorPanel } from "../tutor/TutorPanel";
import type { RecorderDeps } from "../voice/useRecorder";
import { useTutor } from "../tutor/useTutor";
import { useDeviceReader } from "../lesson/useDeviceReader";
import type { SynthLike } from "../podcast/deviceVoice";

/** Live "what is it doing, for how long" line, so a slow step is visible instead of a silent spinner. */
function Elapsed({ api, lessonId }: { api: Pick<ApiClient, "getLesson">; lessonId: string }) {
  const [seconds, setSeconds] = useState(0);
  const [stage, setStage] = useState<string | null>(null);
  useEffect(() => {
    const t = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    let live = true;
    const poll = () => {
      api.getLesson(lessonId).then((l) => live && setStage(l.stage ?? null), () => undefined);
    };
    poll();
    const t = window.setInterval(poll, 3000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [api, lessonId]);
  return (
    <p className="muted" aria-live="off">
      {stage ?? "Starting"} · {seconds}s{seconds > 60 ? ". This is slower than usual: Settings → Recent Google calls shows which step is waiting." : ""}
    </p>
  );
}

const STATUS_TEXT: Record<LessonStatus, string> = {
  generating: "Preparing your lesson…",
  completed: "Lesson ready",
  failed: "The lesson could not be made",
  cancelled: "Stopped",
};

const KIND_TEXT: Record<string, string> = {
  introduction: "Introduction",
  concept: "Idea",
  equation_walkthrough: "Equation",
  worked_example: "Worked example",
  recap: "Recap",
  quiz: "Quick check",
};

const NO_SEGMENTS: Segment[] = [];

const kindLabel = (kind: string): string =>
  KIND_TEXT[kind] ?? kind.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function connectionHint(connection: Connection, status: LessonStatus): string | null {
  if (status !== "generating") return null;
  if (connection === "reconnecting") return "Connection lost. Reconnecting…";
  if (connection === "closed") return "Live updates stopped. Reload the page to continue.";
  return null;
}

const SegmentCard = memo(function SegmentCard({
  segment,
  total,
  current,
  onPlay,
  audioNote,
  deviceVoice,
}: {
  audioNote: string | null;
  deviceVoice: { canSpeak: boolean; reading: number | null; readFrom: (i: number) => void; stop: () => void } | null;
  segment: Segment;
  total: number | null;
  current: boolean;
  onPlay: (index: number) => void;
}) {
  return (
    <article
      className={`card segment${current ? " segment-current" : ""}`}
      aria-label={`Part ${segment.index + 1}: ${kindLabel(segment.kind)}`}
      aria-current={current ? "true" : undefined}
    >
      <header>
        <span className="chip">{kindLabel(segment.kind)}</span>
        <span className="muted">
          Part {segment.index + 1}
          {total !== null ? ` of ${total}` : ""}
        </span>
      </header>
      <RichText text={segment.display_text} />
      {segment.grounding !== null && <GroundingBadge value={segment.grounding} />}
      <details>
        <summary>What is said aloud</summary>
        <p className="narration">{segment.spoken_text}</p>
      </details>
      {segment.audio_url === null ? (
        <>
          <p className="muted">No audio for this part (text only).{audioNote !== null && ` ${audioNote}`}</p>
          {deviceVoice !== null && deviceVoice.canSpeak && (
            deviceVoice.reading === segment.index ? (
              <button className="link-button" onClick={deviceVoice.stop}>Stop reading</button>
            ) : (
              <button className="link-button" onClick={() => deviceVoice.readFrom(segment.index)}>Read aloud with this device's voice</button>
            )
          )}
          {deviceVoice !== null && !deviceVoice.canSpeak && <p className="muted">This device has no voice for this language.</p>}
        </>
      ) : (
        <button className="link-button" onClick={() => onPlay(segment.index)}>
          Play from here
        </button>
      )}
    </article>
  );
});

export interface LessonPageProps {
  api: ApiClient;
  lessonId: string;
  onNew: () => void;
  /** Opens a podcast made from this lesson. Optional so older callers and tests keep working. */
  onOpenPodcast?: (podcastId: string) => void;
  createEventSource?: EventSourceFactory;
  createAudio?: AudioFactory;
  /** Tests give a scripted microphone. */
  recorder?: RecorderDeps;
  /** What the browser remembers (recent lessons, playback position). */
  store: LessonStore;
  /** Lessons kept on this device. Without it the page works as before. */
  offline?: OfflineLibrary | undefined;
  /** Tests give a fake browser voice. */
  synth?: SynthLike | null;
}

export function LessonPage({ api, lessonId, onNew, onOpenPodcast, createEventSource, createAudio, recorder, store, offline, synth }: LessonPageProps) {
  const savedCopy = useMemo(() => (offline ? (id: string) => offline.get(id) : undefined), [offline]);
  const { lesson, connection, loadError, notFound, fromDevice } = useLesson(api, lessonId, createEventSource, savedCopy);
  const segments = lesson?.segments ?? NO_SEGMENTS;
  const { state: player, controller } = usePlayer(api, segments, lesson !== null && lesson.status !== "generating", createAudio);
  const { saved } = usePlaybackMemory(store, lessonId, lesson === null ? null : lesson.title, player);
  const resume =
    saved !== null && segments.some((s) => s.index === saved.part && api.audioUrl(s.audio_url) !== null)
      ? { part: saved.part, seconds: saved.seconds }
      : null;
  // A lesson the server no longer has must not stay in "recent lessons".
  useEffect(() => {
    if (notFound) void store.removeLesson(lessonId);
  }, [notFound, store, lessonId]);
  const lessonDone = lesson !== null && lesson.status !== "generating";
  const tutorApi = useTutor(api, lessonId, lesson !== null);
  const snapshot = tutorApi.tutor;
  const reader = useDeviceReader(segments, lesson?.language ?? "en", synth);
  const tutorOpen =
    snapshot !== null && (snapshot.state === "interrupted" || snapshot.state === "answering" || snapshot.state === "answer_playing");

  // The student presses "Ask": stop the sound FIRST (nothing waits for the network), then tell the server where.
  const interrupt = useCallback(() => {
    const place = controller.place();
    controller.pause();
    if (place !== null) void tutorApi.interrupt({ segment_index: place.index, offset_ms: Math.round(place.seconds * 1000) });
  }, [controller, tutorApi]);

  // Leaves the tutor (Resume, or any play button) and plays the lesson from the stored place.
  const resumeLesson = useCallback(async () => {
    const reply = await tutorApi.resume();
    if (reply === null) return;
    if (reply.resume_at !== null) controller.start(reply.resume_at.segment_index, reply.resume_at.offset_ms / 1000);
  }, [controller, tutorApi]);

  const cancelAnswer = useCallback(() => {
    const point = snapshot?.resume_point ?? { segment_index: 0, offset_ms: 0 };
    void tutorApi.interrupt(point);
  }, [snapshot, tutorApi]);

  // The whole lesson was heard: tell the server once, so questions "about the lesson" become possible.
  const reportedEnd = useRef(false);
  useEffect(() => {
    if (player.status !== "finished") {
      reportedEnd.current = false;
      return;
    }
    if (reportedEnd.current || !lessonDone || snapshot === null) return;
    if (snapshot.state !== "playing" && snapshot.state !== "buffering") return;
    reportedEnd.current = true;
    const last = segments.length > 0 ? segments[segments.length - 1]!.index : null;
    if (last !== null) void tutorApi.finished(last);
  }, [player.status, lessonDone, snapshot, segments, tutorApi]);

  const [podcastBusy, setPodcastBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);

  async function stop() {
    setStopping(true);
    setStopError(null);
    try {
      await api.cancelLesson(lessonId);
    } catch (e) {
      // 409 means it just finished: the stream will say so. Anything else is worth showing.
      if (!(e instanceof ApiError && e.status === 409)) setStopError("Could not stop the lesson. Please try again.");
      setStopping(false);
    }
  }

  async function makePodcast() {
    if (lesson === null || onOpenPodcast === undefined) return;
    setPodcastBusy(true);
    setStopError(null);
    try {
      const text = [lesson.title, ...lesson.segments.map((s) => s.display_text)].join("\n\n").slice(0, 12000);
      const made = await api.createPodcast({ notes: text, language: lesson.language, hosts: 2, minutes: 5 });
      onOpenPodcast(made.id);
    } catch (e) {
      setStopError(e instanceof ApiError ? e.message : "Could not start the podcast. Please try again.");
      setPodcastBusy(false);
    }
  }

  if (loadError !== null) {
    return (
      <section className="card" role="alert">
        <h1>Lesson not available</h1>
        <p>{loadError}</p>
        <button className="primary" onClick={onNew}>
          Make a new lesson
        </button>
      </section>
    );
  }
  if (lesson === null) {
    return (
      <section className="card" aria-busy="true">
        <Loading />
      </section>
    );
  }

  const stopped = snapshot?.resume_point ?? null;
  const aboutLabel = stopped === null ? null : `part ${stopped.segment_index + 1}, ${formatTime(stopped.offset_ms / 1000)}`;
  const generating = lesson.status === "generating";
  const total = generating ? null : lesson.segments.length;
  const hint = connectionHint(connection, lesson.status);

  return (
    <section className="lesson">
      <header className="lesson-header">
        <h1>{lesson.title !== "" ? lesson.title : "Your lesson"}</h1>
        <p className={`status status-${lesson.status}`} role="status" aria-label="Lesson status" aria-live="polite">
          {STATUS_TEXT[lesson.status]}
          {generating && ` (${lesson.segments.length} ${lesson.segments.length === 1 ? "part" : "parts"} so far)`}
        </p>
        {generating && <Elapsed api={api} lessonId={lessonId} />}
        {hint !== null && <p className="muted">{hint}</p>}
        {lesson.status === "failed" && lesson.error !== null && (
          <p role="alert" className="error">
            {lesson.error.message}
          </p>
        )}
        {offline && <OfflineButton api={api} offline={offline} lessonId={lessonId} completed={lesson.status === "completed"} fromDevice={fromDevice} />}
        <div className="row">
          {generating && (
            <button onClick={() => void stop()} disabled={stopping}>
              {stopping ? "Stopping…" : "Stop"}
            </button>
          )}
          {!generating && (
            <button className="primary" onClick={onNew}>
              Make another lesson
            </button>
          )}
          {lesson.status === "completed" && reader.canSpeak && segments.some((x) => x.audio_url === null) && (
            reader.reading !== null ? (
              <button onClick={reader.stop}>Stop reading</button>
            ) : (
              <button onClick={() => reader.readFrom(0)}>Read the lesson aloud (this device's voice)</button>
            )
          )}
          {lesson.status === "completed" && (
            <a className="button" href={practiceHash(lessonId)}>
              Practise: viva and questions
            </a>
          )}
          {lesson.status === "completed" && (
            <a className="button" href={quizHash(lessonId)}>
              Quiz (multiple choice)
            </a>
          )}
          {lesson.status === "completed" && (
            <a className="button" href={mapHash(lessonId)}>
              Concept map
            </a>
          )}
          {lesson.status === "completed" && (
            <a className="button" href={packHash(lessonId)}>
              Study pack (PDF, PowerPoint)
            </a>
          )}
          {lesson.status === "completed" && onOpenPodcast !== undefined && lesson.language !== "hinglish" && (
            <button onClick={() => void makePodcast()} disabled={podcastBusy}>
              {podcastBusy ? "Starting the podcast…" : "Make a podcast from this lesson"}
            </button>
          )}
        </div>
        {lesson.status === "completed" && !fromDevice && <ShareControl api={api} lessonId={lessonId} />}
        {stopError !== null && (
          <p role="alert" className="error">
            {stopError}
          </p>
        )}
      </header>

      {lesson.segments.map((segment) => (
        <SegmentCard
          key={segment.index}
          segment={segment}
          audioNote={lesson.audio_note ?? null}
          deviceVoice={lesson.status === "completed" ? reader : null}
          total={total}
          current={player.currentIndex === segment.index}
          onPlay={(index) => {
            if (tutorOpen) void resumeLesson().then(() => controller.start(index));
            else controller.start(index);
          }}
        />
      ))}
      {snapshot !== null && (
        <TutorPanel
          api={api}
          snapshot={snapshot}
          tutor={tutorApi}
          aboutLabel={aboutLabel}
          lessonPlaying={player.status === "playing" || player.status === "loading"}
          onResume={() => void resumeLesson()}
          onCancelAnswer={cancelAnswer}
          language={lesson.language === "hi" || lesson.language === "hinglish" ? lesson.language : "en"}
          {...(recorder ? { recorder } : {})}
          {...(createAudio ? { createAudio } : {})}
        />
      )}
      <PlayerBar
        state={player}
        controller={controller}
        partCount={total}
        resume={resume}
        {...(tutorOpen ? { onPlayPause: () => void resumeLesson() } : {})}
        {...(snapshot !== null
          ? {
              onInterrupt: interrupt,
              interruptDisabled:
                tutorApi.busy ||
                tutorOpen ||
                !(player.status === "playing" || player.status === "loading" || player.status === "paused" || player.status === "waiting"),
            }
          : {})}
      />
    </section>
  );
}

/** How much of a part comes from the student's own notes. Word overlap only: it says where to look, not what is true. */
export function GroundingBadge({ value }: { value: number }) {
  if (!Number.isFinite(value)) return null; // never show "NaN%"
  const percent = Math.round(value * 100);
  const text =
    value >= 0.75
      ? `Mostly from your notes (${percent}%)`
      : value >= 0.4
        ? `Partly from your notes (${percent}%)`
        : `Mostly added by the model (${percent}% from your notes): check it`;
  return (
    <p className="muted grounding" title="Counts sentences whose key words appear in your notes. It cannot tell whether a sentence is true.">
      {text}
    </p>
  );
}
