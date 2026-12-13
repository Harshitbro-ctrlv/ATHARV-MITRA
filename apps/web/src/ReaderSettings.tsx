import StatusNotice from "./StatusNotice";
import { useRef, useState, type FormEvent } from "react";
import {
  accountRequest,
  emptyResultSchema,
  userProfileSchema,
} from "@atharv/contracts";
import { apiBase } from "./api";
import {
  readerError,
  type ReaderProfile,
  type WithSession,
} from "./readerSession";

type Props = {
  profile: ReaderProfile;
  run: WithSession;
  onSave: (profile: ReaderProfile) => void;
  onDelete: () => void;
};
export default function ReaderSettings({
  profile,
  run,
  onSave,
  onDelete,
}: Props) {
  const [name, setName] = useState(profile.name);
  const [language, setLanguage] = useState(profile.preferredLanguage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [deletionError, setDeletionError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const updated = await run((token) =>
        accountRequest(
          apiBase,
          "/users/me",
          "PATCH",
          userProfileSchema,
          { name: name.trim(), preferredLanguage: language },
          token,
        ),
      );
      onSave(updated);
      setName(updated.name);
      setSaved("Reader settings saved.");
    } catch (e) {
      setError(readerError(e, "Couldn’t save your settings. Try again."));
    } finally {
      setBusy(false);
    }
  }
  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    setBusy(true);
    setDeletionError("");
    try {
      await run((token) =>
        accountRequest(
          apiBase,
          "/users/me",
          "DELETE",
          emptyResultSchema,
          { password },
          token,
        ),
      );
      dialog.current?.close();
      onDelete();
    } catch (e) {
      setDeletionError(
        readerError(e, "Couldn’t request account deletion. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2>Reader settings</h2>
      <form className="rd-stack" onSubmit={save}>
        <label>
          Display name
          <input
            autoComplete="name"
            maxLength={100}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved("");
            }}
            required
          />
        </label>
        <label>
          Answer language
          <select
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value === "hi" ? "hi" : "en");
              setSaved("");
            }}
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
          </select>
        </label>
        <button className="rd-primary" disabled={busy || !name.trim()}>
          Save changes
        </button>
      </form>
      <StatusNotice message={saved} />
      {error && <p role="alert">{error}</p>}
      <div className="rd-profile-details">
        <h3>Account</h3>
        <p>{profile.email}</p>
        <button
          className="rd-text-button"
          disabled={busy}
          onClick={() => {
            setDeletionError("");
            dialog.current?.showModal();
          }}
        >
          Request account deletion
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="rd-account-delete"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => dialog.current?.querySelector("form")?.reset()}
      >
        <h3 id="rd-account-delete">Request account deletion?</h3>
        <p>Enter your password to confirm the request for {profile.email}.</p>
        <form className="rd-stack" onSubmit={remove}>
          <label>
            Current password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          {deletionError && <p role="alert">{deletionError}</p>}
          <div className="rd-actions">
            <button
              type="button"
              className="rd-outline"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button className="rd-primary" disabled={busy}>
              Confirm deletion request
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
