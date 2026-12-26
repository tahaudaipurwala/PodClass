import { useEffect, useState } from "react";
import type { ApiClient } from "../api/client";
import type { LibraryItem } from "../api/types";
import { itemHash } from "../pages/LibraryPage";
import { formatTime } from "../player/PlayerBar";
import { Icon } from "./Icon";

/**
 * A floating "continue listening" pill that follows you around the app. It does not play audio itself (each lesson,
 * podcast and session keeps its own player): it remembers where you stopped and takes you back there in one tap.
 * Hidden on the pages that have their own player, and when there is nothing to continue.
 */
export function ContinueDock({ api, page }: { api: Pick<ApiClient, "listLibrary">; page: string }) {
  const [item, setItem] = useState<LibraryItem | null>(null);
  const [closed, setClosed] = useState(false);
  const own = page === "lesson" || page === "podcast" || page === "session" || page === "shared";
  useEffect(() => {
    if (own) return;
    const abort = new AbortController();
    api.listLibrary({ inProgress: true, limit: 1 }, abort.signal).then((list) => setItem(list[0] ?? null), () => undefined);
    return () => abort.abort();
  }, [api, page, own]);
  if (own || item === null || closed || item.progress === null) return null;
  const title = item.title !== "" ? item.title : "Untitled";
  return (
    <aside className="continue-dock" aria-label="Continue listening">
      <a href={itemHash(item)} className="continue-main">
        <span className="continue-eq" aria-hidden="true"><i /><i /><i /><i /></span>
        <span className="continue-text"><strong>Continue: {title}</strong><small>stopped at {formatTime(item.progress.offset_ms / 1000)}</small></span>
        <Icon name="chevron" size={18} />
      </a>
      <button type="button" className="continue-x" aria-label="Hide this" onClick={() => setClosed(true)}>×</button>
    </aside>
  );
}
