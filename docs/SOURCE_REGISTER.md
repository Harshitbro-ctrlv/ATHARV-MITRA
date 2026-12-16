# ATHARV-MITRA source register

## WG865-2013-AtharvaVeda.pdf

User-designated reference edition. PDF page 1 identifies _Atharva-Veda_, Vol. I, with Sanskrit text, transliteration and English translation by Dr. Tulsi Ram. PDF page 2 identifies the first edition (2013), publisher Vijaykumar Govindram Hasanand, Delhi, and ISBN 978-81-7077-153-7. These bibliographic details describe the opening volume. The complete file contains 2,428 PDF pages.

File identity (SHA-256): `29a994dd655f984927552c4a0c438e5c6ead1cb4272ce17d83b1a9f51b5b811f`.

**Status:** Bibliographic record only. The rights notice on PDF page 2 identifies Agniveer as the contact for prior written permission for retrieval-system storage. Project permission for indexing, serving excerpts and multi-user access is unconfirmed. The PDF and extracted passages are outside this repository.

Poppler recovered the translator from PDF page 1 and the ISBN from PDF page 2. Those checks establish searchable front matter. Verse transcription and page-to-mantra mapping still need verification. The importer supports this page count in bounded batches. Publication and validation of this edition are pending.

## Local corpus inventory

The source files are grouped in the ignored `docs/Athar-mitra source documents/` folder. Its `inventory.json` records every supplied file, checksum and duplicate relationship. [SOURCE_MANIFEST.json](SOURCE_MANIFEST.json) records primary assets and the legacy bibliographic-only entry. Folder labels are inventory hints. Edition, chapter and licence claims require verification against the actual publication and rights evidence.

New CLI and admin publishing imports require `CORPUS_MANIFEST_PATH` pointing to an operator-reviewed manifest. A unique edition ID must have `approved-for-publication` status, matching `title`, `language` and `sha256`, `license`, `licenseEvidence`, `approvedAt` in YYYY-MM-DD format and explicit `permissions.indexing`, `permissions.thirdParty` and `permissions.excerpts` approval. Redistribution is recorded separately. The supplied manifest grants none of these permissions.
