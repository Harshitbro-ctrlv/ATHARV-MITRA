# ATHARV-MITRA source register

## WG865-2013-AtharvaVeda.pdf

User-designated reference edition. PDF page 1 identifies _Atharva-Veda_, Vol. I, with Sanskrit text, transliteration and English translation by Dr. Tulsi Ram. PDF page 2 identifies the first edition (2013), publisher Vijaykumar Govindram Hasanand, Delhi, and ISBN 978-81-7077-153-7. These bibliographic details describe the opening volume. The complete file contains 2,428 PDF pages.

File identity (SHA-256): `29a994dd655f984927552c4a0c438e5c6ead1cb4272ce17d83b1a9f51b5b811f`.

**Status:** Bibliographic record only. The rights notice on PDF page 2 identifies Agniveer as the contact for prior written permission for retrieval-system storage. Project permission for indexing, serving excerpts and multi-user access is unconfirmed. The PDF and extracted passages are outside this repository.

Poppler recovered the translator from PDF page 1 and the ISBN from PDF page 2. Those checks establish searchable front matter. Verse transcription and page-to-mantra mapping still need verification. The importer supports this page count in bounded batches. Publication and validation of this edition are pending.

A local Poppler audit of the supplied file confirmed the registered SHA-256 and all 2,428 page boundaries. It returned text on 2,427 pages and Devanagari Unicode on two pages. This is an extraction check. The Sanskrit text layer requires manual sampling and likely OCR or font mapping before Sanskrit retrieval and verse mapping can be validated.

### Private pilot on PDF page 75

The private MongoDB pilot indexed one manually selected English paragraph from PDF page 75 (printed page 37). The English question returned an exact extract with a PDF page 75 citation. A Hindi question about the same paragraph returned insufficient evidence in keyword mode, and an unrelated Hindi question also abstained. This test used neither model generation nor external embeddings.

Rendering PDF page 75 at 280 DPI and using Tesseract's Sanskrit model produced Devanagari text from the legacy-encoded source. The OCR output has not been proofread against the page and was excluded from retrieval. A larger pilot should include manually verified Sanskrit lines, questions in both languages, and multilingual embeddings. The private sample does not establish permission to serve this edition to other users.
