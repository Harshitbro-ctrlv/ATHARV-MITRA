# Verification

Run pnpm lint, pnpm format:check, pnpm check and pnpm build from the root. Run TEST_MONGODB_URI=mongodb://127.0.0.1:27018 pnpm test with a disposable local MongoDB. The integration suite creates and drops its own randomly named database. Without this variable the MongoDB test is skipped. Poppler is required for the real PDF extraction fixture. Synthetic embeddings and a test vector adapter exercise filtering and citation rules without querying an external model.

Run pnpm --filter @atharv/mobile exec expo export --platform all --max-workers 2 to verify Android and iOS JavaScript packaging. Installing a signed application, exercising native permissions, and device interaction require separate device runs.

The browser smoke flow uses a 390 × 844 viewport, checks API connectivity, registers a unique test reader, reloads the page, verifies the restored identity, checks for horizontal overflow and signs out. Use a disposable database for this flow.
