import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "./Toast";
import { Loading } from "./Skeleton";

function Button({ kind }: { kind?: "ok" | "error" }) {
  const toast = useToast();
  return <button onClick={() => toast("Saved it", kind)}>go</button>;
}

describe("toasts", () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("shows a message, announces errors as alerts, and removes itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<ToastProvider><Button kind="error" /></ToastProvider>);
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Saved it");
    act(() => { vi.advanceTimersByTime(7100); });
    expect(screen.queryByText("Saved it")).toBeNull();
  });

  it("can be dismissed and keeps at most three", async () => {
    render(<ToastProvider><Button /></ToastProvider>);
    for (let i = 0; i < 5; i++) await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(screen.getAllByText("Saved it")).toHaveLength(3);
    await userEvent.click(screen.getAllByRole("button", { name: "Dismiss message" })[0]!);
    expect(screen.getAllByText("Saved it")).toHaveLength(2);
  });

  it("does nothing without a provider", async () => {
    render(<Button />);
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(screen.queryByText("Saved it")).toBeNull();
  });

  it("loading placeholder tells screen readers what is loading", () => {
    render(<Loading label="Loading the podcast…" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading the podcast…");
  });
});
