import type { IncomingMessage, ServerResponse } from "node:http";
import { startRuntime } from "./runtime";
let runtime: ReturnType<typeof startRuntime> | undefined;
export async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://internal");
  const route = url.searchParams.get("__atharvPath");
  if (route !== null) {
    url.pathname = "/api/v1/" + route;
    url.searchParams.delete("__atharvPath");
    req.url = url.pathname + url.search;
  }
  try {
    runtime ??= startRuntime().catch((error) => {
      runtime = undefined;
      throw error;
    });
    const { app } = await runtime;
    app(req, res);
  } catch {
    res.writeHead(503, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(
      JSON.stringify({
        success: false,
        error: {
          code: "SERVICE_UNAVAILABLE",
          message:
            "The knowledge service could not start. Check its database and configuration.",
        },
      }),
    );
  }
}
