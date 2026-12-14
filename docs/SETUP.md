# Local setup

Use Node 24, pnpm 11.25.0, Git and Poppler (pdfinfo and pdftotext). Install dependencies from the repository root using pnpm install --frozen-lockfile. For a writable pnpm data/cache directory in restricted shells, set XDG_DATA_HOME and XDG_CACHE_HOME to user-writable paths.

For a disposable local database run:

    docker run -d --rm --name atharv-dev -p 127.0.0.1:27018:27017 mongo:8.0

This instance is loopback-only and disposable. Configure authenticated storage for retained data. Export these variables in the API shell:

    export MONGODB_URI=mongodb://127.0.0.1:27018/atharv_dev
    export JWT_SECRET="$(openssl rand -hex 32)"
    pnpm dev:api

Keep the same signing secret across restarts for persistent sessions. Without the database configuration the API serves liveness and returns HTTP 503 for account operations. The web dev server proxies /api to port 4100. In a second terminal run pnpm dev:web and use http://localhost:5173. Set WEB_ORIGIN if that origin changes. Environment examples are references; export values into the process before launch.

From a third terminal run EXPO_PUBLIC_API_URL=http://YOUR_LAN_IP:4100/api/v1 pnpm dev:mobile with a reachable local development API. Open on a compatible Expo SDK 54 client. Use HTTPS outside a trusted development network. Android emulator host networking normally uses 10.0.2.2. Native account sessions use Expo SecureStore. Use the reader dashboard to exercise library, chat, media and settings with the same backend.

### Import and search an authorized edition

From the repository root, export MONGODB_URI and run the trusted operator command with the source file, immutable edition ID, title, language and documented reuse basis:

    pnpm --filter @atharv/server exec tsx src/library/import.ts /path/to/approved.pdf edition-id "Edition title" en "Reuse basis"

Extraction runs in 16-page batches with a 5,000-page ceiling. Every passage retains its original PDF page. Only completed editions without pages flagged for OCR review become searchable. Repeating a completed import reuses the edition. After an interruption, rerun the command with identical inputs to re-extract and upsert the same passage IDs. Sign in on the web to search MongoDB's text index. Results are capped at 20. This is keyword search.

### Import a Hindi scan

Use the local operator command for PDFs up to 128 MiB. Keep each volume intact so a citation can use the original PDF page. The upload route retains its existing limits. Set `ATHARV_OCR_LANGUAGES=hin+san` with the matching Hindi and Sanskrit Tesseract language data installed. Set `TESSDATA_PREFIX` if the language pack files are in a custom directory.

For the archive scan, after verifying reuse rights, use:

    ATHARV_OCR_LANGUAGES=hin+san pnpm --filter @atharv/server exec tsx src/library/import.ts /path/to/2015.312222.Atharvaveda-Ka.pdf satwalekar-archive-2015-312222 "Atharvaveda Ka Subodh Bhashya (archive scan)" hi "Documented reuse basis"

The 402-page archive PDF has no text layer. OCR output enters the existing review queue. Check the text and verse labels against the original page images before approving pages and running semantic indexing. This workflow uses local OCR. Benchmark Sarvam on representative, approved pages before sending any corpus files to an external OCR provider.
