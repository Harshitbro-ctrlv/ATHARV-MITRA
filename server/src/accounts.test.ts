import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApp } from "./app";
import { openDatabase } from "./auth/database";

test(
  "MongoDB registration, role protection, profile, atomic refresh and logout",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const uri = new URL(process.env.TEST_MONGODB_URI!);
    uri.pathname = "/atharv_test_" + randomUUID().replaceAll("-", "");
    const db = await openDatabase(uri.href);
    t.after(async () => {
      await db.client.db().dropDatabase();
      await db.client.close();
    });
    const server = createApp("http://localhost:5173", {
      db,
      key: randomBytes(32),
    }).listen(0, "127.0.0.1");
    t.after(
      () => new Promise<void>((resolve) => server.close(() => resolve())),
    );
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const url = "http://127.0.0.1:" + address.port + "/api/v1";
    const credentials = {
      email: "reader@example.org",
      password: "a-long-test-passphrase",
    };
    const post = (route: string, body: unknown, cookie = "") =>
      fetch(url + route, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify(body),
      });
    assert.equal(
      (
        await post("/auth/register", {
          ...credentials,
          name: "Reader",
          role: "admin",
        })
      ).status,
      400,
    );
    assert.equal(
      (await post("/auth/register", { ...credentials, name: "Reader" })).status,
      201,
    );
    assert.equal(
      (await post("/auth/register", { ...credentials, name: "Reader" })).status,
      409,
    );
    assert.equal(
      (await post("/auth/login", { ...credentials, password: "wrong" })).status,
      401,
    );
    const login = await post("/auth/login", credentials);
    assert.equal(login.status, 200);
    const headers = {
      authorization: "Bearer " + (await login.json()).data.accessToken,
    };
    const cookie = login.headers.getSetCookie()[0].split(";")[0];
    assert.equal((await fetch(url + "/library/search?q=test")).status, 401);
    assert.equal(
      (await fetch(url + "/library/search?q=", { headers })).status,
      400,
    );
    assert.deepEqual(
      (await (await fetch(url + "/library/search?q=test", { headers })).json())
        .data,
      [],
    );
    const me = await fetch(url + "/users/me", { headers });
    const user = (await me.json()).data;
    assert.equal(user.email, credentials.email);
    assert.equal(user.passwordHash, undefined);
    const update = await fetch(url + "/users/me", {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ preferredLanguage: "hi" }),
    });
    assert.equal((await update.json()).data.preferredLanguage, "hi");
    assert.equal(
      (await fetch(url + "/admin/system-health", { headers })).status,
      403,
    );
    const rotations = await Promise.all([
      post("/auth/refresh", {}, cookie),
      post("/auth/refresh", {}, cookie),
    ]);
    assert.deepEqual(rotations.map((r) => r.status).sort(), [200, 401]);
    const rotated = rotations.find((r) => r.ok)!;
    assert.equal(
      (
        await post(
          "/auth/logout",
          {},
          rotated.headers.getSetCookie()[0].split(";")[0],
        )
      ).status,
      200,
    );
    assert.equal((await fetch(url + "/users/me", { headers })).status, 401);
  },
);
