# Development log

The baseline was README-only at 20c42ec. The architecture and API plan precede implementation. The workspace now includes shared validation and client code, modular Express accounts, React/Vite web, Expo Router mobile, strict TypeScript, formatting, lint and CI checks.

The web account flow uses real MongoDB and opaque one-use refresh cookies. Server tests cover invalid registration, duplicate email, incorrect passwords, profile updates, role denial, concurrent refresh and logout revocation. Chromium exercised registration, reload persistence and logout at mobile width. Expo exported Android and iOS bundles; native device testing remains open.

PDF extraction, deterministic overlapping page chunks, an embedding/index interface and exact-quote citation checks form the first ingestion components. Approved corpus ingestion, a persistent vector adapter, LLM generation, conversation history, medical-safety evaluation, media services, recovery email, native authentication and admin document management remain open. Do not enable generated wellness answers until reviewed bilingual safety and faithfulness tests pass.

The library now imports authorized PDFs into MongoDB through an operator CLI. Extraction groups 16 physical pages per process and checks every page boundary. Keyword search runs through the authenticated API and web UI. A 2,428-page synthetic edition was imported in an isolated database, and mobile-width Chromium retrieved the unique final-page marker with its correct citation and exercised empty results. Production corpus publication and semantic retrieval are pending.

The reader workspace now connects chat, citation previews, history, bookmarks, feedback, settings, and optional voice/image workflows to authenticated API routes. Administrators can inspect usage and manage editions. Qdrant retrieval uses verified edition revisions and canonical passage metadata. Vercel packaging includes the same Express application as the local server. Production database connectivity, provider billing/credentials, official edition permissions and native-device behavior require deployment-specific verification.

## December 16, 2026

Organized 233 local corpus files and verified page counts for 12 PDFs. Recorded checksums, duplicate copies, and pending rights review. The supplied files remain quarantined. The existing Tulsi Ram record remains bibliographic only.

Added initial multilingual referral rules, checksum-bound publication approval, OCR confidence capture, optional Gemini chat and embeddings, and hybrid evidence retrieval. See [the staged checklist](IMPLEMENTATION_PLAN.md) for pending work and [verification](TESTING.md) for test coverage and environment limitations.
