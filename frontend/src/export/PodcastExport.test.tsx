import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PodcastExport } from "./PodcastExport";
import type { Podcast } from "../api/types";

const podcast = {
  id: "pod_1", title: "Light", language: "en", hosts: 2, minutes: 1, status: "completed", audio: { status: "done" },
  turns: [
    { index: 0, speaker: "presenter", text: "Hi", audio_url: "/a/0.wav", duration_ms: 1000 },
    { index: 1, speaker: "expert", text: "Hello", audio_url: "/a/1.wav", duration_ms: 1000 },
  ],
} as unknown as Podcast;

describe("PodcastExport", () => {
  it("builds a ZIP with the episode, every part, the script and subtitles", async () => {
    const fetcher = vi.fn(async (_url: string) => new Uint8Array([1, 2, 3]));
    const save = vi.fn();
    render(<PodcastExport podcast={podcast} episodeUrl="/a/episode.wav" resolve={(u) => u} fetcher={fetcher} save={save} />);
    await userEvent.click(screen.getByRole("button", { name: /Download ZIP/ }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual(["/a/episode.wav", "/a/0.wav", "/a/1.wav"]);
    const [blob, name] = save.mock.calls[0]!;
    expect(name).toBe("light.zip");
    const text = new TextDecoder("latin1").decode(new Uint8Array(await (blob as Blob).arrayBuffer()));
    for (const part of ["script.txt", "subtitles.srt", "light.wav", "parts/01-presenter.wav", "parts/02-expert.wav"]) expect(text).toContain(part);
  });
  it("shows a plain message when a download fails and lets the person try again", async () => {
    const fetcher = vi.fn(async (_url: string): Promise<Uint8Array> => { throw new Error("The audio could not be downloaded (404)."); });
    render(<PodcastExport podcast={podcast} episodeUrl="/a/episode.wav" resolve={(u) => u} fetcher={fetcher} save={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Download MP3" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be downloaded");
    expect(screen.getByRole("button", { name: "Download MP3" })).toBeEnabled();
  });
});
