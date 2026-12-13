import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  accountRequest,
  chatResultSchema,
  conversationDetailSchema,
  conversationSummarySchema,
  emptyResultSchema,
  type ChatTurn,
  type ConversationSummary,
} from "@atharv/contracts";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Info,
  Ellipsis,
  GitBranch,
  Globe,
  RotateCw,
  Share2,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  Copy,
  Mic,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { apiBase } from "./api";
import { Passage, type Bookmarks } from "./ReaderPassages";
import { readerError, type WithSession } from "./readerSession";

const Answer = lazy(() => import("./Answer"));

type Rating = "up" | "down";
type ReaderConversationProps = {
  history: boolean;
  visible: boolean;
  openChat: (id?: string) => void;
  selectedId?: string;
  language: "en" | "hi";
  run: WithSession;
  bookmarks: Bookmarks;
  newChatRequest: number;
  deleteRequest?: ConversationSummary;
  onDeleteRequestHandled: () => void;
  onActiveChat: (
    chat: { conversation: ConversationSummary; text: string } | undefined,
  ) => void;
  findRequest: number;
  onRecent: (items: ConversationSummary[]) => void;
  openMedia: (mode: "image" | "voice") => void;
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
  selectedId,
  language,
  run,
  bookmarks,
  newChatRequest,
  deleteRequest,
  onDeleteRequestHandled,
  onRecent,
  onActiveChat,
  findRequest,
  openMedia,
}: ReaderConversationProps) {
  const [conversation, setConversation] = useState<ConversationSummary>();
  const [query, setQuery] = useState("");
  const drafts = useRef(new Map<string, string>());
  const [list, setList] = useState<ConversationSummary[]>([]);
  const [speaking, setSpeaking] = useState<string>();
  useEffect(
    () => () => {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    [],
  );
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [find, setFind] = useState<{
    conversationId: string;
    query: string;
    index: number;
  }>();
  const findInput = useRef<HTMLInputElement>(null);
  const handledFind = useRef(0);
  useEffect(() => {
    onActiveChat(
      conversation && turns.length
        ? {
            conversation,
            text: [
              conversation.title,
              ...turns.map((turn) => "Q: " + turn.text + "\nA: " + turn.answer),
            ].join("\n\n"),
          }
        : undefined,
    );
  }, [conversation, turns, onActiveChat]);
  const findOpen = Boolean(
    conversation &&
    find?.conversationId === conversation.id &&
    visible &&
    !history,
  );
  useEffect(() => {
    if (
      findRequest === handledFind.current ||
      !conversation ||
      !visible ||
      history
    )
      return;
    handledFind.current = findRequest;
    setFind({ conversationId: conversation.id, query: "", index: 0 });
  }, [findRequest, visible, history, conversation]);
  useEffect(() => {
    if (findOpen) findInput.current?.focus();
  }, [findOpen, findRequest]);
  const search = findOpen ? find?.query.trim().toLocaleLowerCase() : "";
  const matches = search
    ? turns.filter((turn) =>
        (turn.text + "\n" + turn.answer).toLocaleLowerCase().includes(search),
      )
    : [];
  const matchId = matches[(find?.index ?? 0) % Math.max(1, matches.length)]?.id;
  useEffect(() => {
    if (matchId)
      document
        .getElementById("reader-turn-" + matchId)
        ?.scrollIntoView({ block: "nearest" });
  }, [matchId]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [copyNotice, setCopyNotice] = useState<{ message: string }>();
  useEffect(() => {
    if (!copyNotice) return;
    const timer = window.setTimeout(() => setCopyNotice(undefined), 2600);
    return () => window.clearTimeout(timer);
  }, [copyNotice]);
  const [promptEdit, setPromptEdit] = useState<{ id: string; text: string }>();
  const [editError, setEditError] = useState("");
  const [editing, setEditing] = useState<ConversationSummary>();
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState<ConversationSummary>();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const pendingNew = useRef(0);
  const editDialog = useRef<HTMLDialogElement>(null);
  const editTurn = turns.find((turn) => turn.id === promptEdit?.id);
  const editingPrompt = Boolean(editTurn && visible && !history);
  useEffect(() => {
    const dialog = editDialog.current;
    if (!dialog) return;
    if (editingPrompt && !dialog.open) dialog.showModal();
    if (!editingPrompt && dialog.open) dialog.close();
  }, [editingPrompt]);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!visible) return;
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
  }, [visible, run, reload]);
  useEffect(() => {
    onRecent(list);
  }, [list, onRecent]);
  const draftSnapshot = useRef({ id: conversation?.id, draft });
  useLayoutEffect(() => {
    draftSnapshot.current = { id: conversation?.id, draft };
  }, [conversation?.id, draft]);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailAttempt, setDetailAttempt] = useState(0);
  useEffect(() => {
    if (!selectedId || selectedId === conversation?.id) {
      setDetailBusy(false);
      setDetailError("");
      return;
    }
    if (busy) return;
    let active = true;
    setDetailBusy(true);
    setDetailError("");
    run((token) =>
      accountRequest(
        apiBase,
        "/conversations/" + encodeURIComponent(selectedId),
        "GET",
        conversationDetailSchema,
        undefined,
        token,
      ),
    )
      .then((detail) => {
        if (!active) return;
        drafts.current.set(
          draftSnapshot.current.id ?? "",
          draftSnapshot.current.draft,
        );
        setConversation({ id: detail.id, title: detail.title });
        setTurns(detail.turns);
        setDraft(drafts.current.get(detail.id) ?? "");
        setReceipt("");
        setError("");
        follow.current = true;
        setAwayFromBottom(false);
      })
      .catch((error) => {
        if (active)
          setDetailError(
            readerError(error, "Couldn’t load this conversation."),
          );
      })
      .finally(() => {
        if (active) setDetailBusy(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId, conversation?.id, run, detailAttempt, busy]);
  useEffect(() => {
    if (deleteRequest) {
      setDeleting(deleteRequest);
      onDeleteRequestHandled();
    }
  }, [deleteRequest, onDeleteRequestHandled]);
  useEffect(() => {
    if (deleting) deleteDialog.current?.showModal();
  }, [deleting]);
  useLayoutEffect(() => {
    const input = textarea.current;
    if (!input || !visible || history) return;
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight + 2, 160) + "px";
  }, [draft, visible, history]);
  useLayoutEffect(() => {
    if (follow.current && thread.current)
      thread.current.scrollTop = thread.current.scrollHeight;
  }, [turns, history, visible]);
  useEffect(() => {
    if (pendingNew.current === newChatRequest || busy) return;
    pendingNew.current = newChatRequest;
    drafts.current.set(conversation?.id ?? "", draft);
    setConversation(undefined);
    setTurns([]);
    setDraft(drafts.current.get("") ?? "");
    setError("");
    setReceipt("");
    follow.current = true;
    setAwayFromBottom(false);
    requestAnimationFrame(() => textarea.current?.focus());
  }, [newChatRequest, busy, conversation, draft]);
  function newChat() {
    if (busy) return;
    drafts.current.set(conversation?.id ?? "", draft);
    follow.current = true;
    setAwayFromBottom(false);
    setConversation(undefined);
    setTurns([]);
    setDraft(drafts.current.get("") ?? "");
    setError("");
    setReceipt("");
    openChat();
    requestAnimationFrame(() => textarea.current?.focus());
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (
      !text ||
      busy ||
      detailBusy ||
      detailError ||
      (selectedId && selectedId !== conversation?.id)
    )
      return;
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
      drafts.current.delete(conversation?.id ?? "");
      setDraft("");
      setReceipt("Answer received.");
      if (
        location.hash === "#reader" ||
        location.hash === "#reader/chat" ||
        !location.hash
      )
        openChat(result.conversationId);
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
      drafts.current.set(conversation?.id ?? "", draft);
      setConversation(item);
      setTurns(detail.turns);
      setDraft(drafts.current.get(item.id) ?? "");
      follow.current = true;
      setAwayFromBottom(false);
      setReceipt("");
      openChat(item.id);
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
    setDeleteError("");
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
      drafts.current.delete(deleting.id);
      setList((current) => current.filter((item) => item.id !== deleting.id));
      setReload((value) => value + 1);
      if (selectedId === deleting.id) openChat();
      if (deleting.id === conversation?.id) {
        setConversation(undefined);
        setTurns([]);
        setDraft("");
      }
      setReceipt("Conversation deleted.");
      deleteDialog.current?.close();
    } catch (e) {
      setDeleteError(
        readerError(e, "Couldn’t delete the conversation. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function savePrompt(event: FormEvent, turn: ChatTurn) {
    event.preventDefault();
    const text = promptEdit?.text.trim();
    if (!text || text === turn.text) return;
    await regenerate(turn, text);
  }
  async function regenerate(turn: ChatTurn, text = turn.text) {
    if (!conversation || busy) return;
    setBusy(true);
    setEditError("");
    try {
      const result = await run((token) =>
        accountRequest(
          apiBase,
          "/conversations/" +
            encodeURIComponent(conversation.id) +
            "/turns/" +
            encodeURIComponent(turn.id),
          "PATCH",
          chatResultSchema,
          { text },
          token,
        ),
      );
      setTurns((current) =>
        current.map((item) =>
          item.id === turn.id
            ? {
                id: result.messageId,
                text,
                language: turn.language,
                answer: result.answer,
                sources: result.sources,
                kind: result.kind,
              }
            : item,
        ),
      );
      setPromptEdit(undefined);
      setReceipt("Prompt updated.");
      setReload((value) => value + 1);
    } catch (error) {
      (promptEdit ? setEditError : setError)(
        readerError(error, "Could not save your edit. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function branch(turn: ChatTurn) {
    if (!conversation || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await run((token) =>
        accountRequest(
          apiBase,
          "/conversations/" +
            encodeURIComponent(conversation.id) +
            "/turns/" +
            encodeURIComponent(turn.id) +
            "/branch",
          "POST",
          conversationSummarySchema,
          {},
          token,
        ),
      );
      setReload((value) => value + 1);
      openChat(result.id);
    } catch (error) {
      setError(readerError(error, "Could not branch this chat. Try again."));
    } finally {
      setBusy(false);
    }
  }
  function readAnswer(turn: ChatTurn) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    if (speaking === turn.id) {
      setSpeaking(undefined);
      return;
    }
    const speech = new SpeechSynthesisUtterance(turn.answer);
    speech.lang = turn.language === "hi" ? "hi-IN" : "en-IN";
    speech.onend = speech.onerror = () =>
      setSpeaking((id) => (id === turn.id ? undefined : id));
    setSpeaking(turn.id);
    window.speechSynthesis.speak(speech);
  }
  async function shareAnswer(turn: ChatTurn) {
    try {
      if (
        navigator.share &&
        (!navigator.canShare || navigator.canShare({ text: turn.answer }))
      )
        await navigator.share({ text: turn.answer });
      else await copyMessage(turn.answer, "Answer");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setError("Could not share this answer.");
    }
  }
  async function copyMessage(text: string, kind: "Prompt" | "Answer") {
    setError("");
    setReceipt("");
    try {
      await navigator.clipboard.writeText(text);
      setCopyNotice({ message: kind + " copied." });
    } catch {
      setError("Copy is unavailable here. Select the message text to copy it.");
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
  const filtered = list.filter((item) =>
    item.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const hi = language === "hi";
  return (
    <>
      <div
        hidden={!visible}
        className={history ? undefined : "rd-conversation"}
      >
        {history ? (
          <>
            <div className="rd-title-row">
              <h2>Conversation history</h2>
              <button className="rd-outline" disabled={busy} onClick={newChat}>
                New conversation
              </button>
            </div>
            {list.length > 0 && (
              <label className="rd-history-search">
                Search chats
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
            )}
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
            ) : filtered.length === 0 ? (
              <p>No conversations match your search.</p>
            ) : (
              <ul className="rd-history-list">
                {filtered.map((item) => (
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
          </>
        ) : (
          <>
            {findOpen && find && (
              <div className="rd-find-bar">
                <input
                  ref={findInput}
                  type="search"
                  aria-label="Find in chat"
                  placeholder="Find in chat"
                  value={find.query}
                  onChange={(event) =>
                    setFind({ ...find, query: event.target.value, index: 0 })
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setFind(undefined);
                  }}
                />
                <span role="status">
                  {search
                    ? matches.length
                      ? (find.index % matches.length) +
                        1 +
                        " / " +
                        matches.length
                      : "No matches"
                    : ""}
                </span>
                <button
                  className="rd-outline"
                  type="button"
                  disabled={matches.length < 2}
                  onClick={() => setFind({ ...find, index: find.index + 1 })}
                >
                  Next
                </button>
                <button
                  className="rd-outline"
                  type="button"
                  onClick={() => setFind(undefined)}
                >
                  Close
                </button>
              </div>
            )}
            <div
              className={"rd-thread" + (turns.length ? "" : " rd-thread-empty")}
              ref={thread}
              onScroll={(event) => {
                const scroller = event.currentTarget;
                follow.current =
                  scroller.scrollHeight -
                    scroller.scrollTop -
                    scroller.clientHeight <
                  96;
                setAwayFromBottom(!follow.current);
              }}
            >
              <div className="rd-thread-inner">
                {detailBusy && <p role="status">Loading conversation…</p>}
                {detailError && (
                  <p role="alert">
                    {detailError}{" "}
                    <button
                      className="rd-text-button"
                      onClick={() => setDetailAttempt((attempt) => attempt + 1)}
                    >
                      Retry
                    </button>
                  </p>
                )}
                {!conversation && (
                  <img
                    className="rd-chat-mark banyan-mark"
                    src="/art/banyan-logo.jpg"
                    alt=""
                    width={64}
                    height={64}
                  />
                )}
                <div className="rd-title-row">
                  <h2>
                    {conversation
                      ? conversation.title
                      : hi
                        ? "रोज़मर्रा की सेहत के लिए आयुर्वेद"
                        : "Ayurveda for everyday wellbeing"}
                  </h2>
                </div>
                {!turns.length && (
                  <>
                    <p className="rd-intro">
                      {hi
                        ? "पाचन, मौसमी तकलीफ़ों और रोज़मर्रा की सेहत पर सवाल पूछें। भारत की वैदिक परंपरा और प्रकाशित स्रोतों को जानें।"
                        : "Ask about digestion, seasonal discomfort and everyday wellbeing. Explore India's Vedic tradition and read the published sources."}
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
                          {hi ? point.hi : point.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {turns.map((turn) => (
                  <article
                    className="rd-turn"
                    id={"reader-turn-" + turn.id}
                    data-find-match={matchId === turn.id}
                    key={turn.id}
                  >
                    <>
                      <h3 className="rd-question">{turn.text}</h3>
                      <div className="rd-prompt-actions">
                        <button
                          type="button"
                          className="rd-icon-action"
                          aria-label="Copy prompt"
                          title="Copy prompt"
                          onClick={() => void copyMessage(turn.text, "Prompt")}
                        >
                          <Copy size={17} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="rd-icon-action"
                          aria-label="Edit prompt"
                          title="Edit prompt"
                          disabled={busy}
                          onClick={() => {
                            setEditError("");
                            setPromptEdit({ id: turn.id, text: turn.text });
                          }}
                        >
                          <Pencil size={17} aria-hidden="true" />
                        </button>
                      </div>
                    </>
                    {turn.kind !== "greeting" && (
                      <p className="rd-response-label">
                        {turn.kind === "insufficient"
                          ? "Evidence unavailable"
                          : turn.kind === "emergency" ||
                              turn.kind === "medical" ||
                              turn.kind === "unsupported"
                            ? "Safety guidance"
                            : "Source-grounded answer"}
                      </p>
                    )}
                    <div className="rd-answer" lang={turn.language}>
                      {turn.kind === "assisted" ? (
                        <Suspense fallback={<p>{turn.answer}</p>}>
                          <Answer text={turn.answer} />
                        </Suspense>
                      ) : (
                        <p>{turn.answer}</p>
                      )}
                    </div>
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
                        className="rd-icon-action"
                        aria-label="Copy answer"
                        title="Copy answer"
                        onClick={() => void copyMessage(turn.answer, "Answer")}
                      >
                        <Copy size={17} aria-hidden="true" />
                      </button>

                      <button
                        disabled={busy}
                        aria-label="Yes"
                        title="Helpful"
                        aria-pressed={turn.rating === "up"}
                        onClick={() => void rate(turn.id, "up")}
                      >
                        <ThumbsUp size={17} aria-hidden="true" />
                      </button>
                      <button
                        disabled={busy}
                        aria-label="No"
                        title="Not helpful"
                        aria-pressed={turn.rating === "down"}
                        onClick={() => void rate(turn.id, "down")}
                      >
                        <ThumbsDown size={17} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="rd-icon-action"
                        aria-label={
                          speaking === turn.id ? "Stop reading" : "Read aloud"
                        }
                        title={
                          speaking === turn.id ? "Stop reading" : "Read aloud"
                        }
                        disabled={!("speechSynthesis" in window)}
                        onClick={() => readAnswer(turn)}
                      >
                        {speaking === turn.id ? (
                          <Square size={17} aria-hidden="true" />
                        ) : (
                          <Volume2 size={17} aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        className="rd-icon-action"
                        aria-label="Share answer"
                        title="Share answer"
                        onClick={() => void shareAnswer(turn)}
                      >
                        <Share2 size={17} aria-hidden="true" />
                      </button>
                      <details
                        className="rd-chat-menu rd-answer-menu"
                        onBlur={(event) => {
                          if (
                            !event.currentTarget.contains(event.relatedTarget)
                          )
                            event.currentTarget.open = false;
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.currentTarget.open = false;
                            event.currentTarget
                              .querySelector("summary")
                              ?.focus();
                          }
                        }}
                      >
                        <summary
                          aria-label="Answer actions"
                          title="Answer actions"
                        >
                          <Ellipsis size={19} aria-hidden="true" />
                        </summary>
                        <div
                          className="rd-chat-menu-panel"
                          onClick={(event) => {
                            const menu = event.currentTarget.closest("details");
                            if (menu) menu.open = false;
                          }}
                        >
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void branch(turn)}
                          >
                            <GitBranch size={17} aria-hidden="true" /> Branch in
                            new chat
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void regenerate(turn)}
                          >
                            <RotateCw size={17} aria-hidden="true" /> Retry
                          </button>
                          <a
                            href={
                              "https://www.google.com/search?q=" +
                              encodeURIComponent(turn.text)
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Globe size={17} aria-hidden="true" /> Search the
                            web
                          </a>
                        </div>
                      </details>
                    </div>
                  </article>
                ))}
              </div>
            </div>
            <div className="rd-composer-dock">
              {awayFromBottom && (
                <button
                  type="button"
                  className="rd-outline rd-jump"
                  aria-label="Jump to latest message"
                  title="Jump to latest message"
                  onClick={() => {
                    if (thread.current)
                      thread.current.scrollTop = thread.current.scrollHeight;
                  }}
                >
                  <ArrowDown size={20} aria-hidden="true" />
                </button>
              )}
              <form
                className="rd-composer"
                data-has-draft={Boolean(draft)}
                onSubmit={send}
                aria-busy={busy}
              >
                <label className="rd-sr-only" htmlFor="reader-question">
                  {hi
                    ? "आपका प्रश्न"
                    : turns.length
                      ? "Ask a follow-up"
                      : "Your question"}
                </label>
                <textarea
                  id="reader-question"
                  onPointerDown={(event) => {
                    event.currentTarget.dataset.pointerFocus = "";
                  }}
                  onBlur={(event) => {
                    delete event.currentTarget.dataset.pointerFocus;
                  }}
                  ref={textarea}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={2000}
                  rows={1}
                  onKeyDown={(event) => {
                    if (
                      event.key !== "Enter" ||
                      event.shiftKey ||
                      event.nativeEvent.isComposing ||
                      event.keyCode === 229 ||
                      !matchMedia("(pointer: fine)").matches
                    )
                      return;
                    event.preventDefault();
                    if (!busy && draft.trim())
                      event.currentTarget.form?.requestSubmit();
                  }}
                  placeholder={
                    language === "hi" ? "अपना प्रश्न लिखें…" : "Ask Atharv Mitra…"
                  }
                  readOnly={busy || detailBusy || Boolean(detailError)}
                  required
                />
                <div className="rd-composer-foot">
                  <div className="rd-composer-tools">
                    <button
                      type="button"
                      className="rd-icon-action rd-composer-image"
                      aria-label={hi ? "चित्र" : "Image"}
                      title={hi ? "चित्र" : "Add an image"}
                      onClick={() => openMedia("image")}
                    >
                      <Plus size={22} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="rd-icon-action rd-composer-voice"
                      aria-label={hi ? "आवाज़" : "Voice"}
                      title={hi ? "आवाज़" : "Voice"}
                      onClick={() => openMedia("voice")}
                    >
                      <Mic size={21} aria-hidden="true" />
                    </button>
                  </div>
                  {draft.length >= 1800 && (
                    <small className="rd-composer-count">
                      {draft.length.toLocaleString()} / 2,000
                    </small>
                  )}
                  <button
                    className="rd-primary rd-composer-send"
                    aria-label={
                      busy ? (hi ? "भेज रहे हैं…" : "Sending…") : hi ? "भेजें" : "Send"
                    }
                    disabled={
                      busy ||
                      detailBusy ||
                      Boolean(detailError) ||
                      !draft.trim()
                    }
                  >
                    <ArrowUp size={20} aria-hidden="true" />
                  </button>
                </div>
              </form>
              {busy && (
                <p className="rd-sr-only" role="status">
                  Working on your request…
                </p>
              )}
              <p className="rd-education">
                {hi
                  ? "शैक्षिक जानकारी। चिकित्सा सलाह के लिए चिकित्सक से संपर्क करें।"
                  : "Educational information. For medical advice, consult a qualified clinician."}
              </p>
            </div>
          </>
        )}
        <div className="rd-copy-notice" role="status" aria-atomic="true">
          {copyNotice && (
            <span>
              <Check size={16} aria-hidden="true" />
              {copyNotice.message}
            </span>
          )}
        </div>
        <p className="rd-status" role="status">
          {receipt}
        </p>
        {error && <p role="alert">{error}</p>}
      </div>
      <dialog
        ref={editDialog}
        className="rd-edit-dialog"
        aria-labelledby="rd-edit-message-title"
        aria-describedby="rd-edit-message-note"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => {
          setPromptEdit(undefined);
          setEditError("");
        }}
      >
        {promptEdit && editTurn && (
          <form
            className="rd-edit-message"
            onSubmit={(event) => void savePrompt(event, editTurn)}
            aria-busy={busy}
          >
            <header className="rd-edit-message-header">
              <button
                type="button"
                className="rd-outline rd-icon-action"
                aria-label="Close editor"
                title="Close editor"
                disabled={busy}
                onClick={() => editDialog.current?.close()}
              >
                <X size={21} aria-hidden="true" />
              </button>
              <h3 id="rd-edit-message-title">Edit message</h3>
            </header>
            <p id="rd-edit-message-note">
              <Info size={20} aria-hidden="true" />
              <span>
                Saving regenerates the answer to this message. Later messages
                stay in the chat.
              </span>
            </p>
            <div className="rd-edit-message-composer">
              <label className="rd-sr-only" htmlFor="reader-edit-prompt">
                Edit prompt
              </label>
              <textarea
                id="reader-edit-prompt"
                autoFocus
                maxLength={2000}
                rows={3}
                value={promptEdit.text}
                readOnly={busy}
                onChange={(event) =>
                  setPromptEdit({ ...promptEdit, text: event.target.value })
                }
              />
              {editError && <p role="alert">{editError}</p>}
              <div className="rd-edit-message-actions">
                <button
                  type="button"
                  className="rd-text-button"
                  disabled={busy}
                  onClick={() => editDialog.current?.close()}
                >
                  Cancel edit
                </button>
                <button
                  className="rd-primary rd-icon-action"
                  aria-label={busy ? "Updating" : "Save and regenerate"}
                  title="Save and regenerate"
                  disabled={
                    busy ||
                    !promptEdit.text.trim() ||
                    promptEdit.text.trim() === editTurn.text
                  }
                >
                  <ArrowUp size={21} aria-hidden="true" />
                </button>
              </div>
            </div>
          </form>
        )}
      </dialog>
      <dialog
        ref={deleteDialog}
        aria-labelledby="rd-delete-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => {
          setDeleting(undefined);
          setDeleteError("");
        }}
      >
        <h3 id="rd-delete-title">Delete this conversation?</h3>
        {deleteError && <p role="alert">{deleteError}</p>}
        <p>“{deleting?.title}” and its messages will be permanently removed.</p>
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
  );
}
