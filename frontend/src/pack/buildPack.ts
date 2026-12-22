import type { ConceptMap, Lesson, ReviewCard } from "../api/types";

export interface PackSection {
  heading: string;
  text: string;
}
export interface StudyPack {
  title: string;
  language: string;
  level: string;
  /** When the pack was made; a "refresh" makes a new one from what the lesson and cards are now. */
  madeAt: number;
  sections: PackSection[];
  links: string[];
  cards: { front: string; back: string }[];
}

const MAX_SECTION = 700;
const MAX_CARDS = 40;

/** Screen text may hold LaTeX or code marks; a printed page or a slide should read as plain words. */
export function plainText(text: string): string {
  return text
    .replace(/\$\$?([^$]*)\$\$?/g, "$1")
    .replace(/[`*_#>]+/g, "")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cuts at a sentence end (or a space) so a slide never ends mid-word. */
export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (stop > max * 0.5) return cut.slice(0, stop + 1);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > 0 ? space : max)}…`;
}

export function buildPack(lesson: Lesson, map: ConceptMap | null, cards: ReviewCard[], now: number = Date.now()): StudyPack {
  const label = new Map((map?.nodes ?? []).map((n) => [n.id, n.label]));
  return {
    title: lesson.title,
    language: lesson.language,
    level: lesson.level,
    madeAt: now,
    sections: lesson.segments
      .map((s) => shorten(plainText(s.display_text), MAX_SECTION))
      .filter((text) => text !== "")
      .map((text, i) => ({ heading: `Part ${i + 1}`, text })),
    links: (map?.edges ?? []).map((e) => `${label.get(e.from) ?? e.from} → ${e.label} → ${label.get(e.to) ?? e.to}`),
    cards: cards
      .filter((c) => c.lessonId === lesson.id)
      .slice(0, MAX_CARDS)
      .map((c) => ({ front: plainText(c.front), back: plainText(c.back) })),
  };
}

export function packFileName(pack: StudyPack): string {
  const slug = pack.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${slug === "" ? "study-pack" : slug}-study-pack`;
}
