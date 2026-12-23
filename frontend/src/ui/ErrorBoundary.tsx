import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Changing this (for example the page address) clears the error, so moving to another page recovers. */
  resetKey?: string;
}
interface State {
  error: Error | null;
  key: string | undefined;
}

/**
 * Without this, one unexpected error while drawing a page leaves a completely empty (black in dark mode)
 * screen. This shows what happened in plain words and a way out instead. It never shows stack traces,
 * only the short message, which can never contain a key (keys never reach the browser).
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("PodClass page error:", error.message, info.componentStack?.split("\n").slice(0, 4).join("\n"));
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = /Loading chunk|dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(error.message);
    return (
      <section className="card error-page" role="alert" aria-labelledby="err-title">
        <h2 id="err-title">{chunk ? "A new version of PodClass is ready" : "This page ran into a problem"}</h2>
        <p>
          {chunk
            ? "Part of the app could not be loaded because it was updated. Reloading fetches the new version."
            : "Your lessons are safe: nothing was lost. You can try again, go back to the start, or reload the app."}
        </p>
        <p className="muted">Details for support: {error.message.slice(0, 200) || "unknown error"}</p>
        <div className="button-row">
          <button type="button" className="primary" onClick={() => window.location.reload()}>
            Reload the app
          </button>
          {!chunk && (
            <button type="button" onClick={() => this.setState({ error: null })}>
              Try again
            </button>
          )}
          <a className="button" href="#/">
            Go to the start
          </a>
        </div>
      </section>
    );
  }
}
