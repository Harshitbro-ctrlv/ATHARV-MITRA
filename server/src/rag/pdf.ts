import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { resolve } from "node:path";
import { chunkPage, type Edition } from "./passages";
import { configuredOcr } from "./ocr";
const run = promisify(execFile);
export async function* extractPdf(
  file: string,
  source: Omit<Edition, "contentHash">,
  { maxBytes = 32 * 1024 * 1024, ocr = configuredOcr() } = {},
) {
  const path = resolve(file),
    handle = await open(path, "r");
  const hash = createHash("sha256");
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maxBytes)
      throw new Error("Invalid PDF file size");
    const magic = Buffer.alloc(5);
    await handle.read(magic, 0, 5, 0);
    if (magic.toString() !== "%PDF-") throw new Error("Expected PDF bytes");
    for await (const block of handle.createReadStream({
      autoClose: false,
      start: 0,
    }))
      hash.update(block);
  } finally {
    await handle.close();
  }
  const edition = { ...source, contentHash: hash.digest("hex") };
  const options = {
    timeout: 15000,
    maxBuffer: 1024 * 1024,
    encoding: "utf8" as const,
    env: { ...process.env, LC_ALL: "C" },
  };
  const info = await run("pdfinfo", [path], options);
  const pages = Number(info.stdout.match(/^Pages:\s+(\d+)$/m)?.[1]);
  if (!Number.isInteger(pages) || pages < 1 || pages > 5000)
    throw new Error("Unsupported page count");
  for (let first = 1; first <= pages; first += 16) {
    const last = Math.min(first + 15, pages);
    const { stdout } = await run(
      "pdftotext",
      ["-f", String(first), "-l", String(last), "-enc", "UTF-8", path, "-"],
      { ...options, maxBuffer: 8 * 1024 * 1024 },
    );
    const blocks = stdout.split("\f");
    if (blocks.pop()?.trim() || blocks.length !== last - first + 1)
      throw new Error("PDF page boundaries could not be verified");
    for (const [offset, text] of blocks.entries()) {
      const page = first + offset;
      const needsReview = !text.trim();
      const candidate =
        needsReview && ocr ? await ocr.recognize(path, page) : text;
      const passages = chunkPage(edition, page, candidate);
      yield {
        page,
        edition,
        status: !needsReview ? ("extracted" as const) : ("ocr-review" as const),
        passages,
      };
    }
  }
}
