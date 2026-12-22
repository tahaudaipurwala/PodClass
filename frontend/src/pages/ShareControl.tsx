import { useEffect, useState } from "react";
import type { ApiClient } from "../api/client";

type Api = Pick<ApiClient, "getShare" | "shareLesson" | "unshareLesson">;

export const shareLink = (token: string, loc: Pick<Location, "origin" | "pathname"> = window.location): string => `${loc.origin}${loc.pathname}#/shared/${token}`;

/** Turn a read-only link for a finished lesson on or off. Anyone who has the link can read and hear that one lesson. */
export function ShareControl({ api, lessonId, copy = (t: string) => navigator.clipboard.writeText(t) }: { api: Api; lessonId: string; copy?: (text: string) => Promise<void> }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.getShare(lessonId).then((t) => live && setToken(t), () => live && setToken(null));
    return () => {
      live = false;
    };
  }, [api, lessonId]);

  async function turnOn() {
    setBusy(true);
    setMessage(null);
    try {
      setToken(await api.shareLesson(lessonId));
    } catch {
      setMessage("Could not make the link.");
    } finally {
      setBusy(false);
    }
  }
  async function turnOff() {
    setBusy(true);
    setMessage(null);
    try {
      await api.unshareLesson(lessonId);
      setToken(null);
      setMessage("Sharing is off. The old link no longer works.");
    } catch {
      setMessage("Could not turn sharing off. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function copyLink() {
    if (!token) return;
    try {
      await copy(shareLink(token));
      setMessage("Link copied.");
    } catch {
      setMessage("Copying did not work: select the link and copy it yourself.");
    }
  }

  if (token === undefined) return null;
  return (
    <div className="card">
      <h2>Share this lesson</h2>
      {token === null ? (
        <>
          <p className="muted">Make a link that lets anyone who has it read and listen to this one lesson, without an account. You can turn it off at any time.</p>
          <button type="button" onClick={() => void turnOn()} disabled={busy}>Make a read-only link</button>
        </>
      ) : (
        <>
          <label htmlFor="share-link">Anyone with this link can read and listen to this lesson</label>
          <input id="share-link" readOnly value={shareLink(token)} onFocus={(e) => e.currentTarget.select()} />
          <div className="row">
            <button type="button" onClick={() => void copyLink()}>Copy link</button>
            <button type="button" onClick={() => void turnOff()} disabled={busy}>Stop sharing</button>
          </div>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
