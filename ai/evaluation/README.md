# Evaluating retrieval and grounded answers

Build a reviewed JSON dataset from the licensed, published editions in the target Mongo database. Record a stable case ID, the question in the original language and every relevant passage ID. Include English and Hindi, questions using paraphrases, and questions for which the approved corpus has insufficient evidence. Leave `relevantPassageIds` empty for unanswerable questions. Keep development cases for threshold tuning separate from held-out cases. The supplied reference edition has no approved evaluation annotations.

The input object requires `reviewedBy`, `editionNotes` and a nonempty `cases` array. Each case requires `id`, `language` (`en` or `hi`), `query` and `relevantPassageIds` (an array of strings). The evaluator rejects duplicate case IDs and duplicate reference labels within a case.

Run from the repository root with an absolute input path and the same provider settings used by the API.

```sh
pnpm --filter @atharv/server exec tsx src/rag/manage.ts evaluate /path/to/reviewed-cases.json > /tmp/evaluation.json
```

The report includes the five highest-ranked passages, native page references, the actual answer, retrieval latency and end-to-end latency per case. Keep this file private under the terms of the source license. Automated metrics include macro precision@5 and recall@5 for answerable questions, the abstention rate on unanswerable questions, citation identity/text/page validity and relevance against the human labels. A missing prediction counts as a miss in precision@5. A metric with no eligible observations is `null`. Latency uses a nearest-rank p95 and includes live provider calls when enabled. The run does not create chat history.

Have a subject specialist read each case, compare the answer against its cited source, and rate faithfulness from 1 (unsupported) to 5 (fully supported). Rate context relevance from 1 (unrelated passages) to 5 (retrieved passages directly answer the question). Use `null` for ratings that do not apply. Copy the output to a review file, replace `reviewedBy` with the reviewer name and add `faithfulness` and `contextRelevance` to each row. Preserve the exact answer and retrieved passages reviewed. Aggregate the two ratings and their coverage without calling any model.

```sh
pnpm --filter @atharv/server exec tsx src/rag/manage.ts score /path/to/reviewed-output.json
```
