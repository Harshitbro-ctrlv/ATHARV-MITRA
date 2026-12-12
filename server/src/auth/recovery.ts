import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { z } from "zod";
import { registerSchema } from "@atharv/contracts";
import type { Database } from "./database";
import { fail } from "./routes";

export function recoveryRoutes(db: Database, origin: string) {
  const router = Router();
  const digest = (token: string) =>
    createHash("sha256").update(token).digest("hex");
  router.post("/auth/forgot-password", async (req, res) => {
    const email = z.email().max(254).safeParse(req.body?.email);
    if (!email.success)
      return fail(res, 400, "INVALID_INPUT", "Enter a valid email address");
    const apiKey = process.env.RESEND_API_KEY,
      from = process.env.RESET_EMAIL_FROM;
    if (!apiKey || !from)
      return fail(
        res,
        503,
        "EMAIL_UNAVAILABLE",
        "Password recovery email is unavailable",
      );
    const token = randomBytes(32).toString("base64url");
    const reset = {
      hash: digest(token),
      expiresAt: new Date(Date.now() + 15 * 60_000),
    };
    const user = await db.users.findOneAndUpdate(
      { email: email.data.toLowerCase() },
      { $set: { reset } },
      { projection: { email: 1 } },
    );
    if (user) {
      const delivered = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: user.email,
          subject: "Reset your Atharv Mitra password",
          text:
            "Open this link within 15 minutes to choose a new password.\n" +
            origin +
            "/#reset=" +
            token,
        }),
        signal: AbortSignal.timeout(8000),
      })
        .then((r) => r.ok)
        .catch(() => false);
      if (!delivered) {
        await db.users.updateOne(
          { _id: user._id, "reset.hash": reset.hash },
          { $unset: { reset: "" } },
        );
        console.warn(JSON.stringify({ event: "recovery_email_failed" }));
      }
    }
    res.json({ success: true, data: null });
  });
  router.post("/auth/reset-password", async (req, res) => {
    const input = z
      .object({
        token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
        password: registerSchema.shape.password,
      })
      .safeParse(req.body);
    if (!input.success)
      return fail(
        res,
        400,
        "INVALID_INPUT",
        "Check the reset link and choose a password of 12–72 bytes",
      );
    const query = {
      "reset.hash": digest(input.data.token),
      "reset.expiresAt": { $gt: new Date() },
    };
    if (!(await db.users.findOne(query, { projection: { _id: 1 } })))
      return fail(
        res,
        400,
        "INVALID_TOKEN",
        "This link has expired or was already used",
      );
    const user = await db.users.findOneAndUpdate(
      { ...query, "reset.expiresAt": { $gt: new Date() } },
      {
        $set: { passwordHash: await hash(input.data.password, 12) },
        $unset: { reset: "" },
        $inc: { passwordVersion: 1 },
      },
    );
    if (!user)
      return fail(
        res,
        400,
        "INVALID_TOKEN",
        "This link has expired or was already used",
      );
    await db.sessions.deleteMany({
      userId: user._id,
      passwordVersion: { $ne: (user.passwordVersion ?? 0) + 1 },
    });
    res.json({ success: true, data: null });
  });
  return router;
}
