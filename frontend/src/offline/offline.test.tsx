import { render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "../api/client";
import { useLesson } from "../lesson/useLesson";
import { jsonResponse, lesson, segment } from "../test/fakes";
import { OfflineButton, SavedOnDevice } from "./OfflineControls";
import { AUDIO_CACHE, OfflineError, OfflineLibrary } from "./offlineLibrary";

/** The part of CacheStorage the library uses, in memory. */
class FakeCache {
  entries = new Map<string, Response>();
  private key = (r: RequestInfo | URL) => new URL(typeof r === "string" ? r : r instanceof URL ? r.href : r.url, "http://app").pathname;
  async match(r: RequestInfo | URL) {
    return this.entries.get(this.key(r))?.clone();
  }
  async put(r: RequestInfo | URL, res: Response) {
    this.entries.set(this.key(r), res);
  }
  async delete(r: RequestInfo | URL) {
    return this.entries.delete(this.key(r));
  }
  async keys() {
    return [...this.entries.keys()].map((k) => new Request("http://app" + k));
  }
}
class FakeStorage {
  caches = new Map<string, FakeCache>();
  async open(name: string) {
    if (!this.caches.has(name)) this.caches.set(name, new FakeCache());
    return this.caches.get(name)!;
  }
  size(name: string) {
    return this.caches.get(name)?.entries.size ?? 0;
  }
}

const H1 = "a".repeat(64);
const H2 = "b".repeat(64);
const url = (h: string) => `/api/v1/audio/${h}.wav`;
const wav = (bytes = 100) => new Response(new Uint8Array(bytes), { status: 200, headers: { "content-type": "audio/wav" } });

function done(id: string, hashes: string[]) {
  return lesson({ id, title: "Saved one", status: "completed", segments: hashes.map((h, i) => segment(i, { audio_url: url(h) })) });
}
const api = { audioUrl: (p: string | null) => p } as unknown as ApiClient;

function setup(handler: (u: string) => Response | Promise<Response> = () => wav()) {
  const storage = new FakeStorage();
  const lib = new OfflineLibrary(storage as unknown as CacheStorage);
  const fetchMock = vi.fn((u: RequestInfo | URL) => Promise.resolve(handler(String(u))));
  vi.stubGlobal("fetch", fetchMock);
  return { storage, lib, fetchMock };
}

describe("OfflineLibrary", () => {
  it("saves audio and text, lists it, reads it back with the strict parser", async () => {
    const { lib, storage } = setup();
    const progress: number[] = [];
    const info = await lib.save(api, done("lsn_0123456789abcdef", [H1, H2]), (p) => progress.push(p.done));
    expect(progress).toEqual([0, 1, 2]);
    expect(info.bytes).toBe(200);
    expect(storage.size(AUDIO_CACHE)).toBe(2);
    expect(await lib.isSaved("lsn_0123456789abcdef")).toBe(true);
    expect((await lib.list()).map((i) => [i.id, i.title, i.segments])).toEqual([["lsn_0123456789abcdef", "Saved one", 2]]);
    expect((await lib.get("lsn_0123456789abcdef"))?.segments).toHaveLength(2);
  });

  it("refuses an unfinished lesson and a missing cache API", async () => {
    const { lib } = setup();
    await expect(lib.save(api, lesson({ status: "generating", segments: [] }))).rejects.toMatchObject({ reason: "not_finished" });
    const none = new OfflineLibrary(undefined);
    expect(none.supported).toBe(false);
    await expect(none.save(api, done("lsn_0123456789abcdef", [H1]))).rejects.toMatchObject({ reason: "unsupported" });
    expect(await none.list()).toEqual([]);
    expect(await none.get("lsn_0123456789abcdef")).toBeNull();
  });

  it("leaves nothing half-saved when a download fails", async () => {
    const { lib, storage } = setup((u) => (u.includes(H2) ? new Response("nope", { status: 500 }) : wav()));
    await expect(lib.save(api, done("lsn_0123456789abcdef", [H1, H2]))).rejects.toBeInstanceOf(OfflineError);
    expect(storage.size(AUDIO_CACHE)).toBe(0); // the first file was rolled back
    expect(await lib.isSaved("lsn_0123456789abcdef")).toBe(false);
  });

  it("does not store a partial answer or a non-audio answer as a file", async () => {
    const partial = setup(() => new Response(new Uint8Array(5), { status: 206, headers: { "content-type": "audio/wav" } }));
    await expect(partial.lib.save(api, done("lsn_0123456789abcdef", [H1]))).rejects.toMatchObject({ reason: "download_failed" });
    const html = setup(() => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } }));
    await expect(html.lib.save(api, done("lsn_0123456789abcdef", [H1]))).rejects.toMatchObject({ reason: "download_failed" });
  });

  it("reports a full disk plainly", async () => {
    const { lib, storage } = setup();
    const audio = await storage.open(AUDIO_CACHE);
    audio.put = () => Promise.reject(new DOMException("full", "QuotaExceededError"));
    await expect(lib.save(api, done("lsn_0123456789abcdef", [H1]))).rejects.toMatchObject({ reason: "storage_full" });
  });

  it("remove keeps audio another saved lesson still uses", async () => {
    const { lib, storage, fetchMock } = setup();
    await lib.save(api, done("lsn_0000000000000001", [H1, H2]));
    await lib.save(api, done("lsn_0000000000000002", [H2]));
    expect(fetchMock).toHaveBeenCalledTimes(2); // the shared file was not downloaded twice
    await lib.remove("lsn_0000000000000001");
    expect(storage.size(AUDIO_CACHE)).toBe(1);
    expect(await lib.isSaved("lsn_0000000000000001")).toBe(false);
    await lib.remove("lsn_0000000000000002");
    expect(storage.size(AUDIO_CACHE)).toBe(0);
  });

  it("drops a damaged entry instead of showing it", async () => {
    const { lib, storage } = setup();
    await (await storage.open("podclass-offline-lessons-v1")).put("/offline/lessons/lsn_0123456789abcdef", new Response("not json"));
    expect(await lib.list()).toEqual([]);
    expect(await lib.get("lsn_0123456789abcdef")).toBeNull();
  });
});

