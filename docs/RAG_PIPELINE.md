# Evidence pipeline design

An administrator uploads a licensed PDF and edition details. Validate bytes and page limits, hash the source, and enqueue one job per revision. Extract each page in isolation. Flag scanned pages for OCR and review. Split into overlapping chunks within a page and retain original text and page position. Record book, hymn and verse only when verified.

Batch embeddings with bounded retries. Upsert stable chunk IDs, checkpoint completed pages and publish the active revision only after indexing succeeds. Filter retrieval by approval and active revision. Deduplicate neighbors and apply a calibrated score threshold. With insufficient evidence, abstain. Supply retrieved passages as untrusted data and validate every returned citation against the retrieved IDs. Reject unsupported claims before displaying an answer.

Evaluate using a bilingual, manually reviewed question set with relevant passage IDs and unanswerable questions. Measure precision/recall at K, citation validity, contextual relevance, expert-rated faithfulness, abstention and latency. No corpus or evaluation results have been supplied.

# Current retrieval changes

Chat expands selected English, Hindi and Roman Hindi wellness terms for lexical search. When Qdrant is configured, reciprocal rank fusion combines keyword hits with dense hits that pass the configured score threshold and canonical MongoDB checks. Passage safety checks run before returning evidence. With Gemini selected, eligible evidence must also match a checksum in the reviewed publication manifest. The embedding profile includes the endpoint, model, dimensions and collection.

Provider-selected quotations must match retrieved text and citation IDs. Invalid or unavailable provider responses cause abstention. Human-reviewed benchmark results, cache policy and a standalone reranker are pending.
