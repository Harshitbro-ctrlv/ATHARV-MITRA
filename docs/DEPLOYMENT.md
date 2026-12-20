# Deployment gates

Serve web assets over HTTPS and reverse proxy /api/v1 to the server. Native builds need a reachable HTTPS API origin. Separate liveness from database, vector index and provider readiness. Manage credentials in a secret store. Deploy MongoDB with authentication, backups and restore testing. Keep private objects and vector storage off the public network. Monitor status, latency, queue age and cost without collecting message contents. Release native binaries only after device testing and signing. Production deployment remains pending.

## Vercel deployment

Import the repository root and select Node.js 24. The configured build command creates Vercel Build Output API v3 artifacts under .vercel/output. The web UI and /api/v1 share an origin. Set MONGODB_URI to a production MongoDB connection and JWT_SECRET to a persistent random secret of at least 32 bytes. Set WEB_ORIGIN to the exact public HTTPS origin, especially when using a custom domain. Redeploy after changing settings. Verify /api/v1/health, then register and sign in to verify storage and session configuration.

Use the server-side environment keys in .env.example for chat, embeddings, vector search, media and recovery email. CHAT_MODEL enables optional model-assisted responses. The media adapter uses OPENAI_API_KEY. Configure RESEND_API_KEY and a verified RESET_EMAIL_FROM for password recovery. Keep provider credentials out of VITE_ and EXPO_PUBLIC_ variables. Without approved editions the reader can sign in, but evidence requests abstain.

Run the PDF worker on a machine with Poppler and access to the same database. See SETUP.md. To grant administrator privileges to an existing account, run pnpm --filter @atharv/server exec tsx src/auth/manage.ts grant-admin EMAIL in a trusted shell. After confirming a deletion request, substitute fulfill-deletion for grant-admin. Fulfillment requires a transaction-capable MongoDB deployment.

GET /api/v1/ready returns 200 when the API can reach its configured MongoDB database and 503 when reader storage is unavailable. The separate /api/v1/health route checks process liveness. Neither check contacts a paid AI provider.

### Production chat and vector search

In the Vercel dashboard, open the ATHARV-MITRA project, then **Settings → Environment Variables**. Add each variable to **Production**. Use a separate database and collection for Preview if you enable those deployments.

| Variable                   | Value                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `MONGODB_URI`              | MongoDB Atlas connection string including the application database name. Find it under Atlas **Database → Connect → Drivers**. |
| `QDRANT_URL`               | Qdrant Cloud cluster HTTPS endpoint from the cluster dashboard.                                                                |
| `QDRANT_API_KEY`           | Qdrant cluster key with query access to the chosen collection. The separate indexing worker needs write access.                |
| `QDRANT_COLLECTION`        | Collection name, for example `atharv_passages`. Use the same name on the worker and Vercel.                                    |
| `RAG_EMBEDDING_URL`        | Embedding endpoint. For OpenAI use `https://api.openai.com/v1/embeddings`.                                                     |
| `RAG_EMBEDDING_MODEL`      | Embedding model. For example, `text-embedding-3-small`.                                                                        |
| `RAG_EMBEDDING_DIMENSIONS` | Dimension count for the selected model and collection. Use `1536` for the default size of `text-embedding-3-small`.            |
| `RAG_EMBEDDING_API_KEY`    | API key for the embedding endpoint. For OpenAI use a key from the OpenAI project with embedding access.                        |
| `OPENAI_API_KEY`           | OpenAI project key with chat access. This can be the same key as the embedding key if it has both permissions.                 |
| `CHAT_MODEL`               | Chat model available to that key, for example `gpt-4.1-mini`.                                                                  |

Keep the existing persistent `JWT_SECRET` and confirm that `WEB_ORIGIN` matches the public Vercel domain. Add server secrets through the dashboard or a secret manager.

Use an authorized copy of the English edition and import it from a persistent worker with Poppler. Inject the same database, collection, and embedding settings into the worker's environment. If physical PDF page 4 is flagged, inspect it visually before clearing it with the operator command. The supplied file's page 4 is blank. The command records the page and requires that there are no stored passages for it.

    pnpm --filter @atharv/server exec tsx src/rag/manage.ts review-blank <edition-id> 4
    pnpm --filter @atharv/server exec tsx src/rag/manage.ts index <edition-id>
    pnpm --filter @atharv/server exec tsx src/rag/manage.ts health

Use the same MongoDB database, Qdrant URL and collection, and embedding endpoint, model and dimensions on Vercel and the worker. Those settings identify the active index. Check for a published edition in the health output before redeploying. In Vercel use **Deployments → select the production deployment → Redeploy** after the variables and corpus are ready. Sign in and verify the citation against the original PDF page image.
