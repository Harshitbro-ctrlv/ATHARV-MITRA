import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import {
  AudioLines,
  Bookmark,
  BookOpen,
  History,
  Menu,
  Ellipsis,
  Search,
  Share2,
  MessageCircle,
  PanelLeft,
  Plus,
  Settings,
  Shield,
  Trash2,
  Waves,
  X,
} from "lucide-react";
import {
  accountRequest,
  authAccessSchema,
  accounts,
  registerSchema,
  loginSchema,
  type ConversationSummary,
} from "@atharv/contracts";
import { apiBase } from "./api";
import GoogleSignIn from "./GoogleSignIn";
import LibrarySearch from "./LibrarySearch";
import ReaderConversation from "./ReaderConversation";
import { Passage, useBookmarks } from "./ReaderPassages";
import ReaderSettings from "./ReaderSettings";
import { readerError, useReaderSession } from "./readerSession";
import { ThemeToggle } from "./theme";
import "./reader.css";

const readerViews = {
  chat: "Chat",
  library: "Knowledge library",
  bookmarks: "Saved passages",
  history: "History",
  media: "Image & voice",
  settings: "Settings",
  admin: "Administration",
};
export type ReaderView = keyof typeof readerViews;
const viewIcons = {
  chat: MessageCircle,
  library: BookOpen,
  bookmarks: Bookmark,
  history: History,
  media: Waves,
  settings: Settings,
  admin: Shield,
};
export type AccountProps = {
  route: string;
  session: Session;
  mediaPanel?: ComponentType<{ token: string; language?: "en" | "hi" }>;
  adminPanel?: ComponentType<{ token: string }>;
};
type Session = ReturnType<typeof useReaderSession>;

