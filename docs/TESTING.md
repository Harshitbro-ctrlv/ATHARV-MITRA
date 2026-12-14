# Verification

Run pnpm lint, pnpm format:check, pnpm check and pnpm build from the root. Run TEST_MONGODB_URI=mongodb://127.0.0.1:27018 pnpm test with a disposable local MongoDB. The integration suite creates and drops its own randomly named database. Without this variable the MongoDB test is skipped. Poppler is required for the real PDF extraction fixture. Synthetic embeddings and a test vector adapter exercise filtering and citation rules without querying an external model.

Run pnpm --filter @atharv/mobile exec expo export --platform all --max-workers 2 to verify Android and iOS JavaScript packaging. Installing a signed application, exercising native permissions, and device interaction require separate device runs.

The browser smoke flow uses a 390 × 844 viewport, checks API connectivity, registers a unique test reader, reloads the page, verifies the restored identity, checks for horizontal overflow and signs out. Use a disposable database for this flow.

The browser regression script tests signup, a cited answer, bookmarks, feedback, conversation management, language persistence, logout and a narrow viewport. Use a disposable database and import a self-authored PDF titled "Reader test edition" containing the word "water" on page 1. Install Python Playwright and Chromium; with both dev servers running, execute python tests/web/reader.py. Set WEB_TEST_ORIGIN if the frontend runs on another origin. This script creates a test account. Never run it against personal or production data.

For the complete backend suite set TEST_MONGODB_URI and TEST_QDRANT_URL to isolated test instances, then run pnpm test. Provider-dependent tests use fixtures; the Qdrant integration test exercises actual vector storage. Use pnpm build:vercel to generate the web assets and bundled function.

### Evaluate an indexed edition

Use a reviewed JSON file with `reviewedBy`, `editionNotes` and a `cases` array. Each case needs an `id`, a `language` (`en` or `hi`), a `query` and `relevantPassageIds` from the approved edition. Use an empty list for questions whose answer is absent from the corpus. Include positive and negative cases in both languages.

With staging MongoDB and the same retrieval and chat provider settings as the target deployment, run:

    pnpm --filter @atharv/server exec tsx src/rag/run-evaluation.ts /path/to/reviewed-cases.json

The report includes retrieval mode, citation validity, citation relevance, abstention and latency. It lists passage IDs, edition IDs and PDF pages without printing passage text or questions. Model-assisted runs may consume provider quota. Check the cited PDF pages and rate the answers for faithfulness separately before releasing an edition.

## Test the Android app

### Quick preview with Expo Go

From the repository root, install the pinned dependencies with `pnpm install --frozen-lockfile`. On an Android phone with an Expo Go version compatible with SDK 54, join the same Wi-Fi network as the development computer. From the repository root run:

    EXPO_PUBLIC_API_URL=https://atharv-mitra.vercel.app/api/v1 pnpm --filter @atharv/mobile start --lan

Open Expo Go and scan the terminal QR code. To use the Android Studio emulator on the same PC, start an Android virtual device with Google Play support, install an SDK 54-compatible Expo Go, and press **a** in the Expo terminal. If using a local backend instead of Vercel, set the API URL to `http://10.0.2.2:4100/api/v1` for the standard Android emulator or the development machine's LAN IP for a physical phone.

### Install an APK

Run from `apps/mobile` using an Expo account with access to this project:

    npx eas-cli@latest login
    npx eas-cli@latest init
    npx eas-cli@latest build --platform android --profile preview

EAS prompts for Android signing credentials when needed. Download the resulting APK from the EAS build page to your Android phone, open it, and allow installation from that download source if Android asks. For a running emulator or a device connected with USB debugging, use `adb install -r /path/to/atharv-mitra.apk`. The preview profile embeds the public Vercel API URL and web share origin. Change them to staging endpoints when testing against a staging backend.

With a test account, verify the drawer with Android Back and the close button, switch all three theme modes and relaunch, send and edit a chat, open a cited page, branch or share a test conversation, then revoke the link. Try the keyboard on a small display, turn on **Remove animations**, and check denied microphone and camera permissions. Actual sign-in, retrieval, media, and sharing depend on the selected backend.
