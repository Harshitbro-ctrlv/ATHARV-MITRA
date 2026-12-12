# ATHARV-MITRA

An AI-powered digital knowledge and wellness information system based on the Atharvaveda, under development for web, Android and iOS. Its intended answers cite approved editions and distinguish traditional knowledge from medical advice.

Readers can search approved editions, ask source-grounded questions in English or Hindi, review conversation history, rate responses and bookmark passages. The web workspace includes account preferences, image and voice tools, and role-protected administration. Media and email operations require configured providers. See [deployment settings](docs/DEPLOYMENT.md). The supplied edition remains a bibliographic record pending indexing permission.

## Development

Install Node 24, pnpm 11.25.0 and Poppler. From the repository root run:

    pnpm install --frozen-lockfile
    pnpm dev:api
    pnpm dev:web

Run the two development servers in separate terminals. Enable accounts by providing MONGODB_URI and JWT_SECRET to the API process. For native development set EXPO_PUBLIC_API_URL and run pnpm dev:mobile. See [setup](docs/SETUP.md) for database and device instructions.

## Verification and deployment

Run pnpm lint, pnpm format:check, pnpm check, pnpm test and pnpm build. For database integration tests, set TEST_MONGODB_URI to a disposable MongoDB instance. See [testing](docs/TESTING.md). Deployment requires an HTTPS API, web static hosting and separate signed mobile builds. See [deployment](docs/DEPLOYMENT.md).

See [architecture and roadmap](docs/ARCHITECTURE.md), [API contract](docs/API_CONTRACT.md) and [development log](docs/DEVELOPMENT_LOG.md) for ownership and implementation status.
