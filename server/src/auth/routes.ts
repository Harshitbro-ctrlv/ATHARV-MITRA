import { evidenceHealth, searchEvidence } from "../rag/evidence";
import { recoveryRoutes } from "./recovery";
import { libraryRoutes } from "../library/routes";
import { searchLibrary } from "../library/store";
import { libraryQuerySchema } from "@atharv/contracts";
import { Router, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { createHash, randomBytes } from "node:crypto";
import { hash, compare } from "bcryptjs";
import { SignJWT, jwtVerify, createRemoteJWKSet } from "jose";
import { MongoServerError, ObjectId } from "mongodb";
import { loginSchema, registerSchema, profileSchema } from "@atharv/contracts";
import { z } from "zod";
import type { Database, User } from "./database";

export function fail(
  res: Response,
  status: number,
  code: string,
  message: string,
) {
  return res.status(status).json({ success: false, error: { code, message } });
}
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const cookie = "atharv_refresh";
const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const googleInput = z.object({ credential: z.string().min(1).max(8192) });
const googleEmail = z.email().max(254);
const sessionDuration = 7 * 24 * 3600 * 1000;
export function accountRoutes(
  db: Database,
  key: Uint8Array,
  webOrigin: string,
) {
  const routes = Router();
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/api/v1/auth",
  };
  const issue = (userId: ObjectId, id: ObjectId) =>
    new SignJWT({ sid: id.toHexString() })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId.toHexString())
      .setIssuer("atharv-mitra")
      .setAudience("atharv-clients")
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(key);
  routes.use(["/auth", "/users/me"], (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.headers.origin && req.headers.origin !== webOrigin)
      return fail(res, 403, "ORIGIN", "Origin is not permitted");
    next();
  });
  routes.use(
    "/auth",
    rateLimit({
      windowMs: 60000,
      limit: 40,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      handler: (_req, res) => fail(res, 429, "THROTTLED", "Try again later"),
    }),
  );
  routes.post("/auth/register", async (req, res) => {
    const input = registerSchema.safeParse(req.body);
    if (!input.success)
      return fail(
        res,
        400,
        "INVALID_INPUT",
        "Enter a name, email and password of 12–72 bytes",
      );
    const { name, email, password } = input.data;
    try {
      await db.users.insertOne({
        name,
        email,
        passwordHash: await hash(password, 12),
        role: "user",
        preferredLanguage: "en",
        createdAt: new Date(),
      });
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000)
        return fail(
          res,
          409,
          "CONFLICT",
          "Registration unavailable for this email",
        );
      throw error;
    }
    res.status(201).json({ success: true, data: { name, email } });
  });
  routes.use(recoveryRoutes(db, webOrigin));
  async function startSession(
    res: Response,
    user: User & { _id: ObjectId },
    mobile = false,
  ) {
    const token = newToken();
    const expiresAt = new Date(Date.now() + sessionDuration);
    const session = await db.sessions.insertOne({
      userId: user._id,
      passwordVersion: user.passwordVersion ?? 0,
      refreshHash: digest(token),
      expiresAt,
    });
    const accessToken = await issue(user._id, session.insertedId);
    if (mobile)
      return res.json({
        success: true,
        data: { accessToken, refreshToken: token },
      });
    return res
      .cookie(cookie, token, { ...options, expires: expiresAt })
      .json({ success: true, data: { accessToken } });
  }

  const googleClient = process.env.GOOGLE_WEB_CLIENT_ID?.trim();
  const googleCookie = "atharv_google_nonce";
  const googleCookieOptions = { ...options, path: "/api/v1/auth/google" };
  routes.post("/auth/google/challenge", (req, res) => {
    if (!googleClient)
      return fail(
        res,
        404,
        "GOOGLE_DISABLED",
        "Google sign-in is unavailable.",
      );
    if (req.headers.origin !== webOrigin)
      return fail(res, 403, "ORIGIN", "Origin is not permitted");
    const nonce = newToken();
    return res
      .cookie(googleCookie, digest(nonce), {
        ...googleCookieOptions,
        maxAge: 600_000,
      })
      .json({ success: true, data: { clientId: googleClient, nonce } });
  });
  routes.post("/auth/google", async (req, res) => {
    if (!googleClient)
      return fail(
        res,
        404,
        "GOOGLE_DISABLED",
        "Google sign-in is unavailable.",
      );
    if (req.headers.origin !== webOrigin)
      return fail(res, 403, "ORIGIN", "Origin is not permitted");
    const input = googleInput.safeParse(req.body);
    const challenge = req.headers.cookie
      ?.split(";")
      .map((value) => value.trim())
      .find((value) => value.startsWith(googleCookie + "="))
      ?.slice(googleCookie.length + 1);
    if (!input.success || !challenge)
      return fail(
        res,
        400,
        "GOOGLE_CHALLENGE",
        "Restart Google sign-in and try again.",
      );
    const verified = await jwtVerify(input.data.credential, googleKeys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: googleClient,
      algorithms: ["RS256"],
      requiredClaims: ["sub", "nonce", "exp", "iat"],
      maxTokenAge: "10 minutes",
    }).catch(() => null);
    const claims = verified?.payload;
    if (
      !claims?.sub ||
      typeof claims.nonce !== "string" ||
      digest(claims.nonce) !== challenge
    )
      return fail(
        res,
        401,
        "GOOGLE_INVALID",
        "Google sign-in could not be verified. Try again.",
      );
    res.clearCookie(googleCookie, googleCookieOptions);
    const existing = await db.users.findOne({ googleSubject: claims.sub });
    if (existing) return startSession(res, existing);
    const email = googleEmail.safeParse(
      typeof claims.email === "string" ? claims.email.toLowerCase() : "",
    );
    if (
      !email.success ||
      claims.email_verified !== true ||
      (!email.data.endsWith("@gmail.com") && typeof claims.hd !== "string")
    )
      return fail(
        res,
        403,
        "GOOGLE_EMAIL",
        "Use a Gmail or Google Workspace account, or register with email.",
      );
    const user: User & { _id: ObjectId } = {
      _id: new ObjectId(),
      googleSubject: claims.sub,
      email: email.data,
      name:
        (typeof claims.name === "string"
          ? claims.name.trim().slice(0, 100)
          : "") ||
        email.data.split("@")[0] ||
        "Reader",
      passwordHash: await hash(newToken(), 12),
      role: "user",
      preferredLanguage: "en",
      createdAt: new Date(),
    };
    try {
      await db.users.insertOne(user);
    } catch (error) {
      if (!(error instanceof MongoServerError) || error.code !== 11000)
        throw error;
      const concurrent = await db.users.findOne({ googleSubject: claims.sub });
      if (concurrent) return startSession(res, concurrent);
      return fail(
        res,
        409,
        "GOOGLE_ACCOUNT_EXISTS",
        "An account already uses this email. Sign in with your existing password.",
      );
    }
    return startSession(res, user);
  });
  routes.post(["/auth/login", "/auth/mobile/login"], async (req, res) => {
    const input = loginSchema.safeParse(req.body);
    if (!input.success)
      return fail(res, 400, "INVALID_INPUT", "Invalid login fields");
    const user = await db.users.findOne({ email: input.data.email });
    if (!user || !(await compare(input.data.password, user.passwordHash)))
      return fail(res, 401, "INVALID_LOGIN", "Email or password is incorrect");
    return startSession(res, user, req.path.includes("/mobile/"));
  });
  function readCookie(header: string | undefined) {
    return (
      header
        ?.split(";")
        .map((value) => value.trim())
        .find((value) => value.startsWith(cookie + "="))
        ?.slice(cookie.length + 1) ?? ""
    );
  }
  function refreshCredential(req: import("express").Request) {
    if (req.path.includes("/mobile/"))
      return typeof req.body?.refreshToken === "string"
        ? req.body.refreshToken
        : "";
    return readCookie(req.headers.cookie);
  }
  routes.post(["/auth/refresh", "/auth/mobile/refresh"], async (req, res) => {
    const token = newToken();
    const session = await db.sessions.findOneAndUpdate(
      {
        refreshHash: digest(refreshCredential(req)),
        expiresAt: { $gt: new Date() },
      },
      { $set: { refreshHash: digest(token) } },
    );
    if (!session) return fail(res, 401, "INVALID_SESSION", "Sign in again");
    if (req.path.includes("/mobile/"))
      return res.json({
        success: true,
        data: {
          accessToken: await issue(session.userId, session._id),
          refreshToken: token,
        },
      });
    res.cookie(cookie, token, { ...options, expires: session.expiresAt }).json({
      success: true,
      data: { accessToken: await issue(session.userId, session._id) },
    });
  });
  routes.post(["/auth/logout", "/auth/mobile/logout"], async (req, res) => {
    await db.sessions.deleteOne({
      refreshHash: digest(refreshCredential(req)),
    });
    res.clearCookie(cookie, options).json({ success: true, data: null });
  });
  routes.use(
    [
      "/auth/me",
      "/users/me",
      "/admin",
      "/library",
      "/chat",
      "/conversations",
      "/feedback",
      "/voice",
      "/vision",
      "/media",
      "/rag",
    ],
    async (req, res, next) => {
      let ids;
      try {
        const { payload } = await jwtVerify(
          (req.headers.authorization ?? "").replace(/^Bearer /, ""),
          key,
          {
            algorithms: ["HS256"],
            issuer: "atharv-mitra",
            audience: "atharv-clients",
          },
        );
        if (typeof payload.sub !== "string" || typeof payload.sid !== "string")
          throw new Error();
        ids = {
          _id: new ObjectId(payload.sid),
          userId: new ObjectId(payload.sub),
        };
      } catch {
        return fail(res, 401, "INVALID_SESSION", "Sign in again");
      }
      const session = await db.sessions.findOne({
        ...ids,
        expiresAt: { $gt: new Date() },
      });
      if (!session) return fail(res, 401, "INVALID_SESSION", "Sign in again");
      const user = await db.users.findOne(
        { _id: ids.userId },
        { projection: { passwordHash: 0, reset: 0 } },
      );
      if (
        !user ||
        (session.passwordVersion ?? 0) !== (user.passwordVersion ?? 0)
      )
        return fail(res, 401, "INVALID_SESSION", "Sign in again");
      res.locals.user = user;
      next();
    },
  );
  routes.use("/library", libraryRoutes(db.client.db()));
  routes.get("/library/search", async (req, res) => {
    const q = libraryQuerySchema.safeParse(req.query.q);
    if (!q.success)
      return fail(res, 400, "INVALID_INPUT", "Enter 1–160 characters");
    const database = db.client.db();
    if (
      !(await database
        .collection("sourceDocuments")
        .findOne({ status: "ready" }, { projection: { _id: 1 } }))
    )
      return res.json({ success: true, data: [] });
    res.json({ success: true, data: await searchLibrary(database, q.data) });
  });
  routes.get(["/users/me", "/auth/me"], (_req, res) =>
    res.json({ success: true, data: res.locals.user }),
  );
  routes.patch("/users/me", async (req, res) => {
    const profile = profileSchema.safeParse(req.body);
    if (!profile.success)
      return fail(res, 400, "INVALID_INPUT", "Invalid profile fields");
    const user = await db.users.findOneAndUpdate(
      { _id: res.locals.user._id },
      { $set: profile.data },
      { returnDocument: "after", projection: { passwordHash: 0, reset: 0 } },
    );
    res.json({ success: true, data: user });
  });
  routes.delete("/users/me", async (req, res) => {
    const user = await db.users.findOne({ _id: res.locals.user._id });
    if (
      !user ||
      typeof req.body?.password !== "string" ||
      !(await compare(req.body.password, user.passwordHash))
    )
      return fail(
        res,
        403,
        "CONFIRM_PASSWORD",
        "Confirm your current password",
      );
    await db.users.updateOne(
      { _id: user._id },
      { $set: { deletionRequestedAt: new Date() } },
    );
    return res.status(202).json({ success: true, data: null });
  });
  routes.use("/rag", (_req, res, next) => {
    if (res.locals.user.role !== "admin")
      return fail(res, 403, "FORBIDDEN", "Administrator access required");
    next();
  });
  routes.get("/rag/health", async (_req, res) =>
    res.json({ success: true, data: await evidenceHealth(db.client.db()) }),
  );
  routes.post("/rag/retrieve", async (req, res) => {
    const query = libraryQuerySchema.safeParse(req.body?.query);
    if (!query.success)
      return fail(res, 400, "INVALID_INPUT", "Enter a valid retrieval query");
    res.json({
      success: true,
      data: await searchEvidence(db.client.db(), query.data),
    });
  });
  routes.get("/admin/system-health", async (_req, res) => {
    if (res.locals.user.role !== "admin")
      return fail(res, 403, "FORBIDDEN", "Administrator access required");
    await db.client.db().command({ ping: 1 });
    res.json({ success: true, data: { database: "connected" } });
  });
  return routes;
}
