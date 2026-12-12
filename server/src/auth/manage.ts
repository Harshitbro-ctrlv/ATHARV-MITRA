import { openDatabase } from "./database";
const [action, email] = process.argv.slice(2);
if (
  !process.env.MONGODB_URI ||
  !email ||
  !["grant-admin", "fulfill-deletion"].includes(action)
)
  throw new Error(
    "Set MONGODB_URI and supply grant-admin or fulfill-deletion followed by a registered email",
  );
const db = await openDatabase(process.env.MONGODB_URI);
try {
  const user = await db.users.findOne({ email: email.toLowerCase() });
  if (!user) throw new Error("Account not found");
  if (action === "grant-admin") {
    await db.users.updateOne({ _id: user._id }, { $set: { role: "admin" } });
  } else {
    if (!user.deletionRequestedAt)
      throw new Error("No confirmed account deletion request");
    const session = db.client.startSession();
    try {
      await session.withTransaction(async () => {
        const owner = { userId: user._id };
        await db.sessions.deleteMany(owner, { session });
        await db.client
          .db()
          .collection("conversations")
          .deleteMany(owner, { session });
        await db.client
          .db()
          .collection("bookmarks")
          .deleteMany(owner, { session });
        const deletion = await db.users.deleteOne(
          { _id: user._id, deletionRequestedAt: user.deletionRequestedAt },
          { session },
        );
        if (!deletion.deletedCount) throw new Error("Deletion request changed");
      });
    } finally {
      await session.endSession();
    }
  }
  console.info(JSON.stringify({ event: action, accountId: user._id }));
} finally {
  await db.client.close();
}
