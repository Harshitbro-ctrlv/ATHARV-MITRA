# Planned MongoDB schema

Use ObjectId references and UTC creation/update timestamps. Never return password or token hashes. A compound index begins with the owner on all private lists.

| Collection      | Fields and constraints                                                                                           | Indexes                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| users           | name, normalized email, passwordHash, role, preferredLanguage, profile                                           | unique email                      |
| sessions        | userId, familyId, refreshHash, usedAt, expiresAt                                                                 | unique refreshHash, TTL expiresAt |
| passwordResets  | userId, tokenHash, expiresAt, consumedAt                                                                         | unique tokenHash, TTL expiresAt   |
| conversations   | userId, title, mode, updatedAt                                                                                   | userId + updatedAt + _id          |
| messages        | conversationId, role, content, mode, source snapshots, metadata                                                  | conversationId + createdAt + _id  |
| sourceDocuments | title, fileName, private object key, content hash, language, edition, approval, processingStatus, index revision | unique edition + content hash     |
| feedback        | userId, conversationId, messageId, rating, note                                                                  | unique userId + messageId         |
| bookmarks       | userId, sourceId, passageId                                                                                      | unique userId + passageId         |
| ingestionJobs   | documentId, revision, checkpoint, lease, retry count, status                                                     | unique documentId + revision      |
| auditEvents     | actorId, action, recordId, timestamp                                                                             | actorId + timestamp               |

Use transactions for session rotation. Check expiry during authentication since TTL cleanup is asynchronous. Cascade account deletion through owner-linked records and private objects with a retryable job. Store embeddings outside MongoDB with source ID, revision, page and chunk ID as payload.
