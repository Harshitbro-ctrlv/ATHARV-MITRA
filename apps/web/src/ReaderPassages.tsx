import StatusNotice from "./StatusNotice";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  accountRequest,
  emptyResultSchema,
  libraryPassageSchema,
  type LibraryPassage,
} from "@atharv/contracts";
import { apiBase } from "./api";
import { readerError, type WithSession } from "./readerSession";

export function useBookmarks(run: WithSession) {
  const [passages, setPassages] = useState<LibraryPassage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string[]>([]);
  const inflight = useRef(new Set<string>());
  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const items = await run((token) =>
        accountRequest(
          apiBase,
          "/library/bookmarks",
          "GET",
          libraryPassageSchema.array(),
          undefined,
          token,
        ),
      );
      setPassages(items);
      setLoaded(true);
    } catch (e) {
      setError(readerError(e, "Couldn’t load your bookmarks. Try again."));
    } finally {
      setLoading(false);
    }
  }, [run]);
  useEffect(() => {
    void reload();
  }, [reload]);
  async function toggle(passage: LibraryPassage) {
    if (!loaded || inflight.current.has(passage.id)) return;
    inflight.current.add(passage.id);
    setPending([...inflight.current]);
    setError("");
    const saved = passages.some((item) => item.id === passage.id);
    try {
      await run((token) =>
        saved
          ? accountRequest(
              apiBase,
              "/library/bookmarks/" + encodeURIComponent(passage.id),
              "DELETE",
              emptyResultSchema,
              undefined,
              token,
            )
          : accountRequest(
              apiBase,
              "/library/bookmarks",
              "POST",
              emptyResultSchema,
              { passageId: passage.id },
              token,
            ),
      );
      setPassages((current) =>
        saved
          ? current.filter((item) => item.id !== passage.id)
          : [passage, ...current],
      );
    } catch (e) {
      setError(readerError(e, "Couldn’t update this bookmark. Try again."));
    } finally {
      inflight.current.delete(passage.id);
      setPending([...inflight.current]);
    }
  }
  return { passages, pending, loading, loaded, error, reload, toggle };
}
export type Bookmarks = ReturnType<typeof useBookmarks>;

export function Passage({
  passage,
  bookmarks,
}: {
  passage: LibraryPassage;
  bookmarks: Bookmarks;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const saved = bookmarks.passages.some((item) => item.id === passage.id);
  const location = passage.section ?? `PDF page ${passage.page}`;
  return (
    <article className="rd-passage">
      <div className="rd-passage-heading">
        <strong>{passage.title}</strong>
        <span>{location}</span>
      </div>
      <p lang={passage.language}>{passage.text}</p>
      <button
        className="rd-text-button"
        type="button"
        onClick={() => {
          setCopyStatus("");
          dialog.current?.showModal();
        }}
      >
        View passage
      </button>
      {passage.webUrl && (
        <a
          className="rd-text-button"
          href={passage.webUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open online source ↗
        </a>
      )}
      {!passage.section && !passage.webUrl && (
        <button
          className="rd-text-button"
          type="button"
          aria-pressed={saved}
          disabled={!bookmarks.loaded || bookmarks.pending.includes(passage.id)}
          onClick={() => void bookmarks.toggle(passage)}
        >
          {saved ? "Remove bookmark" : "Bookmark passage"}
        </button>
      )}
      <dialog
        ref={dialog}
        className="rd-source-dialog"
        aria-label={passage.title}
      >
        <div className="rd-title-row">
          <strong>{passage.title}</strong>
          <button
            className="rd-outline"
            type="button"
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
        </div>
        <p className="rd-intro">
          {location} · {passage.language}
        </p>
        <blockquote lang={passage.language}>{passage.text}</blockquote>
        {passage.webUrl && (
          <p>
            <a href={passage.webUrl} target="_blank" rel="noopener noreferrer">
              Open original source ↗
            </a>
            {passage.sourceLicense === "CC BY-SA 4.0" && (
              <>
                {" "}
                ·{" "}
                <a
                  href="https://creativecommons.org/licenses/by-sa/4.0/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  CC BY-SA 4.0
                </a>
              </>
            )}
          </p>
        )}
        <button
          className="rd-outline"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(passage.text);
              setCopyStatus("Passage copied.");
            } catch {
              setCopyStatus("Select the passage text to copy it.");
            }
          }}
        >
          Copy passage
        </button>
        <StatusNotice
          message={copyStatus === "Passage copied." ? copyStatus : ""}
        />
        {copyStatus && copyStatus !== "Passage copied." && (
          <p role="status">{copyStatus}</p>
        )}
      </dialog>
    </article>
  );
}
