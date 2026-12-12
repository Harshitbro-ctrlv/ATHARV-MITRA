# API contract

Prefix all routes with /api/v1. Success responses carry success=true and data. Errors carry success=false and error with code and message. Never serialize provider errors, stack traces or tokens in logs. List routes use a bounded limit and opaque cursor. Dates use UTC ISO strings. Language codes are en and hi.

## Foundation route

GET /health is public process liveness. HTTP 200 example:

    {"success":true,"data":{"service":"atharv-mitra","status":"ok"}}

A missing route returns HTTP 404:

    {"success":false,"error":{"code":"NOT_FOUND","message":"Route not found"}}

## Planned routes

| Access  | Method and path                                                                           | Input → result                                                                                    |
| ------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Public  | POST /auth/register, /auth/login                                                          | email, password, name on registration → access token and public user                              |
| Session | POST /auth/refresh, /auth/logout                                                          | refresh credential → rotated session or revocation                                                |
| Public  | POST /auth/forgot-password, /auth/reset-password                                          | email → generic acknowledgement, or one-time token and new password → confirmation                |
| User    | GET /auth/me, GET/PATCH/DELETE /users/me                                                  | current account, allowlisted profile/language edits, or deletion request                          |
| User    | POST /chat, /chat/stream                                                                  | text, language, optional conversationId → persisted message, validated citations and safety state |
| User    | GET /conversations, GET/PATCH/DELETE /conversations/:id                                   | owner-scoped list, detail, rename or deletion                                                     |
| Admin   | POST /rag/retrieve                                                                        | query and approved filters → ranked chunks                                                        |
| User    | GET /rag/health                                                                           | retrieval readiness                                                                               |
| User    | POST /vision/analyze, DELETE /vision/uploads/:id                                          | consent and multipart image → cautious observation or unavailable, or removal                     |
| User    | POST /voice/transcribe, /voice/speak                                                      | consent and multipart audio → text, or validated text → private audio                             |
| User    | GET /library/search, /library/documents, /library/documents/:id, /library/passages/:id    | query and filters or identifier → approved records                                                |
| User    | POST/GET /library/bookmarks                                                               | passage ID → bookmark, or list                                                                    |
| User    | POST /feedback                                                                            | owned message ID, rating and optional note → receipt                                              |
| Admin   | GET /admin/dashboard, /admin/users, /admin/analytics, /admin/system-health                | paginated records or aggregate telemetry                                                          |
| Admin   | GET/POST /admin/documents, DELETE /admin/documents/:id, POST /admin/documents/:id/process | list, upload PDF and provenance, retire source, or enqueue idempotent revision                    |

Planned failure statuses include 400 invalid input, 401 invalid session, 403 forbidden role, 404 missing or inaccessible record, 409 conflict, 413 excessive size, 415 unsupported media, 429 throttled and 503 unavailable dependency. Absence of evidence is a successful abstention with empty citations. Only expose endpoints when their access controls and persistence have been tested.

## Implemented account contracts

POST /auth/register accepts {name,email,password} and returns 201 with data {name,email}. POST /auth/login accepts {email,password} and returns data {accessToken} plus an HttpOnly refresh cookie. POST /auth/refresh rotates that cookie atomically and returns a new access token. POST /auth/logout revokes the associated session. GET /auth/me and GET /users/me require a Bearer access token bound to a live session. PATCH /users/me accepts name and/or preferredLanguage. Returned profiles omit the password hash. GET /admin/system-health checks the persisted role and pings MongoDB. Other account and admin routes in the roadmap remain pending.

### Library search

GET /api/v1/library/search?q=term accepts a Bearer access token and a trimmed query of 1–160 characters. A successful response contains up to 20 passages with id, editionId, title, language, text and the one-based PDF page number. An empty search result is an empty array. Only ready editions participate.

## Reader workspace release

All routes below use /api/v1. GET /conversations lists the current reader’s conversations. POST /chat accepts text, optional conversationId, and en or hi as language. It returns conversationId, messageId, answer, sources and kind. GET, PATCH and DELETE /conversations/:id read, rename and delete an owned thread. POST /feedback takes conversationId, messageId, rating (up or down) and optional feedbackText.

The library supports edition and passage detail, list/search and per-user bookmarks. POST /library/bookmarks takes passageId. DELETE /library/bookmarks/:id removes it. POST /auth/mobile/login, /refresh and /logout under /auth/mobile use rotating refresh credentials for SecureStore. POST /auth/forgot-password takes email and POST /auth/reset-password takes token and password. DELETE /users/me confirms a deletion request using the current password.

GET /media/status reports configured capabilities. POST /vision/analyze and /voice/transcribe take bounded binary uploads, a language query parameter and X-Media-Consent: true. POST /voice/speak accepts text and language and returns audio. Example media processing requires configured OpenAI access.

Admin-only routes include dashboard, analytics, users, feedback, documents, document review, processing and retirement. GET /rag/health checks the index; POST /rag/retrieve takes query. Semantic health probes can incur a provider charge.
