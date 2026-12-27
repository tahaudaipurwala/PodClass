import userEvent from "@testing-library/user-event";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { jsonResponse, lesson } from "./test/fakes";

afterEach(() => {
  window.location.hash = "";
  vi.unstubAllGlobals();
});

describe("App routing", () => {
  it("opens on the input page", async () => {
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Turn your notes into a lesson" })).toBeInTheDocument();
  });

  it("opens the lesson named in the URL (so a refresh restores it)", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse(200, lesson({ status: "completed", title: "Restored" })))));
    window.location.hash = "#/lesson/lsn_0123456789abcdef";
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Restored" })).toBeInTheDocument();
  });

  it("follows the back button between pages", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse(200, lesson({ status: "completed", title: "T" })))));
    window.location.hash = "#/lesson/lsn_0123456789abcdef";
    render(<App />);
    await screen.findByRole("heading", { name: "T" });
    await act(async () => {
      window.location.hash = "";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.getByRole("heading", { name: "Turn your notes into a lesson" })).toBeInTheDocument();
  });

  it("treats a malformed lesson id as the input page", async () => {
    window.location.hash = "#/lesson/../../etc";
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Turn your notes into a lesson" })).toBeInTheDocument();
  });

  it("shows the public landing page, and none of the app, when the server requires sign-in", async () => {
    window.location.hash = "";
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse(200, { auth_required: true, user: null }))));
    render(<App />);
    expect((await screen.findAllByRole("link", { name: "Create your account" })).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Library" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Turn your notes into a lesson" })).not.toBeInTheDocument();
  });

  it("opens the sign-in form from the landing page", async () => {
    window.location.hash = "#/signin";
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse(200, { auth_required: true, user: null }))));
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in to PodClass" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Library" })).not.toBeInTheDocument();
  });

  it("shows the app and a sign-out button once signed in", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse(200, { auth_required: true, user: { id: "usr_0123456789abcdef", username: "alice" } }))),
    );
    render(<App />);
    // Sign-out lives in the "More" panel.
    await userEvent.click(await screen.findByRole("button", { name: "More" }));
    expect(await screen.findByRole("button", { name: "Sign out (alice)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Library" })).toBeInTheDocument();
  });
});
