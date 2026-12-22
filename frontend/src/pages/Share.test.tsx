import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { ShareControl, shareLink } from "./ShareControl";
import { SharedLessonPage } from "./SharedLessonPage";
import { parseHash } from "../router";

const TOKEN = "shr_0123456789abcdef0123456789abcdef";
const id = "lsn_0123456789abcdef";

describe("ShareControl", () => {
  it("makes a link, copies it, and turns it off", async () => {
    const api = { getShare: vi.fn().mockResolvedValue(null), shareLesson: vi.fn().mockResolvedValue(TOKEN), unshareLesson: vi.fn().mockResolvedValue(undefined) };
    const copy = vi.fn().mockResolvedValue(undefined);
    render(<ShareControl api={api as never} lessonId={id} copy={copy} />);
    await userEvent.click(await screen.findByRole("button", { name: "Make a read-only link" }));
    const box = (await screen.findByLabelText(/Anyone with this link/)) as HTMLInputElement;
    expect(box.value).toBe(shareLink(TOKEN));
    expect(box.value).toContain(`#/shared/${TOKEN}`);
    await userEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(copy).toHaveBeenCalledWith(box.value);
    await userEvent.click(screen.getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Make a read-only link" })).toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveTextContent("no longer works");
  });
  it("shows an existing link, and says so when copying is refused", async () => {
    const api = { getShare: vi.fn().mockResolvedValue(TOKEN), shareLesson: vi.fn(), unshareLesson: vi.fn() };
    render(<ShareControl api={api as never} lessonId={id} copy={() => Promise.reject(new Error("no"))} />);
    await userEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    expect(screen.getByRole("status")).toHaveTextContent("select the link");
  });
});

describe("SharedLessonPage", () => {
  it("shows text and audio, nothing else", async () => {
    const api = { getShared: vi.fn().mockResolvedValue({ title: "Ohm", language: "en", level: "school", parts: [{ index: 0, text: "Voltage pushes current.", audioUrl: `/api/v1/shared/${TOKEN}/audio/0` }, { index: 1, text: "No sound here.", audioUrl: null }] }), audioUrl: (p: string | null) => p };
    const { container } = render(<SharedLessonPage api={api as never} token={TOKEN} />);
    expect(await screen.findByText("Voltage pushes current.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ohm");
    expect(container.querySelectorAll("audio")).toHaveLength(1);
    expect(container.querySelector("audio")?.getAttribute("src")).toBe(`/api/v1/shared/${TOKEN}/audio/0`);
  });
  it("explains a dead link", async () => {
    const api = { getShared: vi.fn().mockRejectedValue(new ApiError(404, "not_found", "x", false)), audioUrl: (p: string | null) => p };
    render(<SharedLessonPage api={api as never} token={TOKEN} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("turned it off");
  });
});

describe("shared route", () => {
  it("accepts only a well-formed token", () => {
    expect(parseHash(`#/shared/${TOKEN}`)).toEqual({ page: "shared", token: TOKEN });
    expect(parseHash("#/shared/shr_XYZ")).toEqual({ page: "new" });
    expect(parseHash(`#/shared/${TOKEN}/x`)).toEqual({ page: "new" });
  });
});
