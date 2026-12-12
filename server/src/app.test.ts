import { once } from "node:events";
import assert from "node:assert/strict";
import test from "node:test";
import { getHealth, errorSchema } from "@atharv/contracts";
import { createApp } from "./app";
test("versioned API works through the shared client and rejects unknown routes", async (t) => {
  const server = createApp("http://localhost:5173").listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const url = "http://127.0.0.1:" + address.port + "/api/v1";
  assert.deepEqual(await getHealth(url), {
    service: "atharv-mitra",
    status: "ok",
  });
  assert.equal((await fetch(url + "/ready")).status, 503);
  const missing = await fetch(url + "/missing");
  assert.equal(missing.status, 404);
  assert.equal(errorSchema.parse(await missing.json()).error.code, "NOT_FOUND");
  await assert.rejects(getHealth(url + "/missing"), /unavailable/);
});
