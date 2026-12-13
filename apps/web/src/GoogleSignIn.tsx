import { useEffect, useRef, useState } from "react";
import {
  accountRequest,
  ApiError,
  googleChallengeSchema,
} from "@atharv/contracts";
import { apiBase } from "./api";

type GoogleIdentity = {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential: string }) => void;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: { theme: "outline"; size: "large"; text: "continue_with" },
  ): void;
};

let googleScript: Promise<GoogleIdentity> | undefined;
function loadGoogle() {
  googleScript ??= new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      const api = (
        window as Window & { google?: { accounts: { id: GoogleIdentity } } }
      ).google?.accounts.id;
      if (api) resolve(api);
      else reject(new Error("Google Identity Services did not load."));
    };
    script.onerror = () =>
      reject(new Error("Google Identity Services did not load."));
    document.head.append(script);
  }).catch((error) => {
    googleScript = undefined;
    throw error;
  });
  return googleScript;
}

export default function GoogleSignIn({
  onCredential,
  disabled,
}: {
  onCredential: (credential: string) => void;
  disabled: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const credentialHandler = useRef(onCredential);
  useEffect(() => {
    credentialHandler.current = onCredential;
  }, [onCredential]);
  useEffect(() => {
    const target = container.current;
    if (!target) return;
    let active = true;
    accountRequest(
      apiBase,
      "/auth/google/challenge",
      "POST",
      googleChallengeSchema,
      {},
    )
      .then(async ({ clientId, nonce }) => {
        if (!active) return;
        const google = await loadGoogle();
        if (!active) return;
        google.initialize({
          client_id: clientId,
          nonce,
          callback: ({ credential }) => {
            if (active) credentialHandler.current(credential);
          },
        });
        google.renderButton(target, {
          theme: "outline",
          size: "large",
          text: "continue_with",
        });
      })
      .catch((error) => {
        if (
          active &&
          !(error instanceof ApiError && [403, 404].includes(error.status))
        )
          setFailed(true);
      });
    return () => {
      active = false;
      target.replaceChildren();
    };
  }, [attempt]);
  return (
    <>
      <div ref={container} inert={disabled} />
      {failed && (
        <p role="status">
          Google sign-in could not load.{" "}
          <button
            className="rd-text-button"
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            Try again
          </button>
        </p>
      )}
    </>
  );
}
