import { errorSchema } from "@atharv/contracts";
import { apiBase } from "./api";

function mediaError(payload: unknown, status: number) {
  const parsed = errorSchema.safeParse(payload);
  if (parsed.success) return new Error(parsed.data.error.message);
  return new Error(
    status === 401
      ? "Sign in again to continue."
      : "The service could not complete the request.",
  );
}

export async function mediaRequest(
  path: string,
  token: string,
  signal: AbortSignal,
  json?: object,
) {
  const response = await fetch(apiBase + path, {
    method: json ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      ...(json ? { "Content-Type": "application/json" } : {}),
    },
    body: json ? JSON.stringify(json) : undefined,
    signal: AbortSignal.any([signal, AbortSignal.timeout(50000)]),
    cache: "no-store",
  });
  if (!response.ok)
    throw mediaError(await response.json().catch(() => null), response.status);
  return response;
}

export function mediaUpload(
  path: string,
  token: string,
  file: Blob,
  signal: AbortSignal,
  progress: (percent: number) => void,
  context?: string,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    signal.throwIfAborted();
    xhr.open("POST", apiBase + path);
    xhr.timeout = 50000;
    xhr.responseType = "json";
    xhr.setRequestHeader("Authorization", "Bearer " + token);
    xhr.setRequestHeader("Content-Type", file.type.split(";")[0]);
    xhr.setRequestHeader("X-Media-Consent", "true");
    if (context)
      xhr.setRequestHeader("X-Media-Context", encodeURIComponent(context));
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable)
        progress(Math.round((100 * event.loaded) / event.total));
    };
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300)
        reject(mediaError(xhr.response, xhr.status));
      else resolve(xhr.response?.data);
    };
    xhr.onerror = () =>
      reject(new Error("Upload failed. Check your connection and try again."));
    xhr.ontimeout = () =>
      reject(new Error("The media request timed out. Try again."));
    xhr.onabort = () =>
      reject(new DOMException("Upload cancelled", "AbortError"));
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    xhr.send(file);
  });
}
