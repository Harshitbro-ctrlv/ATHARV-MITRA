# Deployment gates

Serve web assets over HTTPS and reverse proxy /api/v1 to the server. Native builds need a reachable HTTPS API origin. Separate liveness from database, vector index and provider readiness. Manage credentials in a secret store. Deploy MongoDB with authentication, backups and restore testing. Keep private objects and vector storage off the public network. Monitor status, latency, queue age and cost without collecting message contents. Release native binaries only after device testing and signing. Production deployment remains pending.

## Vercel deployment

Import the repository root and select Node.js 24. The configured build command creates Vercel Build Output API v3 artifacts under .vercel/output. The web UI and /api/v1 share an origin. Set MONGODB_URI to a production MongoDB connection and JWT_SECRET to a persistent random secret of at least 32 bytes. Set WEB_ORIGIN to the exact public HTTPS origin, especially when using a custom domain. Redeploy after changing settings. Verify /api/v1/health, then register and sign in to verify storage and session configuration.

Local development and Vercel each use their own server credentials. Keep the production JWT secret stable so existing sign-ins remain valid. The local JWT secret can be different. Each Gemini API key may belong to a separate Google project and is subject to that project's quotas. For shared corpus retrieval, both environments must use the intended MongoDB database and matching source approval and search settings. Keep the local `.env` ignored by Git.

For a setup without paid dependencies, open the Vercel project and go to **Settings → Environment Variables**. Select **Production**. Use an eligible Vercel Hobby project, a MongoDB Atlas Free cluster, and a Google AI Studio project with billing disabled. Check the current plan and model quotas for your region and use case.

| Variable            | Value                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`       | Atlas Free connection string with the application database name.                                           |
| `JWT_SECRET`        | Existing private signing secret. Keep the same value across deploys.                                       |
| `WEB_ORIGIN`        | `https://atharv-mitra.vercel.app` or your exact production origin.                                         |
| `AI_PROVIDER`       | `gemini`                                                                                                   |
| `GEMINI_API_KEY`    | Your Google AI Studio API key from the project with billing disabled.                                      |
| `GEMINI_CHAT_MODEL` | The Gemini model already configured for your project. Verify that Google offers free quota for that model. |
| `RAG_SEARCH_MODE`   | `lexical`                                                                                                  |
| `MEDIA_PROVIDER`    | `gemini`                                                                                                   |

Lexical search uses MongoDB's existing passage text index. When `RAG_SEARCH_MODE` is unset, a deployment without a Qdrant URL also defaults to lexical search. Citations still use the original PDF page. No embedding or Qdrant credentials are needed in this mode. Keep Gemini media model variables only for features whose models have free quota. Email recovery is optional and requires a configured email provider. Use the platform's environment variable dashboard for secrets and redeploy after changes.

For optional vector search on the existing MongoDB Atlas Free cluster, set:

```env
RAG_SEARCH_MODE=semantic
RAG_VECTOR_BACKEND=mongodb
MONGODB_VECTOR_COLLECTION=atharv_vectors
GEMINI_EMBED_MODEL=gemini-embedding-001
RAG_EMBEDDING_DIMENSIONS=768
```

Use the same configuration for the local indexing worker and Vercel. The worker creates a vector search index on the dedicated collection and stores approved passage vectors. The MongoDB account must be permitted to create search indexes. Atlas builds and updates the search index asynchronously; check its `queryable` status in the RAG health report before testing. Atlas Free supports three search indexes and 512 MB of database storage, so start with a small approved corpus. [Atlas Free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) · [Vector index limits](https://www.mongodb.com/docs/vector-search/indexes/vector-search-type/)

Run `pnpm --filter @atharv/server exec tsx --env-file=../.env src/rag/manage.ts index` after approved PDFs have been imported. Then run the same command with `health` instead of `index` to check the backend, embedding probe, stored vector count and published editions. If migrating from Qdrant, reindex the approved editions with the new configuration. An optional Qdrant deployment can still use `RAG_VECTOR_BACKEND=qdrant` with `QDRANT_URL`, `QDRANT_API_KEY`, and `QDRANT_COLLECTION`. Gemini embeddings use `GEMINI_API_KEY` and are subject to model quotas.

The Gemini indexing CLI spaces new embedding batches by 22 seconds by default and reports progress after each completed batch. Set `RAG_INDEX_BATCH_INTERVAL_MS` to adjust pacing to your project's quota. Temporary rate limits and connection failures receive bounded retries. A reported daily quota limit stops the worker immediately. If the project exhausts its quota, rerun the same command after it resets; already saved vectors are reused. The edition enters semantic retrieval only when the full eligible set has been stored.

Use a reviewed, approved corpus manifest and import the approved PDF into the same MongoDB used by Vercel. See [Gemini setup](GEMINI_SETUP.md) for the manifest and media settings and [current Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) for model eligibility.

Run the PDF worker on a machine with Poppler and access to the same database. See SETUP.md. To grant administrator privileges to an existing account, run pnpm --filter @atharv/server exec tsx src/auth/manage.ts grant-admin EMAIL in a trusted shell. After confirming a deletion request, substitute fulfill-deletion for grant-admin. Fulfillment requires a transaction-capable MongoDB deployment.

GET /api/v1/ready returns 200 when the API can reach its configured MongoDB database and 503 when reader storage is unavailable. The separate /api/v1/health route checks process liveness. Neither check contacts a paid AI provider.
