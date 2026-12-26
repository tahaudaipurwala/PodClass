import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LibraryItem } from "../api/types";
import { ContinueDock } from "./ContinueDock";

const item: LibraryItem = { kind: "lesson", id: "lsn_0123456789abcdef", title: "Ohm's law", language: "en", status: "completed", created_at: 1, duration_ms: 120000, parts: 3, bookmarks: 0, progress: { part: 0, segment: 1, offset_ms: 80000, completed: false, updated_at: 2 } };

describe("ContinueDock", () => {
  afterEach(cleanup);
  it("offers a one-tap way back to where you stopped", async () => {
    render(<ContinueDock api={{ listLibrary: vi.fn().mockResolvedValue([item]) }} page="library" />);
    const link = await screen.findByRole("link", { name: /Continue: Ohm's law/ });
    expect(link).toHaveAttribute("href", "#/lesson/lsn_0123456789abcdef");
    expect(screen.getByText(/stopped at 1:20/)).toBeInTheDocument();
  });
  it("stays out of the way on pages with their own player, and when nothing is in progress", async () => {
    const listLibrary = vi.fn().mockResolvedValue([item]);
    const { rerender } = render(<ContinueDock api={{ listLibrary }} page="lesson" />);
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(listLibrary).not.toHaveBeenCalled();
    rerender(<ContinueDock api={{ listLibrary: vi.fn().mockResolvedValue([]) }} page="new" />);
    await Promise.resolve();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
  it("shows nothing and does not crash when the server cannot be reached", async () => {
    render(<ContinueDock api={{ listLibrary: vi.fn().mockRejectedValue(new Error("down")) }} page="new" />);
    await Promise.resolve();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});
