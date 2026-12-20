# Evidence pipeline design

An administrator uploads a licensed PDF and edition details. Validate bytes and page limits, hash the source, and enqueue one job per revision. Extract each page in isolation. Flag scanned pages for OCR and review. Split into overlapping chunks within a page and retain original text and page position. Record book, hymn and verse only when verified.

Batch embeddings with bounded retries. Upsert stable chunk IDs, checkpoint completed pages and publish the active revision only after indexing succeeds. Filter retrieval by approval and active revision. Deduplicate neighbors and apply a calibrated score threshold. With insufficient evidence, abstain. Supply retrieved passages as untrusted data and validate every returned citation against the retrieved IDs. Reject unsupported claims before displaying an answer.

Evaluate using a bilingual, manually reviewed question set with relevant passage IDs and unanswerable questions. Measure precision/recall at K, citation validity, contextual relevance, expert-rated faithfulness, abstention and latency. No corpus or evaluation results have been supplied.

# Current retrieval changes

Chat uses both the original question and the AI-planned search phrase. Selected English, Hindi and Roman Hindi wellness terms expand lexical queries. Repeated Atharvaveda title words are removed from the query when a more specific topic is present, to reduce matches from PDF footers. Reciprocal rank fusion combines the keyword rankings with MongoDB Atlas or Qdrant dense hits that pass the configured score threshold and canonical MongoDB checks. Passage safety checks run before returning evidence. With Gemini selected, eligible evidence must also match a checksum in the reviewed publication manifest. The embedding profile includes the endpoint, model, dimensions and collection. Temporary embedding or vector service errors fall back to approved keyword evidence.

Provider-selected quotations must match retrieved text and citation IDs. Unverified model claims cause abstention or an extractive reference response. The evaluation command uses the same planning and document retrieval path as chat. Human-reviewed benchmark results and a standalone reranker are pending.

## Online research fallback

`WEB_RESEARCH_ENABLED=true` enables on-demand searches when the approved document library lacks relevant evidence. MedlinePlus supplies public-domain health-topic summaries for everyday wellness. Reviewed factual summaries link to WHO, Ministry of AYUSH (NEIAH), MedlinePlus and NIH NCCIH for diet, activity, sleep and complementary approaches. General questions remain within the approved library. Sources are fetched from fixed provider endpoints, with bounded responses, per-instance request limits and a 12-hour bounded cache. They are retained with the conversation for citation display and sharing. They are not automatically imported into the approved PDF index.

Generic healthy-adult meal and exercise plans use contemporary official evidence, including WHO guidance and Ministry of AYUSH traditional lifestyle context. Gemini may organize supported foods or activities into illustrative routines based on stated preferences, and a separate check must verify the plan against the exact quotations. Questions requesting individual medical treatment, unsafe restrictions or plans for minors or people with high-risk health circumstances continue through deterministic safety checks. If Gemini is unavailable or its explanation fails verification, reviewed references provide a simple illustrative routine, adult sleep guidance, or evidence limitations for sleep herbs when applicable.

External searches use a bounded topic phrase without personal identifiers. Plan searches use generic nutrition or exercise topics, including a vegetarian search when applicable. Raw user questions and profile data are not sent to the research search providers. The existing Gemini privacy and quota settings still apply when Gemini processes the conversation and selected evidence.

Provider documentation: [MedlinePlus Web Service](https://medlineplus.gov/about/developers/webservices/), [MedlinePlus content reuse](https://medlineplus.gov/about/using/usingcontent/).