function Dashboard({
  session,
  route,
  mediaPanel: Media,
  adminPanel: Admin,
}: AccountProps) {
  const profile = session.profile!;
  const [, requested, selectedId] = route.split("/");
  const view =
    requested === "voice" || requested === "image"
      ? "media"
      : (requested as ReaderView);
  const [collapsed, setCollapsed] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [newChat, setNewChat] = useState(0);
  const [deleteRequest, setDeleteRequest] = useState<ConversationSummary>();
  const [chat, setChat] = useState<{
    conversation: ConversationSummary;
    text: string;
  }>();
  const [findRequest, setFindRequest] = useState(0);
  const [shareNotice, setShareNotice] = useState("");
  const [recent, setRecent] = useState<ConversationSummary[]>([]);
  function setView(next: ReaderView) {
    if (drawer.current?.open) drawer.current.close();
    location.hash = next === "chat" ? "#reader" : "#reader/" + next;
  }
  const [isLoggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const bookmarks = useBookmarks(session.withSession);
  useEffect(() => {
    if (drawer.current?.open) drawer.current.close();
  }, [route]);
  useEffect(() => {
    const viewport = matchMedia("(max-width: 760px)");
    function closeOnResize() {
      if (!viewport.matches && drawer.current?.open) drawer.current.close();
    }
    viewport.addEventListener("change", closeOnResize);
    return () => viewport.removeEventListener("change", closeOnResize);
  }, []);
  const views = (Object.keys(readerViews) as ReaderView[]).filter((item) => {
    if (item === "admin") return Admin && profile.role === "admin";
    if (item === "media") return Media;
    return true;
  });
  const current = views.includes(view) ? view : "chat";
  const activeChat = current === "chat" ? chat : undefined;
  async function shareChat() {
    if (!activeChat) return;
    setShareNotice("");
    try {
      if (
        navigator.share &&
        (!navigator.canShare || navigator.canShare({ text: activeChat.text }))
      ) {
        await navigator.share({
          title: activeChat.conversation.title,
          text: activeChat.text,
        });
      } else {
        await navigator.clipboard.writeText(activeChat.text);
        setShareNotice("Conversation copied for sharing.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setShareNotice("Could not share this conversation.");
    }
  }
  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      await accounts.logout(apiBase);
      location.hash = "#reader";
      session.forget();
      session.setNotice("You’ve signed out.");
    } catch (e) {
      setError(readerError(e, "Couldn’t sign out. Try again."));
    } finally {
      setLoggingOut(false);
    }
  }
  const navigation = (
    <>
      <nav aria-label="Reader workspace">
        {views.map((item) => {
          const Icon = viewIcons[item];
          return (
            <button
              type="button"
              key={item}
              className={current === item ? "rd-active" : undefined}
              aria-current={current === item ? "page" : undefined}
              title={readerViews[item]}
              onClick={() => setView(item)}
            >
              <Icon size={17} aria-hidden="true" />{" "}
              <span className="rd-nav-label">{readerViews[item]}</span>
            </button>
          );
        })}
      </nav>
      {recent.length > 0 && (
        <div className="rd-recent">
          <p>Recent chats</p>
          {recent.slice(0, 5).map((item) => (
            <div className="rd-recent-row" key={item.id}>
              <a
                aria-current={selectedId === item.id ? "page" : undefined}
                href={"#reader/chat/" + item.id}
                onClick={() => drawer.current?.close()}
              >
                {item.title}
              </a>
              <button
                type="button"
                className="rd-icon-action"
                aria-label={"Delete recent chat: " + item.title}
                title="Delete chat"
                onClick={() => {
                  drawer.current?.close();
                  setDeleteRequest(item);
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="rd-identity" title={profile.name}>
        <span className="rd-avatar" aria-hidden="true">
          {Array.from(profile.name.trim())[0]}
        </span>
        <div>
          <small>Signed in as</small>
          <strong>{profile.name}</strong>
        </div>
      </div>
      <button
        className="rd-signout"
        disabled={isLoggingOut}
        onClick={() => void logout()}
      >
        Sign out
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
  function startChat() {
    setShareNotice("");
    setNewChat((value) => value + 1);
    setView("chat");
  }
  return (
    <section
      className={"rd-ui rd-dashboard" + (collapsed ? " rd-collapsed" : "")}
      aria-label="Reader workspace"
    >
      <aside className="rd-sidebar" id="reader-sidebar">
        <button
          type="button"
          className="brand rd-brand-toggle"
          aria-label={collapsed ? "Show navigation" : "Hide navigation"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          aria-controls="reader-sidebar-content"
          onClick={() => setCollapsed((value) => !value)}
        >
          <span className="rd-brand-icon">
            <img
              className="seal banyan-mark"
              src="/art/banyan-logo.jpg"
              alt=""
              width={64}
              height={64}
            />
            <PanelLeft size={20} aria-hidden="true" />
          </span>
          <span className="rd-nav-label">Atharv Mitra</span>
        </button>
        <div className="rd-sidebar-content" id="reader-sidebar-content">
          {(current !== "chat" || activeChat) && (
            <button className="rd-primary" onClick={startChat}>
              <Plus size={18} aria-hidden="true" />{" "}
              <span className="rd-nav-label">New chat</span>
            </button>
          )}
          {navigation}
        </div>
      </aside>
      <dialog
        className="rd-drawer"
        ref={drawer}
        aria-label="Reader navigation"
        onClose={() => opener.current?.focus()}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="rd-drawer-content">
          <div className="rd-drawer-header">
            <strong>Atharv Mitra</strong>
            <button
              className="rd-outline rd-mobile-icon"
              aria-label="Close navigation"
              onClick={() => drawer.current?.close()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="rd-drawer-body">{navigation}</div>
          <div className="rd-drawer-footer">
            {(current !== "chat" || activeChat) && (
              <button className="rd-primary" onClick={startChat}>
                <Plus size={19} aria-hidden="true" /> New chat
              </button>
            )}
            <ThemeToggle />
          </div>
        </div>
      </dialog>
      <div className="rd-main">
        <header className="rd-workspace-header">
          <button
            ref={opener}
            className="rd-outline rd-mobile-toggle rd-mobile-icon"
            aria-label="Menu"
            aria-haspopup="dialog"
            onClick={() => drawer.current?.showModal()}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <span className="rd-workspace-title">{readerViews[current]}</span>
          <ThemeToggle />
          <div
            className={
              "rd-chat-header-actions" +
              (activeChat ? " rd-chat-header-active" : "")
            }
          >
            <button
              className="rd-outline rd-mobile-voice rd-mobile-icon"
              aria-label="Voice conversation"
              onClick={() => {
                location.hash = "#reader/voice";
              }}
            >
              <AudioLines size={21} aria-hidden="true" />
            </button>
            {activeChat && (
              <details
                className="rd-chat-menu"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget))
                    event.currentTarget.open = false;
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector("summary")?.focus();
                  }
                }}
              >
                <summary aria-label="Chat actions" title="Chat actions">
                  <Ellipsis size={22} aria-hidden="true" />
                </summary>
                <div
                  className="rd-chat-menu-panel"
                  onClick={(event) => {
                    const details = event.currentTarget.closest("details");
                    if (details) details.open = false;
                  }}
                >
                  <button type="button" onClick={startChat}>
                    <Plus size={18} aria-hidden="true" /> New chat
                  </button>
                  <button type="button" onClick={() => void shareChat()}>
                    <Share2 size={18} aria-hidden="true" /> Share
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteRequest(activeChat.conversation)}
                  >
                    <Trash2 size={18} aria-hidden="true" /> Delete chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setFindRequest((value) => value + 1)}
                  >
                    <Search size={18} aria-hidden="true" /> Find in chat
                  </button>
                </div>
              </details>
            )}
          </div>
        </header>
        {shareNotice && activeChat && (
          <p className="rd-share-notice" role="status">
            {shareNotice}
          </p>
        )}
        <div
          className={
            "rd-content" + (current === "chat" ? " rd-content-chat" : "")
          }
        >
          <ReaderConversation
            run={session.withSession}
            visible={current === "chat" || current === "history"}
            history={current === "history"}
            selectedId={current === "chat" ? selectedId : undefined}
            openChat={(id) => {
              location.hash = id ? "#reader/chat/" + id : "#reader";
            }}
            language={profile.preferredLanguage}
            bookmarks={bookmarks}
            newChatRequest={newChat}
            onRecent={setRecent}
            onActiveChat={setChat}
            findRequest={findRequest}
            deleteRequest={deleteRequest}
            onDeleteRequestHandled={() => setDeleteRequest(undefined)}
            openMedia={(mode) => {
              location.hash = "#reader/" + mode;
            }}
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
                session.setNotice(
                  "Your account deletion request was received.",
                );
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
            <Media
              key={requested}
              token={session.token}
              language={profile.preferredLanguage}
            />
          )}
          {current === "admin" && Admin && <Admin token={session.token} />}
        </div>
      </div>
    </section>
  );
}

export default function Account(props: AccountProps) {
  const { session } = props;
  const [register, setRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const signingIn = useRef(false);
  async function signInWithGoogle(credential: string) {
    if (signingIn.current || session.restoring) return;
    signingIn.current = true;
    setBusy(true);
    session.setNotice("");
    try {
      const login = await accountRequest(
        apiBase,
        "/auth/google",
        "POST",
        authAccessSchema,
        { credential },
      );
      const profile = await accounts.profile(apiBase, login.accessToken);
      session.remember(login.accessToken);
      session.setProfile(profile);
    } catch (error) {
      session.setNotice(
        readerError(error, "Google sign-in could not be completed. Try again."),
      );
      setGoogleAttempt((value) => value + 1);
    } finally {
      signingIn.current = false;
      setBusy(false);
    }
  }
  const [googleAttempt, setGoogleAttempt] = useState(0);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signingIn.current || session.restoring) return;
    signingIn.current = true;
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
      signingIn.current = false;
      setBusy(false);
    }
  }
  if (session.profile) return <Dashboard {...props} />;
  if (session.restoring)
    return (
      <p className="rd-loading" role="status">
        Opening your workspace…
      </p>
    );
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
              type={showPassword ? "text" : "password"}
              autoComplete={register ? "new-password" : "current-password"}
              minLength={register ? 12 : 1}
              required
            />
          </label>
          <label className="rd-check">
            <input
              type="checkbox"
              checked={showPassword}
              onChange={(event) => setShowPassword(event.target.checked)}
            />{" "}
            Show password
          </label>
          {register && (
            <small>Use at least 12 characters and at most 72 bytes.</small>
          )}
          <button className="rd-primary" disabled={busy || session.restoring}>
            {register ? "Create account" : "Sign in"}
          </button>
        </form>
        <GoogleSignIn
          key={googleAttempt}
          disabled={busy}
          onCredential={(credential) => void signInWithGoogle(credential)}
        />
        <div className="rd-auth-links">
          <button
            className="rd-text-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setRegister(!register);
              setShowPassword(false);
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
