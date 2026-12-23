import { Loading } from "../ui/Skeleton";
import { useEffect, useState } from "react";
import { ApiError, type ApiClient } from "../api/client";
import type { SharedLesson } from "../api/types";
import { RichText } from "../rich/RichText";

type Api = Pick<ApiClient, "getShared" | "audioUrl">;

/** What someone sees when they open a lesson link: the text and the audio, read-only, no sign-in. */
export function SharedLessonPage({ api, token }: { api: Api; token: string }) {
  const [lesson, setLesson] = useState<SharedLesson | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.getShared(token).then(
      (l) => live && setLesson(l),
      (e: unknown) => live && setProblem(e instanceof ApiError && e.status === 404 ? "This link does not work. The person may have turned it off." : "Could not open the lesson. Please try again later."),
    );
    return () => {
      live = false;
    };
  }, [api, token]);

  return (
    <main id="main" tabIndex={-1}>
      <h1>{lesson ? lesson.title || "Shared lesson" : "Shared lesson"}</h1>
      {problem && <p role="alert">{problem}</p>}
      {!lesson && !problem && <Loading />}
      {lesson && (
        <>
          <p className="muted">A read-only copy shared with you. It was written by an AI from someone’s notes, so check important facts.</p>
          {lesson.parts.map((p) => {
            const src = api.audioUrl(p.audioUrl);
            return (
              <article key={p.index} className="card" aria-label={`Part ${p.index + 1}`}>
                <RichText text={p.text} />
                {src !== null && <audio controls preload="none" src={src} aria-label={`Listen to part ${p.index + 1}`} />}
              </article>
            );
          })}
          <p><a href="#/">Make your own lessons with PodClass</a></p>
        </>
      )}
    </main>
  );
}
