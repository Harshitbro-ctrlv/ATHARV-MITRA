import { useEffect, useState } from "react";
import {
  accountRequest,
  conversationSummarySchema,
  sharedChatSchema,
  type ChatTurn,
} from "@atharv/contracts";
import { apiBase } from "./api";
import { readerError, type WithSession } from "./readerSession";

export default function SharedChat({
  token,
  run,
}: {
  token: string;
  run?: WithSession;
}) {
  const [chat, setChat] = useState<{ title: string; turns: ChatTurn[] }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    accountRequest(
      apiBase,
      "/shared-chats/" + encodeURIComponent(token),
      "GET",
      sharedChatSchema,
    )
      .then((data) => {
        if (active) setChat(data);
      })
      .catch(() => {
        if (active)
          setError(
            "This shared chat is unavailable. The link may have expired or been revoked.",
          );
      });
    return () => {
      active = false;
    };
  }, [token]);
  async function continueChat() {
    if (!run || busy) return;
    setBusy(true);
    setError("");
    try {
      const copy = await run((credential) =>
        accountRequest(
          apiBase,
          "/conversations/import/" + encodeURIComponent(token),
          "POST",
          conversationSummarySchema,
          {},
          credential,
        ),
      );
      location.hash = "#reader/chat/" + copy.id;
    } catch (error) {
      setError(readerError(error, "Could not continue this chat. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="shared-chat">
      <p className="shared-chat-label">Shared conversation</p>
      <h1>{chat?.title ?? "Shared chat"}</h1>
      {error && <p role="alert">{error}</p>}
      {!chat && !error && <p role="status">Loading conversation…</p>}
      {chat && (
        <>
          <p>
            This is a read-only snapshot. Continuing creates a private copy in
            your account.
          </p>
          {run ? (
            <button
              className="gold"
              type="button"
              disabled={busy}
              onClick={() => void continueChat()}
            >
              {busy ? "Creating your copy…" : "Continue in my account"}
            </button>
          ) : (
            <a className="gold" href={"#reader/shared/" + token}>
              Sign in to continue
            </a>
          )}
          <div className="shared-chat-turns">
            {chat.turns.map((turn) => (
              <article key={turn.id} lang={turn.language}>
                <h2>{turn.text}</h2>
                <p>{turn.answer}</p>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
