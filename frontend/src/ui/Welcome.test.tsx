import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Welcome } from "./Welcome";

describe("Welcome card", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(cleanup);

  it("shows on a first visit, and 'Got it' hides it for good", async () => {
    const { unmount } = render(<Welcome />);
    expect(screen.getByRole("heading", { name: "Welcome to PodClass" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("heading", { name: "Welcome to PodClass" })).toBeNull();
    unmount();
    render(<Welcome />);
    expect(screen.queryByRole("heading", { name: "Welcome to PodClass" })).toBeNull();
  });

  it("still works when browser storage throws", async () => {
    const orig = Object.getOwnPropertyDescriptor(window, "localStorage")!;
    Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); }, configurable: true });
    try {
      render(<Welcome />);
      await userEvent.click(screen.getByRole("button", { name: "Got it" }));
      expect(screen.queryByRole("heading", { name: "Welcome to PodClass" })).toBeNull();
    } finally {
      Object.defineProperty(window, "localStorage", orig);
    }
  });
});
