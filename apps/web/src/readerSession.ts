import { useCallback, useEffect, useRef, useState } from "react";
import { accounts, ApiError } from "@atharv/contracts";
import { apiBase } from "./api";

export type ReaderProfile = Awaited<ReturnType<typeof accounts.profile>>;
export type WithSession = <T>(
  operation: (token: string) => Promise<T>,
) => Promise<T>;
export function readerError(error: unknown, fallback: string) {
  if (error instanceof ApiError) return error.message;
  return fallback;
}

// A rotating refresh cookie can be consumed by only one request at a time.
let refreshing: ReturnType<typeof accounts.refresh> | undefined;
function renew() {
  refreshing ??= accounts.refresh(apiBase).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

// Bind refreshed credentials to the session already open in this tab.
function sessionIdentity(token: string) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { sub, sid } = JSON.parse(atob(payload));
    if (typeof sub === "string" && typeof sid === "string")
      return JSON.stringify([sub, sid]);
  } catch {
    return undefined;
  }
}

export function useReaderSession() {
  const [profile, setProfile] = useState<ReaderProfile>();
  const [token, setToken] = useState("");
  const latestToken = useRef("");
  const sessionGeneration = useRef(0);
  const [restoring, setRestoring] = useState(true);
  const [notice, setNotice] = useState("");
  const updateToken = useCallback((next: string) => {
    latestToken.current = next;
    setToken(next);
  }, []);
  const remember = useCallback(
    (next: string) => {
      sessionGeneration.current += 1;
      updateToken(next);
    },
    [updateToken],
  );
  const forget = useCallback(() => {
    remember("");
    setProfile(undefined);
  }, [remember]);
  useEffect(() => {
    let active = true;
    renew()
      .then(async (session) => {
        const user = await accounts.profile(apiBase, session.accessToken);
        if (active) {
          remember(session.accessToken);
          setProfile(user);
        }
      })
      .catch((error) => {
        if (active && !(error instanceof ApiError && error.status === 401)) {
          setNotice(
            "Couldn’t reconnect to the reader service. Try signing in.",
          );
        }
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => {
      active = false;
    };
  }, [remember]);
  const refresh = useCallback(
    async (previous: string, generation: number) => {
      if (sessionGeneration.current !== generation)
        throw new Error("Account changed.");
      if (latestToken.current !== previous) return latestToken.current;
      try {
        const next = await renew();
        if (sessionGeneration.current !== generation)
          throw new Error("Account changed.");
        const identity = sessionIdentity(previous);
        if (
          previous !== next.accessToken &&
          (!identity || identity !== sessionIdentity(next.accessToken))
        ) {
          forget();
          setNotice(
            "The account changed in another tab. Sign in again to continue.",
          );
          throw new Error("Account changed.");
        }
        if (latestToken.current === previous) updateToken(next.accessToken);
        return latestToken.current;
      } catch (e) {
        if (
          sessionGeneration.current === generation &&
          latestToken.current === previous &&
          e instanceof ApiError &&
          e.status === 401
        ) {
          forget();
          setNotice("Your session has expired. Sign in to continue.");
        }
        throw e;
      }
    },
    [forget, updateToken],
  );
  const withSession: WithSession = useCallback(
    async (operation) => {
      const previous = latestToken.current;
      const generation = sessionGeneration.current;
      try {
        return await operation(previous);
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 401)) throw error;
        const next = await refresh(previous, generation);
        if (sessionGeneration.current !== generation) throw error;
        return operation(next);
      }
    },
    [refresh],
  );
  useEffect(() => {
    if (!token) return;
    const timer = window.setInterval(
      () => {
        void refresh(token, sessionGeneration.current).catch(() => {});
      },
      8 * 60 * 1000,
    );
    return () => window.clearInterval(timer);
  }, [refresh, token]);
  return {
    profile,
    setProfile,
    token,
    remember,
    forget,
    restoring,
    withSession,
    notice,
    setNotice,
  };
}
