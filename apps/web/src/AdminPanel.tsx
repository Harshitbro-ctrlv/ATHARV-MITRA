import { useEffect, useState, type FormEvent } from "react";
import {
  admin,
  maxPdfBytes,
  type AdminDashboard,
  type AdminDocument,
} from "@atharv/contracts";
import { apiBase } from "./api";
import "./admin.css";
import AdminReview from "./AdminReview";

type Tab = "documents" | "users" | "feedback";
type Pages = {
  [T in Tab]: Awaited<ReturnType<(typeof admin)[T]>>;
};
const date = (value: string) => new Date(value).toLocaleDateString();
const failure = (error: unknown) =>
  error instanceof Error ? error.message : "Administration service unavailable";

function PdfForm({
  busy,
  submit,
}: {
  busy: boolean;
  submit: (form: HTMLFormElement) => void;
}) {
  return (
    <details className="adm-import">
      <summary>Import an approved PDF</summary>
      <form
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          submit(event.currentTarget);
        }}
      >
        <label>
          Edition ID
          <input
            name="id"
            required
            maxLength={96}
            pattern="[A-Za-z0-9][A-Za-z0-9._\-]*"
            placeholder="e.g. research-edition-2025"
          />
        </label>
        <label>
          Title
          <input name="title" required maxLength={180} />
        </label>
        <label>
          Source language
          <input
            name="language"
            required
            maxLength={16}
            placeholder="e.g. sa, hi, en"
          />
        </label>
        <label className="adm-wide">
          License or reuse permission
          <input
            name="rights"
            required
            maxLength={300}
            placeholder="License name or written permission reference"
          />
        </label>
        <label className="adm-wide">
          PDF file · up to 32 MiB
          <input
            name="file"
            type="file"
            accept="application/pdf,.pdf"
            required
          />
        </label>
        <label className="adm-check adm-wide">
          <input name="approved" type="checkbox" required />I have verified
          permission to index this edition and show excerpts to readers.
        </label>
        <button type="submit" className="adm-button" disabled={busy}>
          Import PDF
        </button>
      </form>
    </details>
  );
}
export default function AdminPanel({ token }: { token: string }) {
  const [tab, setTab] = useState<Tab>("documents");
  const [pages, setPages] = useState<Partial<Pages>>({});
  const [dashboard, setDashboard] = useState<AdminDashboard>();
  const [cursor, setCursor] = useState<string[]>([""]);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [serviceError, setServiceError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState("");
  const after = cursor[cursor.length - 1];
  useEffect(() => {
    let active = true;
    setDashboard(undefined);
    admin
      .dashboard(apiBase, token)
      .then((result) => {
        if (active) setDashboard(result);
      })
      .catch((reason) => {
        if (active) setServiceError(failure(reason));
      });
    return () => {
      active = false;
    };
  }, [token, refresh]);
  useEffect(() => {
    let active = true;
    setPages({});
    setLoading(true);
    setServiceError("");
    admin[tab](apiBase, token, after || undefined)
      .then((result) => {
        if (active) setPages({ [tab]: result });
      })
      .catch((reason) => {
        if (active) setServiceError(failure(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, tab, after, refresh]);
  async function mutate(action: () => Promise<string>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setNotice(await action());
    } catch (reason) {
      setError(failure(reason));
    } finally {
      setBusy(false);
      setConfirmId("");
      setRefresh((value) => value + 1);
    }
  }
  async function upload(form: HTMLFormElement) {
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0 || file.size > maxPdfBytes) {
      setError("Choose a PDF up to 32 MiB.");
      return;
    }
    await mutate(async () => {
      const result = await admin.import(
        apiBase,
        token,
        {
          id: String(data.get("id")).trim(),
          title: String(data.get("title")).trim(),
          language: String(data.get("language")).trim(),
          rights: String(data.get("rights")).trim(),
          approved: true,
        },
        file,
      );
      form.reset();
      return "Imported " + result.title + " · " + result.status;
    });
  }
  function remove(source: AdminDocument) {
    void mutate(async () => {
      await admin.remove(apiBase, token, source._id);
      return source.title + " has been retired from the library.";
    });
  }
  const metrics = dashboard
    ? ([
        ["Registered readers", dashboard.users],
        ["Conversations", dashboard.conversations],
        ["Questions", dashboard.turns],
        ["Helpful ratings", dashboard.helpful],
        ["Unhelpful ratings", dashboard.unhelpful],
        ["Ready editions", dashboard.readyDocuments],
        ["Stored passages", dashboard.passages],
      ] as const)
    : [];
  return (
    <section className="adm-panel" aria-label="Library administration">
      <div className="adm-title">
        <h2>Administration</h2>
        <button
          type="button"
          className="adm-button"
          disabled={busy || loading}
          onClick={() => setRefresh((value) => value + 1)}
        >
          Refresh
        </button>
      </div>
      {dashboard && (
        <>
          <dl className="adm-metrics">
            {metrics.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value.toLocaleString()}</dd>
              </div>
            ))}
          </dl>
          <p className="adm-detail">
            Text search index ·{" "}
            {dashboard.textIndex ? "Available" : "Awaiting first import"}
          </p>
        </>
      )}
      <div className="adm-tabs" aria-label="Administration views">
        {(["documents", "users", "feedback"] as const).map((item) => (
          <button
            type="button"
            key={item}
            aria-pressed={tab === item}
            disabled={busy}
            onClick={() => {
              setTab(item);
              setCursor([""]);
              setConfirmId("");
              setNotice("");
              setError("");
            }}
          >
            {
              { documents: "Editions", users: "Readers", feedback: "Feedback" }[
                item
              ]
            }
          </button>
        ))}
      </div>
      {tab === "documents" &&
        dashboard &&
        (dashboard.uploadAvailable ? (
          <PdfForm busy={busy} submit={(form) => void upload(form)} />
        ) : (
          <p>{dashboard.uploadMessage}</p>
        ))}
      {notice && <p role="status">{notice}</p>}
      {(error || serviceError) && <p role="alert">{error || serviceError}</p>}
      {loading && <p role="status">Loading {tab}…</p>}
      {pages.documents && (
        <ul className="adm-list">
          {pages.documents.items.map((source) => (
            <li key={source._id}>
              <div className="adm-title">
                <h3>{source.title}</h3>
                <span className="adm-state">{source.status}</span>
              </div>
              <p className="adm-detail">
                {source._id} · {source.language}
                {typeof source.pages === "number" &&
                  " · " + source.pages + " PDF pages"}
              </p>
              <p>{source.rights || "Reuse basis unrecorded"}</p>
              {(source.status === "processing" || source.status === "failed") &&
                source.processedPages !== undefined && (
                  <p>
                    Processed {source.processedPages} of{" "}
                    {source.pages ?? "unknown"} pages.
                  </p>
                )}
              {source.reviewCount > 0 && (
                <p>{source.reviewCount} pages require review.</p>
              )}
              {source.status === "review" && (
                <AdminReview
                  id={source._id}
                  token={token}
                  onApproved={() => {
                    setNotice("Verified page approved.");
                    setRefresh((v) => v + 1);
                  }}
                />
              )}
              {source.status === "ready" && (
                <p className="adm-detail">
                  Semantic index ·{" "}
                  {source.indexedAt
                    ? "Built " + date(source.indexedAt)
                    : "Pending"}
                </p>
              )}
              <div className="adm-actions">
                {source.status === "ready" && dashboard?.semanticAvailable && (
                  <button
                    type="button"
                    className="adm-button"
                    disabled={busy}
                    onClick={() =>
                      void mutate(async () => {
                        await admin.process(apiBase, token, source._id);
                        return "Semantic index updated for " + source.title;
                      })
                    }
                  >
                    Build semantic index
                  </button>
                )}
                {confirmId === source._id ? (
                  <>
                    <span>
                      {source.status === "retired"
                        ? "Retry passage and vector cleanup?"
                        : "Retire this edition and remove its indexed passages?"}
                    </span>
                    <button
                      className="adm-button"
                      disabled={busy}
                      type="button"
                      onClick={() => remove(source)}
                    >
                      Confirm
                    </button>
                    <button
                      className="adm-button"
                      disabled={busy}
                      type="button"
                      onClick={() => setConfirmId("")}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="adm-button"
                    disabled={busy}
                    onClick={() => setConfirmId(source._id)}
                  >
                    {source.status === "retired"
                      ? "Retry cleanup"
                      : "Retire edition"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {pages.users && (
        <ul className="adm-list">
          {pages.users.items.map((person) => (
            <li key={person._id}>
              <div className="adm-title">
                <h3>{person.name}</h3>
                <span className="adm-state">{person.role}</span>
              </div>
              <p>{person.email}</p>
              <p className="adm-detail">Joined {date(person.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
      {pages.feedback && (
        <ul className="adm-list">
          {pages.feedback.items.map((item) => (
            <li key={item.turnId}>
              <div className="adm-title">
                <h3>{item.rating === "up" ? "Helpful" : "Unhelpful"}</h3>
                <time dateTime={item.createdAt}>{date(item.createdAt)}</time>
              </div>
              {item.feedbackText && <p>{item.feedbackText}</p>}
              <p className="adm-detail">Message {item.turnId}</p>
            </li>
          ))}
        </ul>
      )}
      {pages[tab]?.items.length === 0 && (
        <p>
          {
            {
              documents: "No editions have been imported.",
              users: "No reader accounts found.",
              feedback: "No reader feedback yet.",
            }[tab]
          }
        </p>
      )}
      {(cursor.length > 1 || pages[tab]?.next) && (
        <div className="adm-actions">
          <button
            type="button"
            className="adm-button"
            disabled={busy || loading || cursor.length === 1}
            onClick={() => setCursor((value) => value.slice(0, -1))}
          >
            Previous page
          </button>
          <button
            type="button"
            className="adm-button"
            disabled={busy || loading || !pages[tab]?.next}
            onClick={() => setCursor((value) => [...value, pages[tab]!.next!])}
          >
            Next page
          </button>
        </div>
      )}
    </section>
  );
}
