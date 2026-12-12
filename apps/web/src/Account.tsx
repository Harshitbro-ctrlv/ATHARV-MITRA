import { useEffect, useState, type ComponentType, type FormEvent } from "react";
import { accounts, registerSchema, loginSchema } from "@atharv/contracts";
import { apiBase } from "./api";
import LibrarySearch from "./LibrarySearch";
import ReaderConversation from "./ReaderConversation";
import { Passage, useBookmarks } from "./ReaderPassages";
import ReaderSettings from "./ReaderSettings";
import { readerError, useReaderSession } from "./readerSession";
import "./reader.css";

const readerViews = {
  chat: "Ask a question",
  library: "Search passages",
  bookmarks: "Bookmarks",
  history: "Conversations",
  media: "Image & voice",
  settings: "Settings",
  admin: "Administration",
};
export type ReaderView = keyof typeof readerViews;
export type AccountProps = {
  initialView?: ReaderView;
  mediaPanel?: ComponentType<{ token: string; language?: "en" | "hi" }>;
  adminPanel?: ComponentType<{ token: string }>;
};
type Session = ReturnType<typeof useReaderSession>;

function Dashboard({
  session,
  initialView = "chat",
  mediaPanel: Media,
  adminPanel: Admin,
}: AccountProps & { session: Session }) {
  const profile = session.profile!;
  const [view, setView] = useState(initialView);
  const [isLoggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const bookmarks = useBookmarks(session.withSession);
  useEffect(() => {
    setView(initialView);
  }, [initialView]);
  const views = (Object.keys(readerViews) as ReaderView[]).filter((item) => {
    if (item === "admin") return Admin && profile.role === "admin";
    if (item === "media") return Media;
    return true;
  });
  const current = views.includes(view) ? view : "chat";
  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      await accounts.logout(apiBase);
      session.forget();
      session.setNotice("You’ve signed out.");
    } catch (e) {
      setError(readerError(e, "Couldn’t sign out. Try again."));
    } finally {
      setLoggingOut(false);
    }
  }
  return (
    <section className="rd-ui rd-dashboard" aria-label="Reader workspace">
      <aside className="rd-sidebar">
        <div className="rd-identity">
          <span className="rd-avatar" aria-hidden="true">
            {Array.from(profile.name.trim())[0]}
          </span>
          <div>
            <small>Reader workspace</small>
            <h1>Welcome, {profile.name}</h1>
          </div>
        </div>
        <nav aria-label="Reader workspace">
          {views.map((item) => (
            <button
              type="button"
              key={item}
              className={current === item ? "rd-active" : undefined}
              aria-current={current === item ? "page" : undefined}
              onClick={() => setView(item)}
            >
              {readerViews[item]}
            </button>
          ))}
        </nav>
        <button
          className="rd-signout"
          disabled={isLoggingOut}
          onClick={() => void logout()}
        >
          Sign out
        </button>
        {error && <p role="alert">{error}</p>}
      </aside>
      <div className="rd-content">
        <ReaderConversation
          run={session.withSession}
          visible={current === "chat" || current === "history"}
          history={current === "history"}
          openChat={() => setView("chat")}
          language={profile.preferredLanguage}
          bookmarks={bookmarks}
        />
        {current === "library" && (
          <LibrarySearch run={session.withSession} bookmarks={bookmarks} />
        )}
        {current === "settings" && (
          <ReaderSettings
            profile={profile}
            run={session.withSession}
            onSave={session.setProfile}
            onDelete={() => {
              session.forget();
              session.setNotice("Your account deletion request was received.");
            }}
          />
        )}
        {current === "bookmarks" && (
          <>
            <h2>Bookmarked passages</h2>
            {bookmarks.loading ? (
              <p role="status">Loading bookmarks…</p>
            ) : (
              !bookmarks.error &&
              bookmarks.passages.length === 0 && (
                <>
                  <p className="rd-intro">
                    Keep a passage from a search result or a conversation to
                    read it here.
                  </p>
                  <button
                    className="rd-outline"
                    onClick={() => setView("library")}
                  >
                    Search the library
                  </button>
                </>
              )
            )}
            {bookmarks.passages.map((passage) => (
              <Passage
                key={passage.id}
                passage={passage}
                bookmarks={bookmarks}
              />
            ))}
          </>
        )}
        {["bookmarks", "chat", "library"].includes(current) &&
          bookmarks.error && (
            <p role="alert">
              {bookmarks.error}{" "}
              <button
                className="rd-text-button"
                onClick={() => void bookmarks.reload()}
              >
                Reload bookmarks
              </button>
            </p>
          )}
        {current === "media" && Media && (
          <Media token={session.token} language={profile.preferredLanguage} />
        )}
        {current === "admin" && Admin && <Admin token={session.token} />}
      </div>
    </section>
  );
}

export default function Account(props: AccountProps) {
  const session = useReaderSession();
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || session.restoring) return;
    session.setNotice("");
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim(),
      password = String(data.get("password"));
    setBusy(true);
    let created = false;
    try {
      if (register) {
        const input = registerSchema.safeParse({
          name: data.get("name"),
          email,
          password,
        });
        if (!input.success) {
          session.setNotice(
            "Enter a name, valid email and a password of at least 12 characters and at most 72 bytes.",
          );
          return;
        }
        await accounts.register(apiBase, input.data);
        created = true;
      }
      const input = loginSchema.safeParse({ email, password });
      if (!input.success) {
        session.setNotice("Enter your email address and password.");
        return;
      }
      const login = await accounts.login(apiBase, input.data);
      const profile = await accounts.profile(apiBase, login.accessToken);
      session.remember(login.accessToken);
      session.setProfile(profile);
    } catch (e) {
      if (created) setRegister(false);
      session.setNotice(
        created
          ? "Account created. Sign in to open your workspace."
          : readerError(e, "Couldn’t reach the account service. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  if (session.profile) return <Dashboard session={session} {...props} />;
  return (
    <section className="rd-ui rd-auth" aria-labelledby="rd-login-title">
      <div className="rd-auth-art" aria-hidden="true">
        <img src="/art/banyan.webp" alt="" />
      </div>
      <div className="rd-auth-form">
        <h1 id="rd-login-title">
          {register ? "Create an account" : "Reader sign in"}
        </h1>
        <p className="rd-intro">
          Your conversations, bookmarked passages and reading preferences in one
          place.
        </p>
        <form className="rd-stack" onSubmit={submit}>
          {register && (
            <label>
              Name
              <input name="name" autoComplete="name" maxLength={100} required />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={register ? "new-password" : "current-password"}
              minLength={register ? 12 : 1}
              required
            />
          </label>
          {register && (
            <small>Use at least 12 characters and at most 72 bytes.</small>
          )}
          <button className="rd-primary" disabled={busy || session.restoring}>
            {register ? "Create account" : "Sign in"}
          </button>
        </form>
        <div className="rd-auth-links">
          <button
            className="rd-text-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setRegister(!register);
              session.setNotice("");
            }}
          >
            {register ? "Use existing account" : "Create an account"}
          </button>
          {!register && (
            <a className="rd-text-button" href="#recover">
              Forgot password?
            </a>
          )}
        </div>
        <p className="rd-status" role="status">
          {session.restoring ? "Checking your session…" : session.notice}
        </p>
      </div>
    </section>
  );
}
