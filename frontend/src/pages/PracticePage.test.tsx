import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PracticePage } from "./PracticePage";
import type { SocraticReply, VivaExam } from "../api/types";

const q = (index: number, answered = false) => ({
  index, question: `Question ${index + 1}?`, answered, score: answered ? 2 : null, answer: answered ? "my answer" : "",
  feedback: answered ? "Close." : "", covered: [], missed: answered ? ["point b"] : [], keyPoints: answered ? ["point a", "point b"] : [],
});
const exam = (done: number): VivaExam => ({
  id: "viv_0123456789abcdef", lessonId: "lsn_0123456789abcdef", title: "T",
  questions: [q(0, done > 0), q(1, done > 1), q(2, done > 2)],
  total: done * 2, maximum: 9, answered: done, finished: done === 3,
});

function setup() {
  const api = {
    startViva: vi.fn(async () => exam(0)),
    answerViva: vi.fn(async (_id: string, i: number) => exam(i + 1)),
    socraticNext: vi.fn(async (): Promise<SocraticReply> => ({ question: "What does a plant need?", hintLevel: 0, understood: false, wrapUp: "" })),
    getSpeechInput: vi.fn(async () => ({ available: false, languages: [] })),
    transcribe: vi.fn(),
  };
  render(<PracticePage api={api} lessonId="lsn_0123456789abcdef" />);
  return api;
}

describe("PracticePage", () => {
  it("runs a viva: question, answer, marks and feedback, then the finish line", async () => {
    const api = setup();
    await userEvent.click(screen.getByRole("button", { name: "Start the viva" }));
    expect(await screen.findByText("Question 1?")).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Send answer" });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Your answer"), "my answer");
    await userEvent.click(send);
    await waitFor(() => expect(api.answerViva).toHaveBeenCalledWith("viv_0123456789abcdef", 0, "my answer"));
    expect(await screen.findByText(/Close\./)).toBeInTheDocument();
    expect(screen.getByText("Question 2?")).toBeInTheDocument();
    expect(screen.getByText(/Marks so far: 2 of 9/)).toBeInTheDocument();
  });

  it("shows the finish and the honesty note after the last answer", async () => {
    const api = setup();
    api.startViva.mockResolvedValueOnce(exam(2));
    await userEvent.click(screen.getByRole("button", { name: "Start the viva" }));
    await userEvent.type(await screen.findByLabelText("Your answer"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Send answer" }));
    expect(await screen.findByText(/Finished: 6 of 9/)).toBeInTheDocument();
    expect(screen.getByText(/not an official grade/)).toBeInTheDocument();
  });

  it("holds a Socratic conversation and sends the whole history each time", async () => {
    const api = setup();
    await userEvent.click(screen.getByRole("tab", { name: "Socratic" }));
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText(/What does a plant need\?/)).toBeInTheDocument();
    expect(api.socraticNext).toHaveBeenLastCalledWith("lsn_0123456789abcdef", []);
    api.socraticNext.mockResolvedValueOnce({ question: "", hintLevel: 0, understood: true, wrapUp: "Light makes sugar." });
    await userEvent.type(screen.getByLabelText("Your reply"), "light");
    await userEvent.click(screen.getByRole("button", { name: "Reply" }));
    await waitFor(() => expect(api.socraticNext).toHaveBeenLastCalledWith("lsn_0123456789abcdef", [
      { role: "tutor", text: "What does a plant need?" },
      { role: "student", text: "light" },
    ]));
    expect(await screen.findByText(/Light makes sugar\./)).toBeInTheDocument();
  });

  it("says plainly when the server refuses", async () => {
    const api = setup();
    api.startViva.mockRejectedValueOnce(new Error("This lesson has no content yet."));
    await userEvent.click(screen.getByRole("button", { name: "Start the viva" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no content yet");
  });
});
