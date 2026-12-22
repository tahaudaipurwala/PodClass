import { useState } from "react";
import type { Podcast } from "../api/types";
import { fileSlug, makeSrt, makeTranscript } from "./captions";
import { wavToMp3 } from "./mp3";
import { makeZip } from "./zip";

export type Fetcher = (url: string) => Promise<Uint8Array>;

const browserFetch: Fetcher = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The audio could not be downloaded (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
};

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Download the finished episode as MP3, or a ZIP with every part's audio, the full episode, the script and subtitles. */
export function PodcastExport({
  podcast,
  episodeUrl,
  resolve,
  fetcher = browserFetch,
  save = saveBlob,
}: {
  podcast: Podcast;
  episodeUrl: string;
  resolve: (url: string | null) => string | null;
  fetcher?: Fetcher;
  save?: (blob: Blob, name: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const slug = fileSlug(podcast.title);

  async function run(what: "mp3" | "zip") {
    setError(null);
    try {
      if (what === "mp3") {
        setBusy("Downloading the episode…");
        const wav = await fetcher(episodeUrl);
        const mp3 = await wavToMp3(wav, (f) => setBusy(`Making the MP3… ${Math.round(f * 100)}%`));
        save(new Blob([mp3 as BlobPart], { type: "audio/mpeg" }), `${slug}.mp3`);
      } else {
        const files: { name: string; data: Uint8Array }[] = [];
        const enc = new TextEncoder();
        files.push({ name: "script.txt", data: enc.encode(makeTranscript(podcast)) });
        const srt = makeSrt(podcast);
        if (srt !== "") files.push({ name: "subtitles.srt", data: enc.encode(srt) });
        setBusy("Downloading the episode…");
        files.push({ name: `${slug}.wav`, data: await fetcher(episodeUrl) });
        for (const turn of podcast.turns) {
          const url = resolve(turn.audio_url);
          if (url === null) continue;
          setBusy(`Downloading part ${turn.index + 1} of ${podcast.turns.length}…`);
          files.push({ name: `parts/${String(turn.index + 1).padStart(2, "0")}-${turn.speaker}.wav`, data: await fetcher(url) });
        }
        setBusy("Packing the ZIP…");
        save(new Blob([makeZip(files) as BlobPart], { type: "application/zip" }), `${slug}.zip`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The download did not work.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="row">
      <button type="button" onClick={() => void run("mp3")} disabled={busy !== null}>Download MP3</button>
      <button type="button" onClick={() => void run("zip")} disabled={busy !== null}>Download ZIP (parts, script, subtitles)</button>
      {busy && <span role="status">{busy}</span>}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
