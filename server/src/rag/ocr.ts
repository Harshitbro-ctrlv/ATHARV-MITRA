import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
export interface PageOcr {
  recognize(
    pdfPath: string,
    page: number,
  ): Promise<string | { text: string; confidence: number | null }>;
}

export function configuredOcr(
  languages = process.env.ATHARV_OCR_LANGUAGES,
): PageOcr | undefined {
  if (!languages) return;
  if (!/^[a-z]{3}(?:\+[a-z]{3}){0,5}$/.test(languages))
    throw new Error("Invalid OCR language codes");
  return {
    async recognize(pdfPath, page) {
      const dir = await mkdtemp(join(tmpdir(), "atharv-ocr-"));
      const prefix = join(dir, "page");
      try {
        await run(
          "pdftoppm",
          [
            "-f",
            String(page),
            "-l",
            String(page),
            "-scale-to",
            "2000",
            "-gray",
            "-singlefile",
            "-png",
            pdfPath,
            prefix,
          ],
          { timeout: 30000, maxBuffer: 1024 * 1024 },
        );
        await run(
          "tesseract",
          [prefix + ".png", prefix, "-l", languages, "txt", "tsv"],
          { timeout: 45000, maxBuffer: 1024 * 1024, encoding: "utf8" },
        );
        const [text, tsv] = await Promise.all([
          readFile(prefix + ".txt", "utf8"),
          readFile(prefix + ".tsv", "utf8"),
        ]);
        const words = tsv
          .split(/\r?\n/u)
          .slice(1)
          .flatMap((line) => {
            const columns = line.split("\t");
            const confidence = Number(columns[10]);
            return columns[0] === "5" &&
              columns[11]?.trim() &&
              confidence >= 0 &&
              confidence <= 100
              ? [confidence]
              : [];
          });
        return {
          text,
          confidence: words.length
            ? words.reduce((sum, value) => sum + value, 0) / words.length
            : null,
        };
      } finally {
        await rm(dir, { force: true, recursive: true });
      }
    },
  };
}
