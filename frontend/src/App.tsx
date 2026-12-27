import { Loading } from "./ui/Skeleton";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { isNativeApp, getServerAddress } from "./native/serverAddress";
import { ServerPage } from "./pages/ServerPage";
import { SettingsPage } from "./pages/SettingsPage";
import { AgentPage } from "./pages/AgentPage";
import { MyVoicePage } from "./pages/MyVoicePage";
import { PracticePage } from "./pages/PracticePage";
import { LivePage } from "./pages/LivePage";
import { ClaimsPage } from "./pages/ClaimsPage";
import { clearPlan } from "./plan/storage";
import { clearHistory } from "./quiz/history";
import { AppNav } from "./ui/AppNav";
import { MORE } from "./ui/nav";
import { AppSidebar } from "./ui/AppSidebar";
import { ContinueDock } from "./ui/ContinueDock";
import { Faq, Metrics, SiteFooter, WorksWith, Workflow } from "./ui/Landing";
import { QuizPage } from "./pages/QuizPage";
import { SharedLessonPage } from "./pages/SharedLessonPage";
import { PlanPage } from "./pages/PlanPage";
import { StudyPackPage } from "./pages/StudyPackPage";
import { ConceptMapPage } from "./pages/ConceptMapPage";
import { ReviewPage } from "./pages/ReviewPage";
import { PublicSite } from "./ui/PublicSite";
import { AuthContext } from "./auth/AuthContext";
import { AccountPage } from "./pages/AccountPage";
import type { AuthState } from "./api/types";
import { PwaBar } from "./pwa/PwaBar";
import { usePwa } from "./pwa/usePwa";
import "./styles.css";
import "./ui/ui.css";
import { FeatureTiles, Hero, LanguageStrip, TILES } from "./ui/Hero";
import { Bento } from "./ui/Bento";
import { BlurFade } from "./ui/fx/BlurFade";
import { Welcome } from "./ui/Welcome";
import { usePageWipe, usePointerEffects, useScrollProgress, useScrollReveal, useVelocityCursor } from "./ui/motion";
import { ErrorBoundary } from "./ui/ErrorBoundary";

type Page = ReturnType<typeof useRoute>["page"];

// Which navigation link stands for the page being shown (so it can say aria-current="page").
function isCurrent(link: "lesson" | "podcasts" | "sessions" | "library" | "server" | "settings" | "agent" | "review" | "my-voice" | "live" | "claims" | "plan", page: Page): boolean {
  switch (link) {
    case "lesson":
      return page === "new" || page === "lesson";
    case "podcasts":
      return page === "podcasts" || page === "podcast";
    case "sessions":
      return page === "sessions" || page === "session";
    default:
      return page === link;
  }
}

/**
 * Two things a page load does for free but a single-page app must do itself (WCAG 2.4.2, 2.4.3):
 *  - the browser tab / screen reader title names the page: it follows the page's own heading, even when that
 *    heading arrives later (a lesson's title);
 *  - when the person moves to another page, keyboard focus goes into the new content instead of staying on
 *    the link that was pressed (the first load is left alone).
 */
function usePageChrome(routeKey: string) {
  const first = useRef(true);
  useEffect(() => {
    // The <main> element is replaced when the app moves from "Loading…" to the real page, so it is looked up
    // again on every change instead of being held on to.
    const updateTitle = () => {
      const heading = document.getElementById("main")?.querySelector("h1")?.textContent?.trim();
      document.title = heading ? `${heading} – PodClass` : "PodClass";
    };
    updateTitle();
    const observer = new MutationObserver(updateTitle);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    if (first.current) {
      first.current = false;
    } else {
      document.getElementById("main")?.focus({ preventScroll: false });
    }
    return () => observer.disconnect();
  }, [routeKey]);
}

