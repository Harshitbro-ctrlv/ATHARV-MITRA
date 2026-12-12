import { apiBase } from "./api";
import { lazy, Suspense } from "react";
import Recovery from "./Recovery";
import { Explore, Questions } from "./Explore";
const Account = lazy(() => import("./Account"));
const MediaPanel = lazy(() => import("./MediaPanel"));
const AdminPanel = lazy(() => import("./AdminPanel"));
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { getHealth } from "@atharv/contracts";
import "./style.css";

function Library() {
  const [route, setRoute] = useState(() => location.hash);
  useEffect(() => {
    const changed = () => setRoute(location.hash);
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  const reader =
    route.startsWith("#reader") ||
    route === "#recover" ||
    route.startsWith("#reset=");
  const requested = route.split("/")[1];
  const initialView =
    requested === "voice" || requested === "image"
      ? "media"
      : requested === "library"
        ? "library"
        : "chat";
  useEffect(() => {
    if (reader) window.scrollTo({ top: 0, behavior: "instant" });
  }, [reader, route]);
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
  const [dark, setDark] = useState(
    () =>
      localStorage.getItem("reading-theme") === "dark" ||
      (!localStorage.getItem("reading-theme") &&
        matchMedia("(prefers-color-scheme: dark)").matches),
  );
  const show = (next: "edition" | "guide") => {
    setPanel(next);
    detail.current?.showModal();
  };
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("reading-theme", dark ? "dark" : "light");
  }, [dark]);
  return (
    <>
      <a className="skip" href="#workspace">
        Skip to library
      </a>
      <header>
        <div className="topbar">
          <a href="#workspace" className="brand">
            <span className="seal" aria-hidden="true">
              ✺
            </span>{" "}
            Atharv Mitra
          </a>
          <nav aria-label="Library navigation">
            <a className={reader ? "" : "current"} href="#workspace">
              Library
            </a>
            <button onClick={() => show("guide")}>Reading guide</button>
          </nav>
          <div className="tools">
            <button
              className="theme"
              aria-label={dark ? "Use light theme" : "Use dark theme"}
              onClick={() => setDark(!dark)}
            >
              {dark ? "☀" : "☾"}
            </button>
            <a className="reader" href="#reader">
              Reader workspace
            </a>
          </div>
        </div>
      </header>
      <main id="workspace">
        {reader ? (
          <Suspense fallback={<p role="status">Opening workspace…</p>}>
            <Account
              initialView={initialView}
              mediaPanel={MediaPanel}
              adminPanel={AdminPanel}
            />
          </Suspense>
        ) : (
          <>
            <section className="hero">
              <img
                className="tree"
                src="/art/banyan.webp"
                alt=""
                fetchPriority="high"
              />
              <div className="heroCopy">
                <p className="kicker">Atharvaveda studies</p>
                <h1>
                  The knowledge
                  <br />
                  library
                </h1>
                <p className="lede">
                  Explore the Atharvaveda through source texts, translations and
                  page-by-page references.
                </p>
                <a className="gold" href="#reader">
                  Enter the library <span aria-hidden="true">→</span>
                </a>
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
      <footer>
        <span>Atharv Mitra · Traditional knowledge for educational use</span>
        <span role="status">{status}</span>
        {status === "Connection unavailable" && (
          <button onClick={() => setAttempt(attempt + 1)}>
            Retry connection
          </button>
        )}
      </footer>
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
createRoot(document.getElementById("root")!).render(<Library />);
