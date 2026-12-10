# Architecture and repository audit

At 20c42ec the clean checkout contains one 14-byte README. There is no application, package manifest, CI, corpus, database migration or test. Node 24, npm, pnpm, Docker CLI and Poppler are available in the onboarding machine. A provisioned database, native simulator, approved edition and provider credentials have yet to be verified.

## Ownership and boundaries

Divyansh owns apps/web (Vite + React) and apps/mobile (Expo Router + React Native). Harshit owns server (Express modular monolith), AI providers and ingestion. Both maintain packages/contracts (Zod wire schemas and the shared fetch client), docs and integration tests. Use strict TypeScript and pnpm workspaces. Add modules alongside the first implementation that needs them.

Web and mobile call the same versioned API. Clients capture consent and render citations. Only the server authorizes access, classifies risk and calls providers. Run a separate ingestion worker from the same server package so PDF parsing and embedding batches never hold open HTTP requests.

## Target layout

    apps/web/src/{pages,features,components}
    apps/mobile/{app,src}
    server/src/{modules,middleware,providers,database}
    packages/contracts/src
    ai/{evaluation,prompts}
    docs/
    tests/

## Technology decisions

MongoDB supports atomic session rotation and owner-filtered document queries. Use a replica set for multi-document transactions. Prefer Qdrant behind a VectorStore interface for self-hostable similarity search, payload filters and document-scoped deletion. Validate its SDK/server pair, operating cost and deployment before enabling indexing. Keep PDF bytes in private object storage. Use page-aware extraction and queue low-text pages for OCR review. Keep the provider, embedding dimension and corpus revision with each index. Browser sessions use HttpOnly cookies for refresh and memory for access tokens. Native clients use SecureStore. Clients share request schemas and errors. Use TanStack Query for server state when authenticated features land.

## Delivery sequence and acceptance gates

0. Audit, architecture and contracts.
1. Strict workspace, CI, health API and web/mobile clients. Exercise API errors and build both clients.
2. MongoDB, users and sessions. Test rotation, replay, role checks and cross-user isolation.
3. Web authentication, dashboard, accessible responsive design and language preference.
4. Approved PDF ingestion, embeddings and retrieval. Verify page provenance before chat.
5. Persistent chat, citation validation and feedback. Exercise a real authenticated round trip.
6. Shared safety classification and output checks. Test Hindi, English and emergency cases before public use.
7. Consent-gated vision and deletion. Test rejection and provider outage.
8. Voice transcription and playback through the same safety and RAG path.
9. Mobile feature parity. Test on Android and iOS.
10. Admin review, reindexing and usage counts. Verify backend role gates.
11. Integration, security, accessibility and provider evaluation.
12. Deployment, restore drill, monitoring and demonstration.

## External decisions and risks

Obtain redistribution rights, edition metadata and a reviewer for the corpus. Translation quality, unsafe historical guidance and incorrect page citations require bilingual evaluation. Configure MongoDB, vector storage, private object storage, email delivery, inference and speech credentials server-side. Device signing and store accounts are release dependencies. Enforce upload limits, expiration, provider timeouts and per-user budgets before public exposure.
