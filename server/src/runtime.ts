import { createApp } from "./app";
import { openDatabase } from "./auth/database";
export async function startRuntime() {
  const host =
    process.env.VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL
      : process.env.VERCEL_URL;
  const origin = new URL(
    process.env.WEB_ORIGIN ??
      (host ? "https://" + host : "http://localhost:5173"),
  ).origin;
  const uri = process.env.MONGODB_URI;
  const key = new TextEncoder().encode(process.env.JWT_SECRET ?? "");
  if (uri && key.length < 32)
    throw new Error("Configure JWT_SECRET with at least 32 random bytes");
  const db = uri ? await openDatabase(uri) : undefined;
  return { app: createApp(origin, db ? { db, key } : undefined), db };
}
