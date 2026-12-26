import { useEffect, useRef, useState } from "react";
import type { Podcast } from "../api/types";
import { Icon } from "../ui/Icon";
import { BorderBeam } from "../ui/fx/BorderBeam";
import { SpotlightCard } from "../ui/fx/SpotlightCard";
import { ROLE_LABEL, voicedCount } from "./roles";
import { defaultPlaybackDeps, usePodcastPlayback, type PlaybackDeps } from "./usePodcastPlayback";

const RATES = [1, 1.25, 1.5, 2] as const;

/** "about 40 s left" from how fast parts have been finishing; null until there is a rate to go by. */
export function useEta(done: number, total: number, active: boolean): number | null {
  const marks = useRef<Array<{ t: number; n: number }>>([]);
  const [eta, setEta] = useState<number | null>(null);
  useEffect(() => {
    if (!active) { marks.current = []; setEta(null); return; }
    const now = Date.now();
    const last = marks.current[marks.current.length - 1];
    if (!last || last.n !== done) marks.current.push({ t: now, n: done });
    marks.current = marks.current.slice(-8);
    const first = marks.current[0];
    const lastMark = marks.current[marks.current.length - 1];
    if (!first || !lastMark || lastMark.n <= first.n) { setEta(null); return; }
    const perPart = (lastMark.t - first.t) / (lastMark.n - first.n);
    setEta(Math.max(1, Math.round(((total - done) * perPart) / 1000)));
  }, [done, total, active]);
  return eta;
}

export function formatEta(seconds: number): string {
  if (seconds < 60) return `about ${seconds} s left`;
  const m = Math.floor(seconds / 60);
  return `about ${m} min ${seconds % 60 > 0 ? `${seconds % 60} s ` : ""}left`;
}

/**
 * "Listen now": plays the episode part by part while it is still being voiced, or with the device's own voice at once.
 * The text of the part being spoken is shown large, like captions on a video.
 */
export function ListenCard({
  podcast,
  resolve,
  serverVoiceMissing,
  deps = defaultPlaybackDeps,
}: {
  podcast: Podcast;
  resolve: (url: string) => string | null;
  /** The server said it has no voice for this language. */
  serverVoiceMissing: boolean;
  deps?: PlaybackDeps;
}) {
  const p = usePodcastPlayback(podcast, resolve, deps);
  const total = podcast.turns.length;
  const voiced = voicedCount(podcast);
  const rendering = podcast.audio.status === "rendering";
  const turn = podcast.turns[p.index];
  const eta = useEta(voiced, total, rendering);
  const device = p.source === "device";
  const canServer = !serverVoiceMissing && (voiced > 0 || rendering || podcast.audio.status === "done");
  const live = useRef<HTMLParagraphElement>(null);
  useEffect(() => { live.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [p.index]);

  return (
    <SpotlightCard as="section" aria-labelledby="listen-heading" className={`card listen ${p.playing ? "listen-on" : ""}`}>
      <BorderBeam active={p.playing} />
      <header className="listen-head">
        <h2 id="listen-heading">Listen now</h2>
        {rendering && (
          <span className="listen-chip" role="status">
            <span className="phase-dot phase-thinking" aria-hidden="true" /> Voicing {voiced} / {total}
            {eta !== null ? `, ${formatEta(eta)}` : ""}
          </span>
        )}
      </header>

      <div className="listen-stage">
        <button
          type="button"
          className="listen-play"
          aria-label={p.playing ? "Pause" : "Play"}
          onClick={() => (p.playing ? p.pause() : p.play(serverVoiceMissing ? "device" : p.source))}
          disabled={!canServer && !p.deviceOk}
        >
          <Icon name={p.playing ? "stop" : "play"} size={26} />
        </button>
        <div className="listen-now">
          <p className="listen-who">
            {turn ? ROLE_LABEL[turn.speaker] : ""} <span className="muted">part {Math.min(p.index + 1, total)} of {total}</span>
          </p>
          <p className="listen-text" ref={live} aria-live="off">{turn?.text ?? ""}</p>
        </div>
      </div>

      <ol className="listen-track" aria-label="Parts">
        {podcast.turns.map((t, i) => (
          <li key={t.index}>
            <button
              type="button"
              className={`seg ${i === p.index ? "seg-now" : ""} ${device || t.audio_url !== null ? "seg-ready" : ""}`}
              aria-label={`Part ${i + 1}, ${ROLE_LABEL[t.speaker]}${!device && t.audio_url === null ? ", not voiced yet" : ""}`}
              aria-current={i === p.index ? "true" : undefined}
              onClick={() => p.seek(i)}
            />
          </li>
        ))}
      </ol>

      <div className="listen-controls">
        <div className="lchips" role="group" aria-label="Speed">
          {RATES.map((r) => (
            <button key={r} type="button" className="lchip" aria-pressed={p.rate === r} onClick={() => p.setRate(r)}>{r}×</button>
          ))}
        </div>
        <div className="lchips" role="group" aria-label="Voice source">
          <button type="button" className="lchip" aria-pressed={!device} disabled={!canServer} onClick={() => p.switchSource("server")}>Server voices</button>
          <button type="button" className="lchip" aria-pressed={device} disabled={!p.deviceOk} onClick={() => p.switchSource("device")}>This device's voice</button>
        </div>
      </div>

      {p.waiting && !p.stalled && <p role="status" className="muted">Getting part {p.index + 1} ready…</p>}
      {p.stalled && <p role="status" className="muted">This part was not voiced. Try "Voice the episode" again below, or switch to this device's voice.</p>}
      {p.finished && <p role="status" className="muted">That was the whole episode.</p>}
      {serverVoiceMissing && (
        <p className="notice" role="status">
          This server has no {podcast.language} voice installed, so audio files cannot be made yet. You can still listen right now with your device's
          voice{p.deviceOk ? "" : " (this browser has none for the language)"}. To add server voices, run <code>.\scripts\setup-speech.ps1</code> and restart.
        </p>
      )}
      {device && <p className="muted engine-note">Your device's own voices are used, so quality depends on your browser and system. Nothing is uploaded.</p>}
    </SpotlightCard>
  );
}
