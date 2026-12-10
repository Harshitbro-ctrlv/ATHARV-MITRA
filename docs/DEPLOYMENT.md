# Deployment gates

Serve web assets over HTTPS and reverse proxy /api/v1 to the server. Native builds need a reachable HTTPS API origin. Separate liveness from database, vector index and provider readiness. Manage credentials in a secret store. Deploy MongoDB with authentication, backups and restore testing. Keep private objects and vector storage off the public network. Monitor status, latency, queue age and cost without collecting message contents. Release native binaries only after device testing and signing. Production deployment remains pending.

## Vercel web deployment

Import the repository with the root directory set to the repository root and Node.js 24. The root vercel.json installs the pinned workspace dependencies and publishes apps/web/dist. Without VITE_API_BASE_URL, the Vercel build serves the public catalogue and edition details. To enable accounts and search, configure a production HTTPS API under the same site, set VITE_API_BASE_URL to its versioned endpoint, set the server WEB_ORIGIN to the exact web origin, and redeploy. The API requires its own production MongoDB and JWT secret. Keep both on the server.
