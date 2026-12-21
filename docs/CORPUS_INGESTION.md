# Corpus ingestion

The local inventory records 233 files, including two duplicate copies and one empty scan. Filenames and category folders support triage. The metadata manifest leaves unverified bibliographic fields unset. The project owner confirmed approval for the checksum-matched 2013 Tulsi Ram two-volume PDF. The remaining supplied editions await review.

1. Verify the edition against its title page and table of contents. Record its licence evidence and the actual permissions in an operator-controlled manifest. See [SOURCE_REGISTER.md](SOURCE_REGISTER.md).
2. Set `CORPUS_MANIFEST_PATH` to the reviewed manifest and `MONGODB_URI` to a disposable database for the first trial.
3. Install `pdfinfo`, `pdftotext`, `pdftoppm` and Tesseract with `eng`, `hin` and `san` if the approved sample needs OCR. Set `ATHARV_OCR_LANGUAGES=eng+hin+san` to enable local OCR.
4. Import a small approved PDF with `pnpm --filter @atharv/server exec tsx src/library/import.ts <pdf> <edition-id> <title> <language> <rights-basis>`.
5. Review any flagged pages in admin before the edition becomes searchable. The current extractor limits inputs to 32 MiB and 5,000 pages and preserves PDF page numbers. Several supplied PDFs exceed that size limit, so a large-file worker or a separately approved sample is needed.

Keep PDFs and generated extracts in private storage. Use the controlled CLI for long-running ingestion. After a failure, rerun the same command with the same PDF and OCR settings. The edition record holds the last completed batch's physical PDF page and an expiring import lease. Batches contain at most 16 pages. A retry starts at the following page and can replay an interrupted batch using the same passage IDs. A worker that exits unexpectedly can be retried after its three-minute lease expires. A visually confirmed blank physical PDF page may be listed in the checksum-bound approval as `verifiedBlankPages`. The importer skips it only when no passage was extracted, preserving its position in the original pagination.

Admin shows checkpoint progress for processing and failed editions. Page review displays the mean Tesseract word confidence when available. Every OCR page still requires human review. Verified chapter and verse mapping and automatic job scheduling are pending.

The checksum-bound manifest may also specify `excludedPages` for visually inspected illustrations, ancillary content or pages whose OCR is unsuitable for publication. These pages retain their original page numbers and do not enter the searchable passage collection. Record the reason in the manifest. The original PDFs remain in private storage. Existing imported OCR may be retained in the private `libraryOcrQuarantine` collection when an operator removes it from retrieval.
