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
  const saved = bookmarks.passages.some((item) => item.id === passage.id);
  return (
    <article className="rd-passage">
      <div className="rd-passage-heading">
        <h4>{passage.title}</h4>
        <span>PDF page {passage.page}</span>
      </div>
      <p lang={passage.language}>{passage.text}</p>
      <button
        className="rd-text-button"
        type="button"
        aria-pressed={saved}
        disabled={!bookmarks.loaded || bookmarks.pending.includes(passage.id)}
        onClick={() => void bookmarks.toggle(passage)}
      >
        {saved ? "Remove bookmark" : "Bookmark passage"}
      </button>
    </article>
  );
}
