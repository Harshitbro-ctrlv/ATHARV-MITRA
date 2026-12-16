# Corpus ingestion

The local inventory records 233 files, including two duplicate copies and one empty scan. Filenames and category folders support triage. The metadata manifest intentionally leaves unverified bibliographic fields unset. No edition in the supplied manifest is approved for provider processing or publication.

1. Verify the edition against its title page and table of contents. Record its licence evidence and the actual permissions in an operator-controlled manifest. See [SOURCE_REGISTER.md](SOURCE_REGISTER.md).
2. Set `CORPUS_MANIFEST_PATH` to the reviewed manifest and `MONGODB_URI` to a disposable database for the first trial.
3. Install `pdfinfo`, `pdftotext`, `pdftoppm` and Tesseract with `eng`, `hin` and `san` if the approved sample needs OCR. Set `ATHARV_OCR_LANGUAGES=eng+hin+san` to enable local OCR.
4. Import a small approved PDF with `pnpm --filter @atharv/server exec tsx src/library/import.ts <pdf> <edition-id> <title> <language> <rights-basis>`.
5. Review any flagged pages in admin before the edition becomes searchable. The current extractor limits inputs to 32 MiB and 5,000 pages and preserves PDF page numbers. Several supplied PDFs exceed that size limit, so a large-file worker or a separately approved sample is needed.

Keep PDFs and generated extracts in private storage. Use the controlled CLI for long-running ingestion. After a failure, rerun the same command with the same PDF and OCR settings. The edition record holds the last completed page and an expiring import lease. A retry starts at the following page and can replay an interrupted page using the same passage IDs. A worker that exits unexpectedly can be retried after its three-minute lease expires.

Admin shows checkpoint progress for processing and failed editions. Page review displays the mean Tesseract word confidence when available. Every OCR page still requires human review. Verified chapter and verse mapping and automatic job scheduling are pending.
