import { useEffect, useState } from "react";

export type Route =
  | { page: "new" }
  | { page: "lesson"; id: string }
  | { page: "podcasts" }
  | { page: "podcast"; id: string }
  | { page: "library" }
  | { page: "server" }
  | { page: "settings" }
  | { page: "agent" }
  | { page: "my-voice" }
  | { page: "live" }
  | { page: "claims" }
  | { page: "plan" }
  | { page: "quiz"; id: string }
  | { page: "shared"; token: string }
  | { page: "review" }
  | { page: "practice"; id: string }
  | { page: "map"; id: string }
  | { page: "pack"; id: string }
  | { page: "sessions" }
  | { page: "session"; id: string }
  | { page: "welcome" }
  | { page: "account" };

const LESSON_ID = /^lsn_[0-9a-f]{16}$/;
const PODCAST_ID = /^pod_[0-9a-f]{16}$/;
const SESSION_ID = /^ses_[0-9a-f]{16}$/;

/** "#/lesson/lsn_…" → lesson page; anything else (including a malformed id) → the input page. */
export function parseHash(hash: string): Route {
  // The public landing page and its sign-up / sign-in forms. Always reachable, so it can be previewed on a server that does not require sign-in.
  if (hash === "#/welcome" || hash === "#/signin" || hash === "#/signup" || hash === "#/forgot" || hash.startsWith("#/reset")) return { page: "welcome" };
  if (hash === "#/account") return { page: "account" };
  if (hash === "#/server") return { page: "server" };
  if (hash === "#/settings") return { page: "settings" };
  if (hash === "#/agent") return { page: "agent" };
  if (hash === "#/my-voice") return { page: "my-voice" };
  if (hash === "#/live") return { page: "live" };
  if (hash === "#/plan") return { page: "plan" };
  if (hash === "#/claims") return { page: "claims" };
  if (hash === "#/review") return { page: "review" };
  const map = /^#\/map\/([^/?#]+)$/.exec(hash)?.[1];
  if (map !== undefined && LESSON_ID.test(map)) return { page: "map", id: map };
  const quiz = /^#\/quiz\/([^/?#]+)$/.exec(hash)?.[1];
  if (quiz !== undefined && LESSON_ID.test(quiz)) return { page: "quiz", id: quiz };
  const shared = /^#\/shared\/(shr_[0-9a-f]{32})$/.exec(hash)?.[1];
  if (shared !== undefined) return { page: "shared", token: shared };
  const pack = /^#\/pack\/([^/?#]+)$/.exec(hash)?.[1];
  if (pack !== undefined && LESSON_ID.test(pack)) return { page: "pack", id: pack };
  const practice = /^#\/practice\/([^/?#]+)$/.exec(hash)?.[1];
  if (practice !== undefined && LESSON_ID.test(practice)) return { page: "practice", id: practice };
  if (hash === "#/library" || hash === "#/library/") return { page: "library" };
  if (hash === "#/session" || hash === "#/session/") return { page: "sessions" };
  const session = /^#\/session\/([^/?#]+)$/.exec(hash)?.[1];
  if (session !== undefined) return SESSION_ID.test(session) ? { page: "session", id: session } : { page: "sessions" };
  if (hash === "#/podcast" || hash === "#/podcast/") return { page: "podcasts" };
  const podcast = /^#\/podcast\/([^/?#]+)$/.exec(hash)?.[1];
  if (podcast !== undefined) return PODCAST_ID.test(podcast) ? { page: "podcast", id: podcast } : { page: "new" };
  const match = /^#\/lesson\/([^/?#]+)$/.exec(hash);
  const id = match?.[1];
  return id !== undefined && LESSON_ID.test(id) ? { page: "lesson", id } : { page: "new" };
}

export const podcastHash = (id: string): string => `#/podcast/${id}`;
export const studioHash = "#/podcast";
export const libraryHash = "#/library";
export const sessionsHash = "#/session";
export const sessionHash = (id: string): string => `#/session/${id}`;

export const mapHash = (id: string): string => `#/map/${id}`;
export const packHash = (id: string): string => `#/pack/${id}`;
export const quizHash = (id: string): string => `#/quiz/${id}`;
export const practiceHash = (id: string): string => `#/practice/${id}`;

export const lessonHash = (id: string): string => `#/lesson/${id}`;

/** The route follows the URL hash, so refresh and the back button just work. */
export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return parseHash(hash);
}
