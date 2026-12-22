import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { StudyPackPage } from "./StudyPackPage";
import type { Lesson } from "../api/types";

const id = "lsn_0123456789abcdef";
const lesson = (status: string) =>
  ({ id, status, title: "Ohm", language: "en", level: "school", voice: "", error: null, created_at: 0, updated_at: 0,
    segments: [{ index: 0, kind: "t", display_text: "Voltage drives current.", spoken_text: "", audio_url: null, duration_ms: 0, grounding: null }] }) as unknown as Lesson;
const map = { lessonId: id, title: "m", nodes: [{ id: "a", label: "V", summary: "" }, { id: "b", label: "I", summary: "" }], edges: [{ from: "a", to: "b", label: "drives" }] };
const card = { id: "c1", lessonId: id, lessonTitle: "Ohm", front: "What drives current?", back: "Voltage", pKnown: 0, intervalDays: 0, dueAt: 0 };

function api(over: Record<string, unknown> = {}) {
  return {
    getLesson: vi.fn().mockResolvedValue(lesson("completed")),
    getConceptMap: vi.fn().mockResolvedValue(map),
    makeReviewCards: vi.fn().mockResolvedValue({ added: 1, total: 1 }),
    getDueCards: vi.fn().mockResolvedValue([card]),
    ...over,
  } as never;
}

describe("StudyPackPage", () => {
  it("shows parts, links and questions; Refresh asks for a new map; PowerPoint is saved with the right name", async () => {
    const a = api();
    const save = vi.fn();
    const print = vi.fn();
    render(<StudyPackPage api={a} lessonId={id} save={save} print={print} />);
    expect(await screen.findByText("Voltage drives current.")).toBeInTheDocument();
    expect(screen.getByText("V → drives → I")).toBeInTheDocument();
    expect(screen.getByText("What drives current?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Save as PDF/ }));
    expect(print).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect((a as unknown as { getConceptMap: ReturnType<typeof vi.fn> }).getConceptMap).toHaveBeenLastCalledWith(id, true));
    await userEvent.click(screen.getByRole("button", { name: "Download PowerPoint" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[1]).toBe("ohm-study-pack.pptx");
  });
  it("still makes a pack when the map and questions fail, and says what is missing", async () => {
    render(<StudyPackPage api={api({ getConceptMap: vi.fn().mockRejectedValue(new Error("x")), getDueCards: vi.fn().mockRejectedValue(new Error("x")) })} lessonId={id} />);
    expect(await screen.findByText("Voltage drives current.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("missing the concept map and the review questions");
  });
  it("refuses an unfinished lesson", async () => {
    render(<StudyPackPage api={api({ getLesson: vi.fn().mockResolvedValue(lesson("generating")) })} lessonId={id} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("not finished");
  });
});
