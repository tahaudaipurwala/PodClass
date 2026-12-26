import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CommandPalette, matches } from "./CommandPalette";

describe("CommandPalette", () => {
  it("matches every word of the query against the name", () => {
    expect(matches("live", { label: "Live call", hint: "live" })).toBe(true);
    expect(matches("long ses", { label: "Long session", hint: "sessions" })).toBe(true);
    expect(matches("podcast live", { label: "Live call", hint: "live" })).toBe(false);
  });

  it("filters as you type, moves with the arrow keys, goes on Enter and closes on Escape", () => {
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} />);
    const box = screen.getByRole("combobox", { name: "Search places" });
    expect(screen.getAllByRole("option").length).toBeGreaterThan(8);
    fireEvent.change(box, { target: { value: "set" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(window.location.hash).toBe("#/settings");
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("says so when nothing matches", () => {
    render(<CommandPalette open onClose={() => undefined} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "zzz" } });
    expect(screen.getByText(/Nothing called/)).toBeInTheDocument();
  });
});
