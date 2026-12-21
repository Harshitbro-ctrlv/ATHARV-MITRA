# ATHARV-MITRA source register

## WG865-2013-AtharvaVeda.pdf

User-designated reference edition. PDF page 1 identifies _Atharva-Veda_, Vol. I, with Sanskrit text, transliteration and English translation by Dr. Tulsi Ram. PDF page 2 identifies the first edition (2013), publisher Vijaykumar Govindram Hasanand, Delhi, and ISBN 978-81-7077-153-7. These bibliographic details describe the opening volume. The complete file contains 2,428 PDF pages.

File identity (SHA-256): `29a994dd655f984927552c4a0c438e5c6ead1cb4272ce17d83b1a9f51b5b811f`.

**Status:** The project owner confirmed permission for indexing, Gemini processing and excerpt publication on 2026-12-20. The rights notice on PDF page 2 identifies Agniveer as the permission contact. The permission document itself has not been supplied. The checksum-bound full-file approval is recorded in the source manifest, with redistribution disabled. The original bibliographic record remains for Volume I. The PDF and extracted passages are outside this repository.

Poppler recovered the translator from PDF page 1 and the ISBN from PDF page 2. The Volume II title page is at PDF page 1259. PDF page 4 is blank in both text extraction and the rendered image. All other pages contain extractable text. Verse transcription and page-to-mantra mapping still need verification. The importer preserves physical PDF page numbers and skips the verified blank page without renumbering any other page.

On 2026-12-20 the full approved edition was imported into the website database as `tulsi-ram-2013-volumes-1-2`. An independent repeat extraction matched all 4,628 stored passages across 2,427 nonblank pages with no missing or mismatched passages. Three live Gemini answers returned nine matching PDF page citations. The longer Earth-as-mother question abstained twice, while the shorter Mother Earth question returned verified sources. Production currently uses lexical retrieval.

## Local corpus inventory

The source files are grouped in the ignored `docs/Athar-mitra source documents/` folder. Its `inventory.json` records every supplied file, checksum and duplicate relationship. [SOURCE_MANIFEST.json](SOURCE_MANIFEST.json) records primary assets and the legacy bibliographic-only entry. Folder labels are inventory hints. Edition, chapter and licence claims require verification against the actual publication and rights evidence.

New CLI and admin publishing imports require an operator-reviewed manifest. A unique edition ID must have `approved-for-publication` status, matching `title`, `language` and `sha256`, `license`, `licenseEvidence`, `approvedAt` in YYYY-MM-DD format and explicit `permissions.indexing`, `permissions.thirdParty` and `permissions.excerpts` approval. Redistribution is recorded separately. Other supplied editions remain pending review.

## Ayurveda, yoga and essential-medicines additions (2026-12-21)

The project owner confirmed indexing, Gemini processing and excerpt publication for four additional PDF files. Each checksum and original page count is recorded in the manifest. All originals are in the ignored source-document directories.

| Edition | PDF pages processed | Public passages stored | Gemini vectors |
| --- | ---: | ---: | ---: |
| Dr. Vasant Lad, supplied self-healing guide | 53 | 129 | 86 |
| NCERT secondary-stage yoga book (2015) | 96 | 146 | 111 |
| National List of Essential AYUSH Medicines (2022) | 88 | 133 | 45 |
| Essential Drugs List: Ayurveda (2013) | 59 | 5 | 5 |

The two illustrated books have seven excluded image-only or ancillary pages. The 2013 EDL is a scan. All 59 pages were processed by Tesseract, with 81 original OCR chunks retained privately in `libraryOcrQuarantine`. Public retrieval currently uses visually checked general-reference excerpts on PDF pages 4, 8 and 10. The clinical indication and dosage tables require column-aware verification before publication. The existing medical safety filter determines which stored passages may be embedded and retrieved. The MongoDB vector index was verified as queryable with 768-dimensional Gemini embeddings. Vercel production uses the same embedding model and dimensions with lexical fallback.
