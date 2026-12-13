import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "../api/client";
import type { Progress, Session } from "../api/types";
import { FakeAudio } from "../test/FakeAudio";
import { PART_LESSONS, SES_ID, bookmark, lesson, libraryItem, segment, session, sessionPart } from "../test/fakes";
import { LibraryPage } from "./LibraryPage";
import { SessionPage, SessionStartPage } from "./SessionPages";

const HASH2 = "b".repeat(64);
const lessonFor = (id: string) =>
  lesson({ id, status: "completed", segments: [0, 1].map((i) => segment(i, { audio_url: `/api/v1/audio/${id.slice(-1).repeat(64)}.wav` })) });

function fakeApi(states: Session[], over: Record<string, unknown> = {}) {
  let n = 0;
  const api = {
    getSession: vi.fn(() => Promise.resolve(states[Math.min(n++, states.length - 1)] as Session)),
    getLesson: vi.fn((id: string) => Promise.resolve(lessonFor(id))),
    getProgress: vi.fn((): Promise<Progress | null> => Promise.resolve(null)),
    putProgress: vi.fn((..._a: unknown[]) => Promise.resolve()),
    listBookmarks: vi.fn(() => Promise.resolve([])),
    createBookmark: vi.fn(() => Promise.resolve(bookmark())),
    deleteBookmark: vi.fn((_id: string) => Promise.resolve()),
    cancelSession: vi.fn((_id: string) => Promise.resolve()),
    resumeSession: vi.fn((_id: string) => Promise.resolve()),
    setSessionPosition: vi.fn((..._a: unknown[]) => Promise.resolve()),
    createSession: vi.fn((_r: unknown) => Promise.resolve({ id: SES_ID })),
    audioUrl: (path: string | null) => path,
    ...over,
  };
  return api as unknown as Omit<ApiClient, keyof typeof api> & typeof api;
}

