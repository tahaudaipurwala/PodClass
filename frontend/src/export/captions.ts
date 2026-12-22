import type { Podcast } from "../api/types";
import { ROLE_LABEL, turnStarts } from "../podcast/roles";

function stamp(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}

/** Subtitles (SubRip) for the finished episode, timed like the player's own highlighting. Empty if a part is not voiced. */
export function makeSrt(podcast: Podcast): string {
  if (podcast.turns.length === 0 || podcast.turns.some((t) => t.duration_ms === null)) return "";
  const starts = turnStarts(podcast.turns);
  return podcast.turns
    .map((t, i) => `${i + 1}\n${stamp(starts[i]!)} --> ${stamp(starts[i]! + (t.duration_ms ?? 0) / 1000)}\n${ROLE_LABEL[t.speaker]}: ${t.text.replace(/\s*\n\s*/g, " ")}\n`)
    .join("\n");
}

/** The script as plain text, one paragraph per turn. */
export function makeTranscript(podcast: Podcast): string {
  return `${podcast.title}\n\n` + podcast.turns.map((t) => `${ROLE_LABEL[t.speaker]}: ${t.text}`).join("\n\n") + "\n";
}

export function fileSlug(title: string): string {
  const s = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s !== "" ? s.slice(0, 60) : "podcast";
}
