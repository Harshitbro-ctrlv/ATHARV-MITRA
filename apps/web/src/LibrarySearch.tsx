import { useState, type FormEvent } from "react";
import { searchPassages, type LibraryPassage } from "@atharv/contracts";
import { apiBase } from "./api";
import { Passage, type Bookmarks } from "./ReaderPassages";
import { readerError, type WithSession } from "./readerSession";

export default function LibrarySearch({
  run,
  bookmarks,
}: {
  run: WithSession;
  bookmarks: Bookmarks;
}) {
  const [hits, setHits] = useState<LibraryPassage[]>([]);
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function search(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q || busy) return;
    setBusy(true);
    setError("");
    setSearched("");
    setHits([]);
    try {
      setHits(await run((token) => searchPassages(apiBase, q, token)));
      setSearched(q);
    } catch (e) {
      setError(readerError(e, "Couldn’t search the library. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2>Search the library</h2>
      <p className="rd-intro">
        Find passages in published editions and follow each reference to its PDF
        page.
      </p>
      <form className="rd-search" onSubmit={search}>
        <label htmlFor="passage-search">Search source passages</label>
        <div>
          <input
            id="passage-search"
            type="search"
            maxLength={160}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Enter a word or phrase"
            required
          />
          <button className="rd-primary" disabled={busy || !query.trim()}>
            Search
          </button>
        </div>
      </form>
      <p role="status">
        {busy
          ? "Searching editions…"
          : searched &&
            (hits.length
              ? hits.length +
                (hits.length === 1 ? " passage" : " passages") +
                " matching “" +
                searched +
                "”"
              : "No passages matched “" +
                searched +
                "”. Try a shorter phrase or a different term.")}
      </p>
      {error && <p role="alert">{error}</p>}
      {hits.map((hit) => (
        <Passage key={hit.id} passage={hit} bookmarks={bookmarks} />
      ))}
    </>
  );
}