describe("SessionStartPage", () => {
  it("starts a session with notes, language and minutes", async () => {
    const api = fakeApi([session()]);
    const onCreated = vi.fn();
    render(<SessionStartPage api={api} onCreated={onCreated} />);
    const user = userEvent.setup();
    expect(screen.getByRole("button", { name: "Plan my session" })).toBeDisabled();
    await user.type(screen.getByLabelText("Notes for the session"), " Entropy and heat. ");
    await user.clear(screen.getByLabelText("Length (minutes)"));
    await user.type(screen.getByLabelText("Length (minutes)"), "30");
    await user.selectOptions(screen.getByLabelText("Language"), "hi");
    await user.click(screen.getByRole("button", { name: "Plan my session" }));
    expect(api.createSession).toHaveBeenCalledWith({ notes: "Entropy and heat.", language: "hi", minutes: 30 });
    expect(onCreated).toHaveBeenCalledWith(SES_ID);
  });

  it("refuses a length outside 6 to 60 and shows a server refusal", async () => {
    const api = fakeApi([session()], { createSession: vi.fn(() => Promise.reject(new ApiError(429, "rate_limited", "busy", true))) });
    render(<SessionStartPage api={api} onCreated={() => undefined} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Notes for the session"), "x");
    await user.clear(screen.getByLabelText("Length (minutes)"));
    await user.type(screen.getByLabelText("Length (minutes)"), "3");
    expect(screen.getByRole("button", { name: "Plan my session" })).toBeDisabled();
    await user.clear(screen.getByLabelText("Length (minutes)"));
    await user.type(screen.getByLabelText("Length (minutes)"), "10");
    await user.click(screen.getByRole("button", { name: "Plan my session" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("busy");
  });
});

describe("SessionPage", () => {
  const audio = () => new FakeAudio();

  it("shows the outline and plays part 1 first, then reports progress for the server", async () => {
    const fake = new FakeAudio();
    const api = fakeApi([session()]);
    render(<SessionPage api={api} sessionId={SES_ID} onGone={() => undefined} createAudio={() => fake} pollMs={5} />);
    expect(await screen.findByText("Thermodynamics, end to end")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Session status" })).toHaveTextContent("3 of 3 parts ready");
    const parts = within(screen.getByRole("region", { name: "Parts" }));
    expect(parts.getByText("Part title 2")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Listen to the lesson" }));
    expect(fake.plays[0]).toContain("0".repeat(64));
    act(() => fake.fire("playing")); // the browser says the sound has started
    await waitFor(() => expect(api.putProgress).toHaveBeenCalledWith("session", SES_ID, { part: 0, segment: 0, offset_ms: 0, completed: false }));
    expect(screen.getByRole("status", { name: "Player status" })).toHaveTextContent("Part 1 of 3 · section 1");
  });

  it("jumps to a later part and tells the server", async () => {
    const fake = audio();
    const api = fakeApi([session()]);
    render(<SessionPage api={api} sessionId={SES_ID} onGone={() => undefined} createAudio={() => fake} pollMs={5} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Play part 3 from the start" }));
    expect(api.setSessionPosition).toHaveBeenCalledWith(SES_ID, 2);
    expect(fake.plays[0]).toContain("2".repeat(64));
  });

  it("waits for a part that is still being written", async () => {
    const running = session({ status: "running", parts: [sessionPart(0), sessionPart(1, { status: "generating", lesson_id: null }), sessionPart(2, { status: "pending", lesson_id: null })] });
    const fake = audio();
    render(<SessionPage api={fakeApi([running])} sessionId={SES_ID} onGone={() => undefined} createAudio={() => fake} pollMs={5} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Listen to the lesson" }));
    expect(screen.getByText(/Being written…/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop writing" })).toBeInTheDocument();
    // the first part ends; the next one does not exist yet → waiting, not finished
    for (let i = 0; i < 2; i++) {
      act(() => {
        fake.ended = true;
        fake.fire("ended");
      });
    }
    expect(screen.getByRole("status", { name: "Player status" })).toHaveTextContent("Waiting for the next part");
  });

  it("offers to continue from the saved place", async () => {
    const fake = audio();
    const saved: Progress = { part: 1, segment: 1, offset_ms: 12000, completed: false, updated_at: 5 };
    const api = fakeApi([session()], { getProgress: vi.fn(() => Promise.resolve(saved)) });
    render(<SessionPage api={api} sessionId={SES_ID} onGone={() => undefined} createAudio={() => fake} pollMs={5} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Continue from part 2 \(0:12\)/ }));
    expect(api.setSessionPosition).toHaveBeenCalledWith(SES_ID, 1);
    expect(fake.plays[0]).toContain("1".repeat(64));
  });

  it("adds, lists, jumps to and deletes bookmarks", async () => {
    const fake = audio();
    const api = fakeApi([session()], { listBookmarks: vi.fn(() => Promise.resolve([bookmark({ segment: 1 })])) });
    render(<SessionPage api={api} sessionId={SES_ID} onGone={() => undefined} createAudio={() => fake} pollMs={5} />);
    const user = userEvent.setup();
    const list = await screen.findByRole("button", { name: /Part 2 · 0:04 — the key idea/ });
    expect(screen.getByRole("button", { name: /Bookmark this place/ })).toBeDisabled(); // nothing playing yet
    await user.click(list);
    expect(fake.plays[0]).toContain("1".repeat(64));
    await user.type(screen.getByLabelText("Note (optional)"), "again");
    await user.click(screen.getByRole("button", { name: /Bookmark this place/ }));
    expect(api.createBookmark).toHaveBeenCalledWith("session", SES_ID, { part: 1, segment: 1, offset_ms: 0 }, "again");
    await user.click(screen.getAllByRole("button", { name: /^Delete the bookmark/ })[0] as HTMLElement);
    expect(api.deleteBookmark).toHaveBeenCalledWith("bm_0123456789abcdef");
  });

  it("offers to write the missing parts of a failed session", async () => {
    const failed = session({
      status: "failed",
      error: { code: "part_failed", message: "part 2 could not be written" },
      parts: [sessionPart(0), sessionPart(1, { status: "failed", lesson_id: null }), sessionPart(2, { status: "pending", lesson_id: null })],
    });
    const api = fakeApi([failed]);
    render(<SessionPage api={api} sessionId={SES_ID} onGone={() => undefined} createAudio={() => new FakeAudio()} pollMs={5} />);
    expect(await screen.findByText("part 2 could not be written")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Write the missing parts" }));
    expect(api.resumeSession).toHaveBeenCalledWith(SES_ID);
  });

  it("goes back to the library when the session is gone", async () => {
    const onGone = vi.fn();
    const api = fakeApi([], { getSession: vi.fn(() => Promise.reject(new ApiError(404, "not_found", "no", false))) });
    render(<SessionPage api={api} sessionId={SES_ID} onGone={onGone} createAudio={() => new FakeAudio()} pollMs={5} />);
    await waitFor(() => expect(onGone).toHaveBeenCalled());
  });
});

describe("LibraryPage", () => {
  function libApi(items = [libraryItem(), libraryItem({ kind: "session", id: SES_ID, title: "Long one", parts: 3, bookmarks: 2, progress: { part: 1, segment: 0, offset_ms: 65000, completed: false, updated_at: 1 } })], over: Record<string, unknown> = {}) {
    const api = {
      listLibrary: vi.fn((q?: { inProgress?: boolean }) => Promise.resolve(q?.inProgress === true ? items.filter((i) => i.progress !== null) : items)),
      deleteLesson: vi.fn((_id: string) => Promise.resolve()),
      deletePodcast: vi.fn((_id: string) => Promise.resolve()),
      deleteSession: vi.fn((_id: string) => Promise.resolve()),
      ...over,
    };
    return api as unknown as Omit<ApiClient, keyof typeof api> & typeof api;
  }

  it("lists items with details and a continue-listening section", async () => {
    render(<LibraryPage api={libApi()} searchDelayMs={1} />);
    const cont = within(await screen.findByRole("region", { name: "Continue listening" }));
    expect(cont.getByText(/stopped at 1:05/)).toBeInTheDocument();
    const all = within(screen.getByRole("region", { name: "All items" }));
    expect(all.getByRole("link", { name: "Batteries" })).toHaveAttribute("href", "#/lesson/lsn_0123456789abcdef");
    expect(all.getByRole("link", { name: "Long one" })).toHaveAttribute("href", `#/session/${SES_ID}`);
    expect(all.getByText(/3 parts · 2 bookmarks/)).toBeInTheDocument();
  });

  it("searches after a pause in typing and filters by kind", async () => {
    const api = libApi();
    render(<LibraryPage api={api} searchDelayMs={1} />);
    await screen.findByText("Batteries");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Search titles"), "bat");
    await waitFor(() => expect(api.listLibrary).toHaveBeenCalledWith({ q: "bat" }, expect.anything()));
    await user.selectOptions(screen.getByLabelText("Show"), "podcast");
    await waitFor(() => expect(api.listLibrary).toHaveBeenCalledWith({ q: "bat", kind: "podcast" }, expect.anything()));
    expect(screen.queryByRole("region", { name: "Continue listening" })).toBeNull();
  });

  it("asks before deleting, then deletes by kind and reloads", async () => {
    const api = libApi();
    render(<LibraryPage api={api} searchDelayMs={1} />);
    const user = userEvent.setup();
    const all = within(await screen.findByRole("region", { name: "All items" }));
    await user.click(all.getByRole("button", { name: "Delete Long one" }));
    expect(api.deleteSession).not.toHaveBeenCalled();
    await user.click(within(all.getByRole("group", { name: "Delete Long one?" })).getByRole("button", { name: "Keep it" }));
    await user.click(all.getByRole("button", { name: "Delete Long one" }));
    await user.click(within(all.getByRole("group", { name: "Delete Long one?" })).getByRole("button", { name: "Yes, delete" }));
    expect(api.deleteSession).toHaveBeenCalledWith(SES_ID);
    await waitFor(() => expect(api.listLibrary.mock.calls.length).toBeGreaterThan(3));
  });

  it("explains a refused delete", async () => {
    const api = libApi(undefined, { deleteLesson: vi.fn(() => Promise.reject(new ApiError(409, "conflict", "busy", false))) });
    render(<LibraryPage api={api} searchDelayMs={1} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Delete Batteries" }));
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("still being made");
  });

  it("says so when the library is empty", async () => {
    render(<LibraryPage api={libApi([])} searchDelayMs={1} />);
    expect(await screen.findByText(/Nothing here yet/)).toBeInTheDocument();
  });
});
void HASH2;
void PART_LESSONS;
