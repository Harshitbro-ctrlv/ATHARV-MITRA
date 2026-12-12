import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
export interface PageOcr {
  recognize(pdfPath: string, page: number): Promise<string>;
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
        const { stdout } = await run(
          "tesseract",
          [prefix + ".png", "stdout", "-l", languages],
          { timeout: 45000, maxBuffer: 1024 * 1024, encoding: "utf8" },
        );
        return stdout;
      } finally {
        await rm(dir, { force: true, recursive: true });
      }
    },
  };
}
