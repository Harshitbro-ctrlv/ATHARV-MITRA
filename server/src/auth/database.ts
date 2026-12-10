import { MongoClient, ObjectId } from "mongodb";
export interface User {
  name: string;
  email: string;
  passwordHash: string;
  role: "user" | "admin";
  preferredLanguage: "en" | "hi";
  createdAt: Date;
}
export interface Session {
  userId: ObjectId;
  refreshHash: string;
  expiresAt: Date;
}
export async function openDatabase(uri: string) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    const users = db.collection<User>("users"),
      sessions = db.collection<Session>("sessions");
    await Promise.all([
      users.createIndex({ email: 1 }, { unique: true }),
      sessions.createIndex({ refreshHash: 1 }, { unique: true }),
      sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      sessions.createIndex({ userId: 1 }),
    ]);
    return { client, users, sessions };
  } catch (error) {
    await client.close();
    throw error;
  }
}
export type Database = Awaited<ReturnType<typeof openDatabase>>;
