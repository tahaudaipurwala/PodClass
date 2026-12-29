import { useEffect, useState } from "react";
import type { ApiClient } from "../api/client";
import type { AuthState } from "../api/types";
import { LoginPage } from "../pages/LoginPage";
import { ForgotPasswordPage, ResetPasswordPage, tokenFromHash } from "../pages/ResetPages";
import { AiSetup } from "./AiSetup";
import { Bento } from "./Bento";
import { Hero, TILES } from "./Hero";
import { Icon, LogoMark } from "./Icon";
import { Faq, Metrics, SECTIONS, SiteFooter, WorksWith, Workflow, scrollToSection } from "./Landing";
import { ThemeToggle } from "./ThemeToggle";
import { Tour, WhoFor } from "./Tour";

type View = "home" | "signin" | "signup" | "forgot" | "reset";

export function viewFromHash(hash: string): View {
  if (hash === "#/signin") return "signin";
  if (hash === "#/signup") return "signup";
  if (hash === "#/forgot") return "forgot";
  if (hash === "#/reset" || hash.startsWith("#/reset?")) return "reset";
  // "#/welcome" and anything else: the landing page itself.
  return "home";
}

const PROMISES: { icon: "lesson" | "voice" | "claims"; title: string; text: string }[] = [
  { icon: "lesson", title: "Your lessons stay yours", text: "Each account has its own library. Nobody else can open your lessons, podcasts or progress unless you share a link." },
  { icon: "claims", title: "Keys never reach your browser", text: "The AI keys live only on the server. This page and the app contain none, so there is nothing to copy out of them." },
  { icon: "voice", title: "Only voices with consent", text: "Voices are original synthetic ones. Your own voice is used only if you record it and agree." },
];

/**
 * What a signed-out visitor sees when the server asks for sign-in: a landing page that explains the product,
 * then the real sign-up / sign-in form (the same one the app always used). Nothing here pretends to be an account:
 * the server creates the account, keeps the session in an HTTP-only cookie, and decides who gets in.
 */
export function PublicSite({ api, onSignedIn }: { api: Pick<ApiClient, "authLogin" | "authRegister" | "authForgot" | "authReset">; onSignedIn: (state: AuthState) => void }) {
  const [view, setView] = useState<View>(() => viewFromHash(window.location.hash));
  useEffect(() => {
    const onHash = () => {
      setView(viewFromHash(window.location.hash));
      window.scrollTo?.(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const signedIn = (state: AuthState) => {
    window.location.hash = "";
    onSignedIn(state);
  };

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header public-header">
        <a href="#/welcome" className="brand" aria-label="PodClass home">
          <LogoMark />
          <span className="brand-name">PodClass</span>
        </a>
        {view === "home" && (
          <nav aria-label="Sections" className="section-links">
            {SECTIONS.map((x) => (
              <button key={x.id} type="button" className="nav-link" onClick={() => scrollToSection(x.id)}>{x.label}</button>
            ))}
          </nav>
        )}
        <ThemeToggle />
        <a className="button public-signin" href="#/signin">Sign in</a>
        <a className="button primary shimmer header-cta public-cta" href="#/signup">Get started</a>
      </header>
      {view === "home" ? (
        <main id="main" tabIndex={-1} className="public-main">
          <Hero onStart={() => undefined} actions={{ primary: { label: "Create your account", href: "#/signup" }, secondary: { label: "Sign in", href: "#/signin" } }} />
          <Tour />
          <Bento liveHref="#/signup" liveLabel="Try a live call: create your account" />
          <Workflow />
          <Metrics tiles={TILES.length} />
          <WhoFor />
          <section className="promises" aria-label="Privacy and safety">
            <h2>Built to be trusted</h2>
            <ul>
              {PROMISES.map((p) => (
                <li key={p.title} className="card">
                  <Icon name={p.icon} size={24} />
                  <h3>{p.title}</h3>
                  <p className="muted">{p.text}</p>
                </li>
              ))}
            </ul>
          </section>
          <AiSetup />
          <WorksWith />
          <Faq />
          <section className="final-cta" aria-label="Get started">
            <h2>Hear your notes, not just read them.</h2>
            <p className="muted">Create an account and make your first lesson in a minute.</p>
            <a className="button primary shimmer" href="#/signup">Create your account</a>
          </section>
          <SiteFooter status={false} />
        </main>
      ) : view === "forgot" ? (
        <ForgotPasswordPage api={api} />
      ) : view === "reset" ? (
        <ResetPasswordPage api={api} token={tokenFromHash(window.location.hash)} />
      ) : (
        <LoginPage api={api} onSignedIn={signedIn} initialMode={view === "signup" ? "register" : "login"} backHref="#/welcome" />
      )}
    </>
  );
}
