// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractPdfText, MAX_PDF_CHARACTERS, PdfProblem, type PdfDocumentLike, type PdfLoader } from "./extractPdfText";

/** The REAL PDF.js (its Node build) reading real PDF files, so this checks the library, not just our wrapper. */
const realLoader: PdfLoader = async (data) => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  return (await pdfjs.getDocument({ data: new Uint8Array(data), useWorkerFetch: false, disableFontFace: true }).promise) as unknown as PdfDocumentLike;
};
const file = (name: string) => new Uint8Array(readFileSync(new URL(`./${name}`, import.meta.url)));

function fake(pages: string[][], extra: Partial<PdfDocumentLike> = {}): PdfLoader {
  return async () => ({
    numPages: pages.length,
    getPage: async (n) => ({ getTextContent: async () => ({ items: pages[n - 1]!.map((str) => ({ str })) }) }),
    ...extra,
  });
}

describe("extractPdfText with the real PDF.js", () => {
  it("reads the text of every page of a real PDF", async () => {
    const r = await extractPdfText(file("sample.pdf"), realLoader);
    expect(r.pages).toBe(2);
    expect(r.pagesRead).toBe(2);
    expect(r.truncated).toBe(false);
    expect(r.text).toContain("Photosynthesis is how plants make sugar from light.");
    expect(r.text).toContain("Page two: the sugar is stored as starch");
  });
  it("says a page with no text is a scan", async () => {
    await expect(extractPdfText(file("blank.pdf"), realLoader)).rejects.toMatchObject({ kind: "scanned" });
  });
  it("refuses a file that is not a PDF and an empty file", async () => {
    await expect(extractPdfText(new TextEncoder().encode("hello, not a pdf"), realLoader)).rejects.toMatchObject({ kind: "not-pdf" });
    await expect(extractPdfText(new Uint8Array(), realLoader)).rejects.toMatchObject({ kind: "not-pdf" });
  });
  it("reports a damaged PDF as broken, not as a crash", async () => {
    const damaged = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<< /Broken");
    await expect(extractPdfText(damaged, realLoader)).rejects.toMatchObject({ kind: "broken" });
  });
});

describe("extractPdfText limits", () => {
  const pdf = new TextEncoder().encode("%PDF-1.4 fake");
  it("stops at 20,000 characters and says it left text out", async () => {
    const long = "word ".repeat(2000);
    const r = await extractPdfText(pdf, fake([[long], [long], [long], [long], [long]]));
    expect(r.text.length).toBeLessThanOrEqual(MAX_PDF_CHARACTERS);
    expect(r.truncated).toBe(true);
    expect(r.pagesRead).toBeLessThan(5 + 1);
  });
  it("maps a password error to a plain message and always releases the document", async () => {
    const locked: PdfLoader = async () => { const e = new Error("no password"); e.name = "PasswordException"; throw e; };
    await expect(extractPdfText(pdf, locked)).rejects.toMatchObject({ kind: "locked" });
    let destroyed = false;
    await extractPdfText(pdf, fake([["Some real words about plants and light, enough to count as text."]], { destroy: () => { destroyed = true; } }));
    expect(destroyed).toBe(true);
    expect(new PdfProblem("x", "broken")).toBeInstanceOf(Error);
  });
});
