// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildPack, packFileName, plainText, shorten } from "./buildPack";
import { makePptx } from "./makePptx";
import type { Lesson, ReviewCard } from "../api/types";
import JSZip from "jszip";

const lesson = {
  id: "lsn_0123456789abcdef", status: "completed", title: "Ohm's law: V = I R", language: "en", level: "school", voice: "", error: null,
  created_at: 0, updated_at: 0,
  segments: [
    { index: 0, kind: "teaching", display_text: "Voltage is **pushed** current. $$V = I R$$ holds.", spoken_text: "", audio_url: null, duration_ms: 0, grounding: null },
    { index: 1, kind: "teaching", display_text: "   ", spoken_text: "", audio_url: null, duration_ms: 0, grounding: null },
    { index: 2, kind: "teaching", display_text: "हिन्दी पाठ भी काम करता है।", spoken_text: "", audio_url: null, duration_ms: 0, grounding: null },
  ],
} as unknown as Lesson;
const card = (id: string, lessonId: string): ReviewCard => ({ id, lessonId, lessonTitle: "t", front: `Q ${id}?`, back: `A ${id}`, pKnown: 0, intervalDays: 0, dueAt: 0 });

describe("study pack", () => {
  it("strips markup, drops empty parts, keeps only this lesson's cards, names links by label", () => {
    const pack = buildPack(lesson, { lessonId: lesson.id, title: "x", nodes: [{ id: "a", label: "Voltage", summary: "" }, { id: "b", label: "Current", summary: "" }], edges: [{ from: "a", to: "b", label: "drives" }] }, [card("1", lesson.id), card("2", "lsn_other")], 5);
    expect(pack.sections.map((s) => s.text)).toEqual(["Voltage is pushed current. V = I R holds.", "हिन्दी पाठ भी काम करता है।"]);
    expect(pack.sections.map((x) => x.heading)).toEqual(["Part 1", "Part 2"]);
    expect(pack.links).toEqual(["Voltage → drives → Current"]);
    expect(pack.cards).toEqual([{ front: "Q 1?", back: "A 1" }]);
  });
  it("shortens at a sentence end and never mid-word", () => {
    expect(shorten("One two three four five. Six seven eight nine ten.", 30)).toBe("One two three four five.");
    expect(shorten("short", 30)).toBe("short");
    expect(shorten("aaaa bbbb cccc dddd eeee ffff", 12)).toBe("aaaa bbbb…");
    expect(plainText("a  `b`\n c")).toBe("a b c");
  });
  it("file names keep letters of any language", () => {
    expect(packFileName(buildPack(lesson, null, [], 0))).toBe("ohm-s-law-v-i-r-study-pack");
    expect(packFileName({ ...buildPack(lesson, null, [], 0), title: "!!!" })).toBe("study-pack-study-pack");
  });
  it("makes a real .pptx: cover, parts, links, one slide per question, answer in notes", async () => {
    const pack = buildPack(lesson, { lessonId: lesson.id, title: "x", nodes: [{ id: "a", label: "V", summary: "" }, { id: "b", label: "I", summary: "" }], edges: [{ from: "a", to: "b", label: "drives" }] }, [card("1", lesson.id), card("2", lesson.id)], 0);
    const bytes = new Uint8Array(await makePptx(pack));
    const zip = await JSZip.loadAsync(bytes);
    const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
    expect(slides).toHaveLength(1 + 2 + 1 + 2);
    const all = (await Promise.all(slides.map((n) => zip.file(n)!.async("string")))).join("");
    expect(all).toContain("Ohm&apos;s law: V = I R");
    expect(all).toContain("हिन्दी");
    expect(all).toContain("V → drives → I");
    if (process.env["PACK_OUT"]) (await import("node:fs")).writeFileSync(process.env["PACK_OUT"], bytes);
  });
});
