import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  accountRequest,
  chatResultSchema,
  conversationDetailSchema,
  conversationSummarySchema,
  emptyResultSchema,
  type ChatTurn,
  type ConversationSummary,
} from "@atharv/contracts";
import { apiBase } from "./api";
import { Passage, type Bookmarks } from "./ReaderPassages";
import { readerError, type WithSession } from "./readerSession";

type Rating = "up" | "down";
type ReaderConversationProps = {
  history: boolean;
  visible: boolean;
  openChat: () => void;
  language: "en" | "hi";
  run: WithSession;
  bookmarks: Bookmarks;
};
const startingPoints = [
  {
    label: "Water in the hymns",
    en: "How do the hymns describe water?",
    hi: "सूक्तों में जल का वर्णन कैसे किया गया है?",
  },
  {
    label: "The natural world",
    en: "What images of the natural world appear in the Atharvaveda?",
    hi: "अथर्ववेद में प्रकृति के कौन से चित्र मिलते हैं?",
  },
  {
    label: "Words for peace",
    en: "Which passages speak about peace?",
    hi: "किन अंशों में शांति का उल्लेख है?",
  },
];

export default function ReaderConversation({
  history,
  visible,
  openChat,
  language,
  run,
  bookmarks,
}: ReaderConversationProps) {
  const [conversation, setConversation] = useState<ConversationSummary>();
  const [list, setList] = useState<ConversationSummary[]>([]);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [editing, setEditing] = useState<ConversationSummary>();
  const [deleting, setDeleting] = useState<ConversationSummary>();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!visible || !history) return;
    let active = true;
    setHistoryBusy(true);
    setHistoryError("");
    run((token) =>
      accountRequest(
        apiBase,
        "/conversations",
        "GET",
        conversationSummarySchema.array(),
        undefined,
        token,
      ),
    )
      .then((items) => {
        if (active) setList(items);
      })
      .catch((e) => {
        if (active)
          setHistoryError(
            readerError(e, "Couldn’t load conversations. Try again."),
          );
      })
      .finally(() => {
        if (active) setHistoryBusy(false);
      });
    return () => {
      active = false;
    };
  }, [visible, history, run, reload]);
  useEffect(() => {
    if (deleting) deleteDialog.current?.showModal();
  }, [deleting]);
  function newChat() {
    setConversation(undefined);
    setTurns([]);
    setDraft("");
    setError("");
    setReceipt("");
    openChat();
    requestAnimationFrame(() => textarea.current?.focus());
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setError("");
    setReceipt("");
    try {
      const result = await run((token) =>
        accountRequest(
          apiBase,
          "/chat",
          "POST",
          chatResultSchema,
          { text, language, conversationId: conversation?.id },
          token,
        ),
      );
      setConversation(
        (current) =>
          current ?? { id: result.conversationId, title: text.slice(0, 100) },
      );
      setTurns((current) => [
        ...current,
        {
          id: result.messageId,
          text,
          answer: result.answer,
          language,
          sources: result.sources,
          kind: result.kind,
        },
      ]);
      setDraft("");
      setReceipt("Answer received.");
      setReload((value) => value + 1);
    } catch (e) {
      setError(
        readerError(
          e,
          "Couldn’t send your question. Your draft is here to try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  async function open(item: ConversationSummary) {
    setBusy(true);
    setError("");
    try {
      const detail = await run((token) =>
        accountRequest(
          apiBase,
          "/conversations/" + encodeURIComponent(item.id),
          "GET",
          conversationDetailSchema,
          undefined,
          token,
        ),
      );
      setConversation(item);
      setTurns(detail.turns);
      setDraft("");
      setReceipt("");
      openChat();
    } catch (e) {
      setError(readerError(e, "Couldn’t open this conversation. Try again."));
    } finally {
      setBusy(false);
    }
  }
  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || busy) return;
    const title = String(new FormData(event.currentTarget).get("title")).trim();
    if (!title) return;
    setBusy(true);
    setError("");
    try {
      const item = await run((token) =>
        accountRequest(
          apiBase,
          "/conversations/" + encodeURIComponent(editing.id),
          "PATCH",
          conversationSummarySchema,
          { title },
          token,
        ),
      );
      setList((current) =>
        current.map((row) => (row.id === item.id ? item : row)),
      );
      if (conversation?.id === item.id) setConversation(item);
      setEditing(undefined);
    } catch (e) {
      setError(readerError(e, "Couldn’t save the title. Try again."));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    setError("");
    try {
      await run((token) =>
        accountRequest(
          apiBase,
          "/conversations/" + encodeURIComponent(deleting.id),
          "DELETE",
          emptyResultSchema,
          undefined,
          token,
        ),
      );
      setList((current) => current.filter((item) => item.id !== deleting.id));
      if (deleting.id === conversation?.id) {
        setConversation(undefined);
        setTurns([]);
        setDraft("");
      }
      setReceipt("Conversation deleted.");
    } catch (e) {
      setError(readerError(e, "Couldn’t delete the conversation. Try again."));
    } finally {
      setBusy(false);
      deleteDialog.current?.close();
    }
  }
  async function copyAnswer(answer: string) {
    setError("");
    setReceipt("");
    try {
      await navigator.clipboard.writeText(answer);
      setReceipt("Answer copied.");
    } catch {
      setError("Copy is unavailable here. Select the answer text to copy it.");
    }
  }
  async function rate(id: string, rating: Rating) {
    if (!conversation || busy) return;
    setBusy(true);
    setError("");
    setReceipt("");
    try {
      await run((token) =>
        accountRequest(
          apiBase,
          "/feedback",
          "POST",
          emptyResultSchema,
          { conversationId: conversation.id, messageId: id, rating },
          token,
        ),
      );
      setTurns((current) =>
        current.map((turn) => (turn.id === id ? { ...turn, rating } : turn)),
      );
      setReceipt("Feedback saved.");
    } catch (e) {
      setError(readerError(e, "Couldn’t save your feedback. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div hidden={!visible}>
      {history ? (
        <>
          <div className="rd-title-row">
            <h2>Conversation history</h2>
            <button className="rd-outline" disabled={busy} onClick={newChat}>
              New conversation
            </button>
          </div>
          {historyBusy ? (
            <p role="status">Loading conversations…</p>
          ) : historyError ? (
            <p role="alert">
              {historyError}{" "}
              <button
                className="rd-text-button"
                onClick={() => setReload((r) => r + 1)}
              >
                Retry
              </button>
            </p>
          ) : list.length === 0 ? (
            <p className="rd-intro">
              Your conversations appear here after you send a question.
            </p>
          ) : (
            <ul className="rd-history-list">
              {list.map((item) => (
                <li key={item.id}>
                  {editing?.id === item.id ? (
                    <form className="rd-edit-title" onSubmit={rename}>
                      <label>
                        Conversation title
                        <input
                          name="title"
                          defaultValue={item.title}
                          autoFocus
                          maxLength={100}
                          required
                        />
                      </label>
                      <button className="rd-primary" disabled={busy}>
                        Save title
                      </button>
                      <button
                        type="button"
                        className="rd-outline"
                        disabled={busy}
                        onClick={() => setEditing(undefined)}
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        className="rd-history-title"
                        disabled={busy}
                        onClick={() => void open(item)}
                      >
                        {item.title}
                      </button>
                      <div className="rd-history-actions">
                        <button
                          className="rd-text-button"
                          disabled={busy}
                          aria-label={"Rename " + item.title}
                          onClick={() => setEditing(item)}
                        >
                          Rename
                        </button>
                        <button
                          className="rd-text-button"
                          disabled={busy}
                          aria-label={"Delete " + item.title}
                          onClick={() => setDeleting(item)}
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          <dialog
            ref={deleteDialog}
            aria-labelledby="rd-delete-title"
            onCancel={(event) => {
              if (busy) event.preventDefault();
            }}
            onClose={() => setDeleting(undefined)}
          >
            <h3 id="rd-delete-title">Delete this conversation?</h3>
            <p>
              “{deleting?.title}” and its messages will be permanently removed.
            </p>
            <div className="rd-actions">
              <button
                autoFocus
                className="rd-outline"
                disabled={busy}
                onClick={() => deleteDialog.current?.close()}
              >
                Cancel
              </button>
              <button
                className="rd-primary"
                disabled={busy}
                onClick={() => void remove()}
              >
                Delete conversation
              </button>
            </div>
          </dialog>
        </>
      ) : (
        <>
          <div className="rd-title-row">
            <h2>{conversation ? conversation.title : "Ask the Atharvaveda"}</h2>
            {conversation && (
              <button className="rd-outline" disabled={busy} onClick={newChat}>
                New conversation
              </button>
            )}
          </div>
          {!turns.length && (
            <>
              <p className="rd-intro">
                Explore a question through the library’s published passages.
                Open the sources alongside each answer to read them in context.
              </p>
              <div className="rd-topics" aria-label="Suggested questions">
                {startingPoints.map((point) => (
                  <button
                    className="rd-outline"
                    key={point.en}
                    disabled={busy}
                    onClick={() => {
                      setDraft(point[language]);
                      textarea.current?.focus();
                    }}
                  >
                    {point.label}
                  </button>
                ))}
              </div>
            </>
          )}
          {turns.map((turn) => (
            <article className="rd-turn" key={turn.id}>
              <h3 className="rd-question">{turn.text}</h3>
              <p className="rd-response-label">
                {turn.kind === "insufficient"
                  ? "Evidence unavailable"
                  : turn.kind === "emergency" ||
                      turn.kind === "medical" ||
                      turn.kind === "unsupported"
                    ? "Safety guidance"
                    : "Source-grounded answer"}
              </p>
              <p className="rd-answer" lang={turn.language}>
                {turn.answer}
              </p>
              {turn.sources.length > 0 && (
                <details className="rd-citations">
                  <summary>Sources ({turn.sources.length})</summary>
                  {turn.sources.map((passage) => (
                    <Passage
                      key={passage.id}
                      passage={passage}
                      bookmarks={bookmarks}
                    />
                  ))}
                </details>
              )}
              <div
                className="rd-feedback"
                role="group"
                aria-label={"Rate the answer to " + turn.text}
              >
                <button
                  type="button"
                  onClick={() => void copyAnswer(turn.answer)}
                >
                  Copy answer
                </button>
                <span>Was this helpful?</span>
                <button
                  disabled={busy}
                  aria-pressed={turn.rating === "up"}
                  onClick={() => void rate(turn.id, "up")}
                >
                  Yes
                </button>
                <button
                  disabled={busy}
                  aria-pressed={turn.rating === "down"}
                  onClick={() => void rate(turn.id, "down")}
                >
                  No
                </button>
              </div>
            </article>
          ))}
          <form className="rd-composer" onSubmit={send}>
            <label htmlFor="reader-question">
              {turns.length ? "Ask a follow-up" : "Your question"}
            </label>
            <textarea
              id="reader-question"
              ref={textarea}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={2000}
              rows={3}
              placeholder={
                language === "hi"
                  ? "अपना प्रश्न लिखें…"
                  : "What would you like to explore?"
              }
              readOnly={busy}
              required
            />
            <div className="rd-composer-foot">
              <span>Answer in {language === "hi" ? "Hindi" : "English"}</span>
              <button className="rd-primary" disabled={busy || !draft.trim()}>
                Send question
              </button>
            </div>
          </form>
          {busy && <p role="status">Working on your request…</p>}
        </>
      )}
      <p className="rd-status" role="status">
        {receipt}
      </p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