export function App() {
  const route = useRoute();
  useScrollReveal(String(route.page));
  usePointerEffects();
  useScrollProgress();
  usePageWipe();
  useEffect(() => { window.scrollTo(0, 0); }, [window.location.hash]); // a new page starts at the top
  useVelocityCursor();
  usePageChrome(route.page + ("id" in route ? `:${route.id}` : ""));
  const native = useMemo(() => isNativeApp(), []);
  const [address] = useState(() => (native ? getServerAddress() : null));
  // In the browser the API is on the page's own origin; in the app it is the person's server.
  const api = useMemo(() => createApiClient(address !== null ? { baseUrl: address } : {}), [address]);
  const store = useMemo(() => createStore(), []);
  // Saved lessons rely on the service worker, which the app does not use (its files are on the phone).
  const offline = useMemo(() => (native ? undefined : new OfflineLibrary()), [native]);
  const pwa = usePwa();
  // null = still asking the server. A server without sign-in, or one we cannot reach yet, shows the app as before.
  const [auth, setAuth] = useState<AuthState | null>(null);
  useEffect(() => {
    let live = true;
    api.authMe().then(
      (state) => live && setAuth(state),
      () => live && setAuth({ required: false, user: null }),
    );
    return () => {
      live = false;
    };
  }, [api]);
  const current = (link: Parameters<typeof isCurrent>[0]) => (isCurrent(link, route.page) ? { "aria-current": "page" as const } : {});
  const goNew = () => {
    window.location.hash = "";
  };
  const signOut = () => {
    // What this browser remembers about studying belongs to the person who signed out.
    clearPlan();
    clearHistory();
    void api.authLogout().finally(() => setAuth((a) => ({ required: a?.required ?? false, user: null })));
  };
  const endedHere = () => {
    clearPlan();
    clearHistory();
    setAuth((a) => ({ required: a?.required ?? false, user: null }));
  };

  if (native && (address === null || route.page === "server")) {
    return (
      <main id="main" tabIndex={-1}>
        <ServerPage onSaved={() => window.location.replace(window.location.pathname)} />
      </main>
    );
  }

  // A shared link opens without sign-in and without the app's menu.
  if (route.page === "shared") return <SharedLessonPage api={api} token={route.token} />;

  // The public landing page (and its sign-up / sign-in forms) opens without waiting for the server's answer.
  if (route.page === "welcome") {
    return <PublicSite api={api} onSignedIn={setAuth} />;
  }

  if (auth === null) {
    return (
      <main id="main" tabIndex={-1}>
        <Loading />
      </main>
    );
  }
  if (auth.required && auth.user === null) {
    return <PublicSite api={api} onSignedIn={setAuth} />;
  }

  return (
    <AuthContext.Provider value={{ auth, signOut, endedHere }}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <AppNav
        current={(k) => (isCurrent(k as Parameters<typeof isCurrent>[0], route.page) ? { "aria-current": "page" } : {})}
        moreIsCurrent={MORE.some((m) => isCurrent(m.key as Parameters<typeof isCurrent>[0], route.page))}
        native={native}
        landing={route.page === "new"}
        onStart={() => document.getElementById("lesson-form")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        signedInAs={auth.user !== null ? auth.user.username : null}
        onSignOut={signOut}
      />
      <ContinueDock api={api} page={route.page} />
      <AppSidebar current={(k) => (isCurrent(k as Parameters<typeof isCurrent>[0], route.page) ? { "aria-current": "page" } : {})} />
      <PwaBar pwa={pwa} />
      <main id="main" tabIndex={-1}>
        <ErrorBoundary resetKey={window.location.hash}>
        <BlurFade key={route.page + ("id" in route ? `:${route.id}` : "")} y={10} blur={6} duration={0.4}>
        {route.page === "review" ? (
          <ReviewPage api={api} />
        ) : route.page === "agent" ? (
          <AgentPage api={api} />
        ) : route.page === "practice" ? (
          <PracticePage key={route.id} api={api} lessonId={route.id} />
        ) : route.page === "quiz" ? (
          <QuizPage key={route.id} api={api} lessonId={route.id} />
        ) : route.page === "plan" ? (
          <PlanPage api={api} />
        ) : route.page === "pack" ? (
          <StudyPackPage key={route.id} api={api} lessonId={route.id} />
        ) : route.page === "map" ? (
          <ConceptMapPage key={route.id} api={api} lessonId={route.id} />
        ) : route.page === "claims" ? (
          <ClaimsPage api={api} />
        ) : route.page === "live" ? (
          <LivePage api={api} />
        ) : route.page === "my-voice" ? (
          <MyVoicePage api={api} />
        ) : route.page === "account" ? (
          <AccountPage api={api} />
        ) : route.page === "settings" ? (
          <SettingsPage api={api} />
        ) : route.page === "library" ? (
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
          <LessonPage key={route.id} api={api} store={store} offline={offline} lessonId={route.id} onNew={goNew} onOpenPodcast={(id) => (window.location.hash = podcastHash(id))} />
        ) : (
          <>
            <Welcome />
            <Hero onStart={() => document.getElementById("lesson-form")?.scrollIntoView({ behavior: "smooth", block: "start" })} />
            <div id="lesson-form">
              <InputPage
                api={api}
                store={store}
                onCreated={(id) => {
                  window.location.hash = lessonHash(id);
                }}
              />
            </div>
            <LanguageStrip />
            <Bento />
            <Workflow />
            <Metrics tiles={TILES.length} />
            <FeatureTiles />
            <WorksWith />
            <Faq />
            <SiteFooter api={api} />
          </>
        )}
        </BlurFade>
        </ErrorBoundary>
      </main>
    </AuthContext.Provider>
  );
}
