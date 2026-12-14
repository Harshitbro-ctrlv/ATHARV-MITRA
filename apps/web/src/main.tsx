import { apiBase } from "./api";
import { lazy, Suspense } from "react";
import SharedChat from "./SharedChat";
import Recovery from "./Recovery";
import { Explore, Questions } from "./Explore";
const Account = lazy(() => import("./Account"));
const MediaPanel = lazy(() => import("./MediaPanel"));
const AdminPanel = lazy(() => import("./AdminPanel"));
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { getHealth } from "@atharv/contracts";
import { useReaderSession } from "./readerSession";
import { ThemeProvider, ThemeToggle } from "./theme";
import "./style.css";

function Library() {
  const [route, setRoute] = useState(() => location.hash);
  useEffect(() => {
    const changed = () => setRoute(location.hash);
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  const reader =
    route === "#reader" ||
    route.startsWith("#reader/") ||
    route === "#recover" ||
    route.startsWith("#reset=");
  const session = useReaderSession();
  const sharedToken =
    /^(?:#shared\/|#reader\/shared\/)([A-Za-z0-9_-]{43})$/.exec(route)?.[1];
  const showShared =
    sharedToken && (route.startsWith("#shared/") || Boolean(session.profile));
  const workspace = reader || (!route && Boolean(session.profile));
  const workspaceShell =
    workspace && !showShared && (session.restoring || Boolean(session.profile));
  const [status, setStatus] = useState("Checking connection…");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let active = true;
    setStatus("Checking connection…");
    getHealth(apiBase, controller.signal)
      .then(() => {
        if (active) setStatus("API connected");
      })
      .catch(() => {
        if (active) setStatus("Connection unavailable");
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);
  const detail = useRef<HTMLDialogElement>(null);
  const [panel, setPanel] = useState<"edition" | "guide">("edition");
  const show = (next: "edition" | "guide") => {
    setPanel(next);
    detail.current?.showModal();
  };
  return (
    <>
      <a
        className="skip"
        href="#workspace"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("workspace")?.focus();
        }}
      >
        Skip to main content
      </a>
      {!workspaceShell && (
        <header>
          <div className="topbar">
            <a href="#workspace" className="brand">
              <img
                className="seal banyan-mark"
                src="/art/banyan-mark.jpg"
                alt=""
                width={64}
                height={64}
              />{" "}
              Atharv Mitra
            </a>
            <nav aria-label="Library navigation">
              <a href={reader ? "#workspace" : "#collection"}>Library</a>
              <button onClick={() => show("guide")}>Reading guide</button>
            </nav>
            <div className="tools">
              <ThemeToggle />
              <a className="reader" href="#reader">
                Sign in
              </a>
            </div>
          </div>
        </header>
      )}
      <main
        id="workspace"
        tabIndex={-1}
        className={
          workspaceShell
            ? "workspace-main"
            : !workspace && !showShared
              ? "public-landing"
              : undefined
        }
      >
        {showShared && sharedToken ? (
          <SharedChat
            key={sharedToken}
            token={sharedToken}
            run={session.profile ? session.withSession : undefined}
          />
        ) : workspace ? (
          <Suspense
            fallback={
              <p className="rd-loading" role="status">
                Opening your workspace…
              </p>
            }
          >
            <Account
              route={route}
              session={session}
              mediaPanel={MediaPanel}
              adminPanel={AdminPanel}
            />
          </Suspense>
        ) : (
          <>
            <section className="hero">
              <div className="heroCopy">
                <h1>Ayurvedic wisdom for everyday wellbeing</h1>
                <p className="lede">
                  Explore traditional Ayurvedic home practices and the Vedic
                  sources behind them. Start with a question about digestion,
                  seasonal discomfort, or everyday wellbeing.
                </p>
                <div className="hero-actions">
                  <a className="gold" href="#reader">
                    Start exploring <span aria-hidden="true">→</span>
                  </a>
                  <a className="hero-library" href="#reader/library">
                    Browse the library
                  </a>
                </div>
              </div>
              <div className="landing-art">
                <img
                  className="tree"
                  src="/art/banyan.webp"
                  alt=""
                  fetchPriority="high"
                />
              </div>
            </section>
            <Explore />
            <section
              className="collection"
              id="collection"
              aria-labelledby="collection-heading"
            >
              <h2 id="collection-heading">Source collection</h2>
              <div className="shelf">
                <div className="bookSpace" aria-hidden="true">
                  <div className="book">
                    <small>अथर्ववेद</small>
                    <b>
                      Atharva
                      <br />
                      Veda
                    </b>
                    <i>✺</i>
                    <small>VOLUME I</small>
                  </div>
                </div>
                <div className="record">
                  <p className="kicker">Reference edition</p>
                  <h3>Atharva-Veda, Vol. I</h3>
                  <p>English translation by Dr. Tulsi Ram</p>
                  <div className="meta">
                    First edition <span>·</span> 2013
                  </div>
                </div>
                <button className="outline" onClick={() => show("edition")}>
                  Edition details <span aria-hidden="true">↗</span>
                </button>
              </div>
            </section>
            <Questions />
          </>
        )}
      </main>
      <Recovery />
      {!workspaceShell && (
        <footer>
          <span>Atharv Mitra · Traditional knowledge for educational use</span>
          <span role="status">{status}</span>
          {status === "Connection unavailable" && (
            <button onClick={() => setAttempt(attempt + 1)}>
              Retry connection
            </button>
          )}
        </footer>
      )}
      <dialog ref={detail} aria-labelledby="dialog-title">
        <div className="dialogHead">
          <p className="kicker">Atharv Mitra</p>
          <button
            aria-label="Close dialog"
            onClick={() => detail.current?.close()}
          >
            ×
          </button>
        </div>
        {panel === "edition" ? (
          <>
            <h2 id="dialog-title">Atharva-Veda, Vol. I</h2>
            <p>
              English translation by Dr. Tulsi Ram. The opening volume includes
              Sanskrit text, transliteration and English translation.
            </p>
            <dl>
              <dt>Publisher</dt>
              <dd>Vijaykumar Govindram Hasanand, Delhi</dd>
              <dt>Edition</dt>
              <dd>First, 2013</dd>
              <dt>ISBN</dt>
              <dd>978-81-7077-153-7</dd>
              <dt>Digital file</dt>
              <dd>2,428 PDF pages</dd>
            </dl>
            <p>
              The catalogue holds this bibliographic record. Passage search for
              this edition awaits indexing permission.
            </p>
          </>
        ) : (
          <>
            <h2 id="dialog-title">Reading guide</h2>
            <ol>
              <li>Sign in to your reader account or create an account.</li>
              <li>
                Search published editions by keyword. Try a single term first,
                then refine it.
              </li>
              <li>
                Read the passage alongside its edition title and PDF page
                number. Printed page numbering can differ.
              </li>
            </ol>
            <p>
              Traditional wellness references are presented for historical
              study.
            </p>
          </>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <ThemeProvider>
    <Library />
  </ThemeProvider>,
);