describe("OfflineButton and SavedOnDevice", () => {
  it("saves, shows the state, and removes", async () => {
    const { lib } = setup();
    const fullApi = { audioUrl: (p: string | null) => p, getLesson: vi.fn(() => Promise.resolve(done("lsn_0123456789abcdef", [H1]))) } as unknown as ApiClient;
    render(<OfflineButton api={fullApi} offline={lib} lessonId="lsn_0123456789abcdef" completed fromDevice={false} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Save for offline" }));
    expect(await screen.findByText("Saved on this device.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove from this device" }));
    expect(await screen.findByRole("button", { name: "Save for offline" })).toBeInTheDocument();
  });

  it("hides itself for an unfinished lesson or an unsupported browser, and shows a save error", async () => {
    const { lib } = setup((u) => new Response("x", { status: 500, headers: { "content-type": "text/plain" } }));
    const fullApi = { audioUrl: (p: string | null) => p, getLesson: vi.fn(() => Promise.resolve(done("lsn_0123456789abcdef", [H1]))) } as unknown as ApiClient;
    const { container, rerender } = render(<OfflineButton api={fullApi} offline={lib} lessonId="lsn_0123456789abcdef" completed={false} fromDevice={false} />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    rerender(<OfflineButton api={fullApi} offline={new OfflineLibrary(undefined)} lessonId="lsn_0123456789abcdef" completed fromDevice={false} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<OfflineButton api={fullApi} offline={lib} lessonId="lsn_0123456789abcdef" completed fromDevice={false} />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Save for offline" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("did not send");
  });

  it("lists saved lessons and removes one", async () => {
    const { lib } = setup();
    await lib.save(api, done("lsn_0123456789abcdef", [H1]));
    render(<SavedOnDevice offline={lib} />);
    const link = await screen.findByRole("link", { name: "Saved one" });
    expect(link).toHaveAttribute("href", "#/lesson/lsn_0123456789abcdef");
    await userEvent.setup().click(screen.getByRole("button", { name: "Remove Saved one from this device" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Saved one" })).toBeNull());
  });
});

describe("useLesson with a saved copy", () => {
  const offlineApi = (error: ApiError) => ({ getLesson: vi.fn(() => Promise.reject(error)), eventsUrl: () => "x" }) as unknown as ApiClient;
  const copy = done("lsn_0123456789abcdef", [H1]);

  it("uses the copy when the server cannot be reached", async () => {
    const saved = vi.fn(() => Promise.resolve(copy));
    const { result } = renderHook(() => useLesson(offlineApi(new ApiError(0, "network", "down", true)), "lsn_0123456789abcdef", undefined, saved));
    await waitFor(() => expect(result.current.lesson?.title).toBe("Saved one"));
    expect(result.current.fromDevice).toBe(true);
    expect(result.current.connection).toBe("closed");
  });

  it("does not use it when the server says the lesson is gone", async () => {
    const saved = vi.fn(() => Promise.resolve(copy));
    const { result } = renderHook(() => useLesson(offlineApi(new ApiError(404, "not_found", "gone", false)), "lsn_0123456789abcdef", undefined, saved));
    await waitFor(() => expect(result.current.notFound).toBe(true));
    expect(saved).not.toHaveBeenCalled();
  });

  it("shows the normal error when there is no copy", async () => {
    const { result } = renderHook(() => useLesson(offlineApi(new ApiError(0, "network", "down", true)), "lsn_0123456789abcdef", undefined, () => Promise.resolve(null)));
    await waitFor(() => expect(result.current.loadError).not.toBeNull());
    expect(result.current.fromDevice).toBe(false);
  });
});
void jsonResponse;
