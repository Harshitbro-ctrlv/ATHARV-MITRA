import { useEffect, useRef, useState, type FormEvent } from "react";
import { accountRequest, emptyResultSchema } from "@atharv/contracts";
import { apiBase } from "./api";
import { readerError } from "./readerSession";
export default function Recovery() {
  const ref = useRef<HTMLDialogElement>(null);
  const [token, setToken] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  useEffect(() => {
    const open = () => {
      const h = location.hash;
      if (h !== "#recover" && !h.startsWith("#reset=")) return;
      setToken(h.startsWith("#reset=") ? h.slice(7) : "");
      setMessage("");
      setDone(false);
      history.replaceState(null, "", "#reader");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      if (!ref.current?.open) ref.current?.showModal();
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await accountRequest(
        apiBase,
        token ? "/auth/reset-password" : "/auth/forgot-password",
        "POST",
        emptyResultSchema,
        token
          ? { token, password: data.get("password") }
          : { email: data.get("email") },
      );
      setDone(true);
      setMessage(
        token
          ? "Password updated. Sign in with your new password."
          : "If that account exists, check its inbox for a reset link.",
      );
    } catch (error) {
      setMessage(
        readerError(error, "Couldn’t reach the recovery service. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog ref={ref} aria-labelledby="recovery-title">
      <div className="dialogHead">
        <h2 id="recovery-title">Password recovery</h2>
        <button
          aria-label="Close password recovery"
          onClick={() => ref.current?.close()}
        >
          ×
        </button>
      </div>
      {!done && (
        <form onSubmit={submit} className="recoveryForm">
          {token ? (
            <label>
              New password
              <input
                type="password"
                name="password"
                minLength={12}
                maxLength={72}
                autoComplete="new-password"
                required
              />
            </label>
          ) : (
            <label>
              Email address
              <input name="email" type="email" autoComplete="email" required />
            </label>
          )}
          <button className="gold" disabled={busy}>
            {token ? "Save password" : "Send reset link"}
          </button>
        </form>
      )}
      <p role="status">{message}</p>
    </dialog>
  );
}
