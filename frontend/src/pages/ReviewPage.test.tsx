import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ReviewPage } from "./ReviewPage";
import type { ReviewCard } from "../api/types";

const card: ReviewCard = { id: "cpt_0123456789abcdef", lessonId: "lsn_0123456789abcdef", lessonTitle: "Ohm's law", front: "Ohm's law - recall the definition", back: "V = I R", pKnown: 0.3, intervalDays: 0, dueAt: 1 };
const summary = (due: number) => ({ total: 2, due, mastered: 0, averagePKnown: 0.3, lessons: [] });

describe("ReviewPage", () => {
  it("hides the answer until asked, then grades and loads the next state", async () => {
    const getDueCards = vi.fn().mockResolvedValueOnce([card]).mockResolvedValueOnce([]);
    const gradeCard = vi.fn(async () => card);
    const getMastery = vi.fn().mockResolvedValueOnce(summary(1)).mockResolvedValueOnce(summary(0));
    render(<ReviewPage api={{ getDueCards, gradeCard, getMastery, makeReviewCards: vi.fn(), listLessons: async () => [], makeRevisionEpisode: vi.fn() }} />);
    expect(await screen.findByText(card.front)).toBeInTheDocument();
    expect(screen.queryByText("V = I R")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show the answer" }));
    expect(screen.getByText("V = I R")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Good" }));
    expect(gradeCard).toHaveBeenCalledWith(card.id, "good");
    expect(await screen.findByText(/Nothing is due/)).toBeInTheDocument();
  });

  it("makes cards from a finished lesson", async () => {
    const makeReviewCards = vi.fn(async () => ({ added: 2, total: 2 }));
    render(
      <ReviewPage
        api={{
          getDueCards: async () => [],
          gradeCard: vi.fn(),
          getMastery: async () => summary(0),
          makeReviewCards,
          makeRevisionEpisode: vi.fn(),
          listLessons: async () => [{ id: "lsn_0123456789abcdef", status: "completed", title: "Ohm's law", language: "en", level: "undergraduate", created_at: 1, segment_count: 5 }],
        }}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Make cards" }));
    expect(makeReviewCards).toHaveBeenCalledWith("lsn_0123456789abcdef");
    expect(await screen.findByText(/Added 2 cards/)).toBeInTheDocument();
  });

  it("shows an error when the server is down", async () => {
    const down = async () => {
      throw new Error("The PodClass server is not running");
    };
    render(<ReviewPage api={{ getDueCards: down, gradeCard: vi.fn(), getMastery: down, makeReviewCards: vi.fn(), listLessons: down, makeRevisionEpisode: vi.fn() }} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("not running");
  });

  it("starts a spoken revision and opens the lesson", async () => {
    const makeRevisionEpisode = vi.fn(async () => "lsn_00000000000000aa");
    render(
      <ReviewPage
        api={{ getDueCards: async () => [], gradeCard: vi.fn(), getMastery: async () => summary(3), makeReviewCards: vi.fn(), listLessons: async () => [], makeRevisionEpisode }}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: /3 minute revision/ }));
    expect(makeRevisionEpisode).toHaveBeenCalled();
    expect(window.location.hash).toBe("#/lesson/lsn_00000000000000aa");
  });
});
