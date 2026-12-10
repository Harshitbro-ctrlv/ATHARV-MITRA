import { useState, useEffect, type FormEvent } from "react";
import { accounts, registerSchema, loginSchema } from "@atharv/contracts";
import { apiBase as base } from "./api";
import LibrarySearch from "./LibrarySearch";
export default function Account() {
  const [mode, setMode] = useState<"login" | "register">("login"),
    [token, setToken] = useState(""),
    [user, setUser] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true);
  useEffect(() => {
    let mounted = true;
    accounts
      .refresh(base)
      .then((s) => {
        if (mounted) setToken(s.accessToken);
        return accounts.profile(base, s.accessToken);
      })
      .then((u) => {
        if (mounted) setUser(u.name);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setBusy(false);
      });
    return () => {
      mounted = false;
    };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget),
      email = String(data.get("email")),
      password = String(data.get("password"));
    setBusy(true);
    try {
      if (mode === "register") {
        const input = registerSchema.safeParse({
          name: data.get("name"),
          email,
          password,
        });
        if (!input.success)
          throw new Error(
            "Enter a name, valid email and a password of at least 12 characters and at most 72 bytes.",
          );
        await accounts.register(base, input.data);
      }
      const input = loginSchema.parse({ email, password });
      const session = await accounts.login(base, input);
      const profile = await accounts.profile(base, session.accessToken);
      setToken(session.accessToken);
      setUser(profile.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Account service unavailable");
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    try {
      await accounts.logout(base);
      setToken("");
      setUser("");
      setError("");
    } catch {
      setError("Sign out failed. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account">
      <h2>
        {user
          ? "Welcome, " + user
          : mode === "register"
            ? "Create an account"
            : "Reader sign in"}
      </h2>
      {user ? (
        <>
          <LibrarySearch token={token} />
          <button disabled={busy} onClick={logout}>
            Sign out
          </button>
        </>
      ) : (
        <>
          <form onSubmit={submit}>
            {mode === "register" && (
              <label>
                Name
                <input
                  name="name"
                  autoComplete="name"
                  maxLength={100}
                  required
                />
              </label>
            )}
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                required
                minLength={mode === "register" ? 12 : 1}
              />
            </label>
            <button disabled={busy}>
              {mode === "register" ? "Create account" : "Sign in"}
            </button>
          </form>
          <button
            className="link"
            disabled={busy}
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError("");
            }}
          >
            {mode === "login" ? "Create an account" : "Use existing account"}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
