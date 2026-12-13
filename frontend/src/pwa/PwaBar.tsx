import type { PwaState } from "./usePwa";

/** Offline notice, "new version" prompt and install button. Shows nothing when there is nothing to say. */
export function PwaBar({ pwa }: { pwa: PwaState }) {
  if (pwa.online && !pwa.updateReady && !pwa.canInstall) return null;
  return (
    <div className="pwa-bar" role="region" aria-label="App status">
      {!pwa.online && (
        <p role="status">
          You are offline. The app opens, but making or hearing lessons needs the server.
        </p>
      )}
      {pwa.updateReady && (
        <p role="status">
          A new version of PodClass is ready.{" "}
          <button className="primary" onClick={pwa.applyUpdate}>
            Reload to update
          </button>
        </p>
      )}
      {pwa.canInstall && (
        <p>
          <button onClick={pwa.install}>Install PodClass on this device</button>
        </p>
      )}
    </div>
  );
}
