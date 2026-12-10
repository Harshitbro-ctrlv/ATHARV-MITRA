import { apiBase } from "./api";
import { useState, type FormEvent } from "react";
import { searchPassages, type LibraryPassage } from "@atharv/contracts";
export default function LibrarySearch({ token }: { token: string }) {
  const [hits, setHits] = useState<LibraryPassage[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get("query")).trim();
    if (!q) return;
    setBusy(true);
    setHits([]);
    setMessage("Searching…");
    try {
      const matches = await searchPassages(apiBase, q, token);
      setHits(matches);
      setMessage(
        matches.length
          ? "Matching passages"
          : "No matching passages in published editions.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Search unavailable");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <form onSubmit={search}>
        <label>
          Search source passages
          <input name="query" type="search" maxLength={160} required />
        </label>
        <button disabled={busy}>Search</button>
      </form>
      <p role="status">{message}</p>
      {hits.map((hit) => (
        <article key={hit.id}>
          <h3>
            {hit.title} · PDF page {hit.page}
          </h3>
          <p>{hit.text}</p>
        </article>
      ))}
    </div>
  );
}
