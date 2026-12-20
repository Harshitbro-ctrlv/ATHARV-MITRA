# Evidence pipeline design

An administrator uploads a licensed PDF and edition details. Validate bytes and page limits, hash the source, and enqueue one job per revision. Extract each page in isolation. Flag scanned pages for OCR and review. Split into overlapping chunks within a page and retain original text and page position. Record book, hymn and verse only when verified.

Batch embeddings with bounded retries. Upsert stable chunk IDs, checkpoint completed pages and publish the active revision only after indexing succeeds. Filter retrieval by approval and active revision. Deduplicate neighbors and apply a calibrated score threshold. With insufficient evidence, abstain. Supply retrieved passages as untrusted data and validate every returned citation against the retrieved IDs. Reject unsupported claims before displaying an answer.

Evaluate using a bilingual, manually reviewed question set with relevant passage IDs and unanswerable questions. Measure precision/recall at K, citation validity, contextual relevance, expert-rated faithfulness, abstention and latency. No corpus or evaluation results have been supplied.

### Chat and media flow

When `OPENAI_API_KEY` and `CHAT_MODEL` are configured, the chat model proposes one focused search query. Search the reader’s original wording and the proposed query, interleave the ranked matches, discard duplicates, and send up to five safe passages to the model with the original question. The server verifies the selected quote against the canonical passage and checks the explanation for support before including it. An unavailable search planner leaves the original search available.

Voice transcription runs before the user reviews and submits a text question to chat. The web image tool can send a typed question and the observation as context to the same chat endpoint. The photo description is user context for retrieval. Citations come from approved library passages.

On a configured worker connected to MongoDB, the embedding API, and Qdrant, run the following command to index every ready edition:

    pnpm --filter @atharv/server exec tsx src/rag/manage.ts index

Run `manage.ts health` with the same configuration to check ready editions and vector collection status. After OCR review, repeat the index command to publish newly ready revisions. Existing vectors for the matching revision and embedding configuration are reused.
