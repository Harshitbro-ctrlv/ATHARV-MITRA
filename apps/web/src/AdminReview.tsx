import { useEffect, useState } from "react";
import { admin, type ReviewPage } from "@atharv/contracts";
import { apiBase } from "./api";

export default function AdminReview({
  id,
  token,
  onApproved,
}: {
  id: string;
  token: string;
  onApproved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [record, setRecord] = useState<ReviewPage>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setRecord(undefined);
    setError("");
    admin
      .review(apiBase, token, id, offset)
      .then((value) => {
        if (active) setRecord(value);
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : "Review unavailable",
          );
      });
    return () => {
      active = false;
    };
  }, [open, id, token, offset]);
  async function approve() {
    if (!record) return;
    setBusy(true);
    try {
      await admin.approvePage(apiBase, token, id, record.page);
      onApproved();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to approve page",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        type="button"
        className="adm-button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setOffset(0);
        }}
      >
        {open ? "Close page review" : "Review extracted text"}
      </button>
      {open &&
        (record ? (
          <>
            <h4>Verify PDF page {record.page} against the original</h4>
            {typeof record.ocrConfidence === "number" && (
              <p>
                Mean OCR word confidence {Math.round(record.ocrConfidence)}%
              </p>
            )}
            {record.chunks.map((chunk, i) => (
              <p key={offset + i}>{chunk}</p>
            ))}
            {record.chunks.length === 0 && (
              <p>
                This page has no extracted text. Import a corrected PDF under a
                new edition ID.
              </p>
            )}
            <div className="adm-actions">
              {offset > 0 && (
                <button
                  type="button"
                  className="adm-button"
                  onClick={() => setOffset(offset - 10)}
                >
                  Previous passages
                </button>
              )}
              {record.more && (
                <button
                  type="button"
                  className="adm-button"
                  onClick={() => setOffset(offset + 10)}
                >
                  Next passages
                </button>
              )}
              {!record.more && record.chunks.length > 0 && (
                <button
                  type="button"
                  className="adm-button"
                  disabled={busy}
                  onClick={() => void approve()}
                >
                  Approve verified page
                </button>
              )}
            </div>
          </>
        ) : (
          !error && <p role="status">Loading page…</p>
        ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
