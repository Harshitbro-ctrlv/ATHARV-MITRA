import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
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
    assert.deepEqual((await (await fetch(url + "/ready")).json()).data, {
      database: "connected",
    });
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
    const database = db.client.db();
    await database
      .collection<{
        _id: string;
        status: string;
        rights?: string;
        contentHash?: string;
      }>("sourceDocuments")
      .insertOne({
        _id: "study",
        status: "ready",
        rights: "Self-authored",
        contentHash: "fixture-hash",
      });
    await database
      .collection<{
        _id: string;
        id: string;
        editionId: string;
        title: string;
        language: string;
        page: number;
        text: string;
      }>("libraryPassages")
      .insertOne({
        _id: "passage",
        id: "passage",
        editionId: "study",
        title: "Study",
        language: "en",
        page: 7,
        text: "Synthetic passage.",
      });
    const save = () =>
      fetch(url + "/library/bookmarks", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ passageId: "passage" }),
      });
    assert.equal((await save()).status, 200);
    assert.equal((await save()).status, 200);
    const saved = async () =>
      (await (await fetch(url + "/library/bookmarks", { headers })).json())
        .data;
    assert.equal((await saved()).length, 1);
    await database
      .collection<{
        _id: string;
        status: string;
        rights?: string;
        contentHash?: string;
      }>("sourceDocuments")
      .updateOne({ _id: "study" }, { $set: { status: "retired" } });
    assert.deepEqual(await saved(), []);
    const mobile = await post("/auth/mobile/login", credentials);
    assert.equal(mobile.headers.has("set-cookie"), false);
    const tokens = (await mobile.json()).data;
    const mobileRefresh = await post("/auth/mobile/refresh", {
      refreshToken: tokens.refreshToken,
    });
    assert.equal(mobileRefresh.status, 200);
    const nextMobile = (await mobileRefresh.json()).data;
    assert.equal(
      (
        await post("/auth/mobile/refresh", {
          refreshToken: tokens.refreshToken,
        })
      ).status,
      401,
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
    const token = randomBytes(32).toString("base64url");
    await db.users.updateOne(
      { email: credentials.email },
      {
        $set: {
          reset: {
            hash: createHash("sha256").update(token).digest("hex"),
            expiresAt: new Date(Date.now() + 60000),
          },
        },
      },
    );
    const password = "another-long-passphrase";
    assert.equal(
      (await post("/auth/reset-password", { token, password })).status,
      200,
    );
    assert.equal(
      (await post("/auth/reset-password", { token, password })).status,
      400,
    );
    assert.equal(
      (
        await post("/auth/mobile/refresh", {
          refreshToken: nextMobile.refreshToken,
        })
      ).status,
      401,
    );
    assert.equal((await post("/auth/login", credentials)).status, 401);
    assert.equal(
      (await post("/auth/login", { ...credentials, password })).status,
      200,
    );
  },
);
