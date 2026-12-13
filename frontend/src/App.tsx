import { useMemo } from "react";
import { createApiClient } from "./api/client";
import { createStore } from "./storage/createStore";
import { InputPage } from "./pages/InputPage";
import { LessonPage } from "./pages/LessonPage";
import { PodcastPage } from "./pages/PodcastPage";
import { LibraryPage } from "./pages/LibraryPage";
import { SessionPage, SessionStartPage } from "./pages/SessionPages";
import { PodcastStudioPage } from "./pages/PodcastStudioPage";
import { lessonHash, libraryHash, podcastHash, sessionHash, sessionsHash, studioHash, useRoute } from "./router";
import { OfflineLibrary } from "./offline/offlineLibrary";
import { PwaBar } from "./pwa/PwaBar";
import { usePwa } from "./pwa/usePwa";
import "./styles.css";

export function App() {
  const route = useRoute();
  const api = useMemo(() => createApiClient(), []);
  const store = useMemo(() => createStore(), []);
  const offline = useMemo(() => new OfflineLibrary(), []);
  const pwa = usePwa();
  const goNew = () => {
    window.location.hash = "";
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <a href="#" className="brand" aria-label="PodClass home">
          PodClass
        </a>
        <nav aria-label="Main">
          <a href="#">Lesson</a>
          <a href={studioHash}>Podcast studio</a>
          <a href={sessionsHash}>Long session</a>
          <a href={libraryHash}>Library</a>
        </nav>
      </header>
      <PwaBar pwa={pwa} />
      <main id="main" tabIndex={-1}>
        {route.page === "library" ? (
          <LibraryPage api={api} offline={offline} />
        ) : route.page === "sessions" ? (
          <SessionStartPage
            api={api}
            onCreated={(id) => {
              window.location.hash = sessionHash(id);
            }}
          />
        ) : route.page === "session" ? (
          <SessionPage key={route.id} api={api} sessionId={route.id} onGone={() => (window.location.hash = libraryHash)} />
        ) : route.page === "podcasts" ? (
          <PodcastStudioPage
            api={api}
            onCreated={(id) => {
              window.location.hash = podcastHash(id);
            }}
          />
        ) : route.page === "podcast" ? (
          <PodcastPage key={route.id} api={api} podcastId={route.id} onGone={() => (window.location.hash = studioHash)} />
        ) : route.page === "lesson" ? (
          // key: a different lesson id starts from a clean state
          <LessonPage key={route.id} api={api} store={store} offline={offline} lessonId={route.id} onNew={goNew} />
        ) : (
          <InputPage
            api={api}
            store={store}
            onCreated={(id) => {
              window.location.hash = lessonHash(id);
            }}
          />
        )}
      </main>
    </>
  );
}
