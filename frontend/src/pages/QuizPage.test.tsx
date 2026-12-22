import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuizPage } from "./QuizPage";
import type { Quiz } from "../api/types";

const id = "lsn_0123456789abcdef";
const q = (i: number, over: Record<string, unknown> = {}) => ({ index: i, question: `Question ${i}?`, topic: i === 0 ? "Ohm" : "Units", options: ["a", "b", "c", "d"], answered: false, choice: -1, correct: -1, right: false, explanation: "", ...over });
const mk = (n: number, done: Array<{ choice: number; correct: number }> = []): Quiz => ({
  id: "qiz_0123456789abcdef", lessonId: id, title: "Ohm", score: done.filter((d) => d.choice === d.correct).length, answered: done.length, finished: done.length === n,
  questions: Array.from({ length: n }, (_, i) => { const d = done[i]; return q(i, d ? { answered: true, choice: d.choice, correct: d.correct, right: d.choice === d.correct, explanation: `Why ${i}.` } : {}); }),
});

afterEach(() => vi.useRealTimers());

describe("QuizPage", () => {
  it("runs a quiz, shows the right answer after each, scores it and saves the result", async () => {
    const answers = [{ choice: 1, correct: 1 }, { choice: 0, correct: 2 }, { choice: 3, correct: 3 }];
    const api = {
      startQuiz: vi.fn().mockResolvedValue(mk(3)),
      answerQuiz: vi.fn().mockImplementation(async (_id: string, index: number) => mk(3, answers.slice(0, index + 1))),
    };
    const saveResult = vi.fn().mockReturnValue([]);
    let t = 1000;
    render(<QuizPage api={api as never} lessonId={id} saveResult={saveResult} history={() => []} now={() => (t += 10_000)} />);
    await userEvent.click(screen.getByRole("button", { name: "Start the quiz" }));
    expect(await screen.findByText("Question 0?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check my answer" })).toBeDisabled();
    await userEvent.click(screen.getAllByRole("radio")[1]!);
    await userEvent.click(screen.getByRole("button", { name: "Check my answer" }));
    expect(await screen.findByText("Question 1?")).toBeInTheDocument();
    expect(api.answerQuiz).toHaveBeenCalledWith("qiz_0123456789abcdef", 0, 1);
    expect(screen.getByRole("status")).toHaveTextContent("Right.");
    await userEvent.click(screen.getAllByRole("radio")[0]!);
    await userEvent.click(screen.getByRole("button", { name: "Check my answer" }));
    expect(await screen.findByText("Question 2?")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Not quite.");
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(await screen.findByText(/Your score: 2 of 3/)).toBeInTheDocument();
    expect(api.answerQuiz).toHaveBeenLastCalledWith("qiz_0123456789abcdef", 2, -1);
    expect(saveResult).toHaveBeenCalledTimes(1);
    expect(saveResult.mock.calls[0]![0]).toMatchObject({ lessonId: id, score: 2, total: 3, topics: { Ohm: { right: 1, total: 1 }, Units: { right: 1, total: 2 } } });
  });

  it("an out-of-time question is sent as skipped", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = { startQuiz: vi.fn().mockResolvedValue(mk(3)), answerQuiz: vi.fn().mockResolvedValue(mk(3, [{ choice: -1, correct: 2 }])) };
    render(<QuizPage api={api as never} lessonId={id} saveResult={() => []} history={() => []} />);
    await userEvent.selectOptions(screen.getByLabelText("Time for each question"), "20");
    await userEvent.click(screen.getByRole("button", { name: "Start the quiz" }));
    await screen.findByText("Question 0?");
    expect(screen.getByRole("timer")).toHaveTextContent("20 s left");
    await act(async () => { await vi.advanceTimersByTimeAsync(21_000); });
    await waitFor(() => expect(api.answerQuiz).toHaveBeenCalledWith("qiz_0123456789abcdef", 0, -1));
    expect(await screen.findByText(/out of time/)).toBeInTheDocument();
  });

  it("shows an error and stays usable when the quiz cannot be made; lists weak topics", async () => {
    const api = { startQuiz: vi.fn().mockRejectedValue(new Error("The AI did not write enough usable questions. Try again.")), answerQuiz: vi.fn() };
    const past = [{ lessonId: id, title: "Ohm", at: 5, score: 0, total: 2, seconds: 5, topics: { Heat: { right: 0, total: 2 } } }];
    render(<QuizPage api={api as never} lessonId={id} saveResult={() => []} history={() => past} />);
    expect(screen.getByText(/Heat: 0 of 2 right/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start the quiz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("did not write enough");
    expect(screen.getByRole("button", { name: "Start the quiz" })).toBeEnabled();
  });
});
