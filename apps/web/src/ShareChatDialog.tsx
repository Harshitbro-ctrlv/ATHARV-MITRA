import StatusNotice from "./StatusNotice";
import { useEffect, useRef, useState } from "react";
import { Copy, Link2, Share2, X } from "lucide-react";
import {
  accountRequest,
  emptyResultSchema,
  shareLinkSchema,
  type ConversationSummary,
} from "@atharv/contracts";
import { apiBase } from "./api";
import { readerError, type WithSession } from "./readerSession";

type ShareLink = { token: string; expiresAt: string };
export default function ShareChatDialog({
  chat,
  run,
  onClose,
}: {
  chat: ConversationSummary;
  run: WithSession;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [link, setLink] = useState<ShareLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const endpoint = "/conversations/" + encodeURIComponent(chat.id) + "/share";
  const url = link
    ? location.origin + location.pathname + "#shared/" + link.token
    : "";
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    run((token) =>
      accountRequest(
        apiBase,
        endpoint,
        "GET",
        shareLinkSchema.nullable(),
        undefined,
        token,
      ),
    )
      .then((result) => {
        if (active) setLink(result);
      })
      .catch((error) => {
        if (active)
          setError(readerError(error, "Could not load sharing settings."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [endpoint, run]);
  async function changeLink(method: "POST" | "DELETE") {
    if (busy || loading) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      if (method === "POST")
        setLink(
          await run((token) =>
            accountRequest(
              apiBase,
              endpoint,
              "POST",
              shareLinkSchema,
              {},
              token,
            ),
          ),
        );
      else {
        await run((token) =>
          accountRequest(
            apiBase,
            endpoint,
            "DELETE",
            emptyResultSchema,
            undefined,
            token,
          ),
        );
        setLink(null);
        setNotice("Link revoked.");
      }
    } catch (error) {
      setError(
        readerError(error, "Could not update the share link. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function sendLink(native: boolean) {
    setError("");
    setNotice("");
    try {
      if (
        native &&
        navigator.share &&
        (!navigator.canShare || navigator.canShare({ url }))
      ) {
        await navigator.share({ title: chat.title, url });
      } else {
        await navigator.clipboard.writeText(url);
        setNotice("Link copied.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setError("Could not share automatically. Select and copy the link.");
    }
  }
  return (
    <dialog
      ref={dialog}
      className="rd-share-dialog"
      aria-labelledby="rd-share-title"
      onClose={onClose}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <div className="rd-title-row">
        <h3 id="rd-share-title">Share conversation</h3>
        <button
          className="rd-icon-action"
          type="button"
          aria-label="Close sharing"
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <strong>{chat.title}</strong>
      <p>
        Anyone with the link can read this snapshot for 30 days. Later messages
        stay private. A recipient can continue in their own account.
      </p>
      {loading ? (
        <p role="status">Checking sharing settings…</p>
      ) : link ? (
        <>
          <label>
            Share link
            <input
              value={url}
              readOnly
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          <small>Expires {new Date(link.expiresAt).toLocaleDateString()}</small>
          <div className="rd-actions">
            <button
              className="rd-primary"
              type="button"
              disabled={busy}
              onClick={() => void sendLink(false)}
            >
              <Copy size={17} aria-hidden="true" /> Copy link
            </button>
            {typeof navigator.share === "function" && (
              <button
                className="rd-outline"
                type="button"
                disabled={busy}
                onClick={() => void sendLink(true)}
              >
                <Share2 size={17} aria-hidden="true" /> Share via…
              </button>
            )}
            <button
              className="rd-text-button"
              type="button"
              disabled={busy}
              onClick={() => void changeLink("DELETE")}
            >
              Revoke link
            </button>
          </div>
        </>
      ) : (
        <button
          className="rd-primary"
          type="button"
          disabled={busy}
          onClick={() => void changeLink("POST")}
        >
          <Link2 size={17} aria-hidden="true" />{" "}
          {busy ? "Creating link…" : "Create share link"}
        </button>
      )}
      <StatusNotice message={notice} />
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
