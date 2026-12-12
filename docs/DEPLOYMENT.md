# Deployment gates

Serve web assets over HTTPS and reverse proxy /api/v1 to the server. Native builds need a reachable HTTPS API origin. Separate liveness from database, vector index and provider readiness. Manage credentials in a secret store. Deploy MongoDB with authentication, backups and restore testing. Keep private objects and vector storage off the public network. Monitor status, latency, queue age and cost without collecting message contents. Release native binaries only after device testing and signing. Production deployment remains pending.

## Vercel deployment

Import the repository root and select Node.js 24. The configured build command creates Vercel Build Output API v3 artifacts under .vercel/output. The web UI and /api/v1 share an origin. Set MONGODB_URI to a production MongoDB connection and JWT_SECRET to a persistent random secret of at least 32 bytes. Set WEB_ORIGIN to the exact public HTTPS origin, especially when using a custom domain. Redeploy after changing settings. Verify /api/v1/health, then register and sign in to verify storage and session configuration.

Use the server-side environment keys in .env.example for chat, embeddings, vector search, media and recovery email. CHAT_MODEL enables optional model-assisted responses. The media adapter uses OPENAI_API_KEY. Configure RESEND_API_KEY and a verified RESET_EMAIL_FROM for password recovery. Keep provider credentials out of VITE_ and EXPO_PUBLIC_ variables. Without approved editions the reader can sign in, but evidence requests abstain.

Run the PDF worker on a machine with Poppler and access to the same database. See SETUP.md. To grant administrator privileges to an existing account, run pnpm --filter @atharv/server exec tsx src/auth/manage.ts grant-admin EMAIL in a trusted shell. After confirming a deletion request, substitute fulfill-deletion for grant-admin. Fulfillment requires a transaction-capable MongoDB deployment.

GET /api/v1/ready returns 200 when the API can reach its configured MongoDB database and 503 when reader storage is unavailable. The separate /api/v1/health route checks process liveness. Neither check contacts a paid AI provider.
