/** The few parts of PDF.js that are used, so tests can supply their own. */
export interface PdfDocumentLike {
  numPages: number;
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: ReadonlyArray<{ str?: string; hasEOL?: boolean }> }> }>;
  destroy?(): Promise<void> | void;
}
export type PdfLoader = (data: Uint8Array) => Promise<PdfDocumentLike>;

export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_PAGES = 60;
export const MAX_PDF_CHARACTERS = 20_000;
/** Fewer letters than this per page on average means the pages are pictures (a scan), not text. */
const MIN_CHARACTERS_PER_PAGE = 25;

export interface PdfText {
  text: string;
  pages: number;
  pagesRead: number;
  /** The PDF had more pages or letters than fit, so the end was left out. */
  truncated: boolean;
}

export class PdfProblem extends Error {
  constructor(
    message: string,
    readonly kind: "too-big" | "not-pdf" | "scanned" | "locked" | "broken",
  ) {
    super(message);
  }
}

/** PDF.js itself is loaded only when a PDF is chosen, so it costs nothing for everyone else. */
export const browserLoader: PdfLoader = async (data) => {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  return (await pdfjs.getDocument({ data }).promise) as unknown as PdfDocumentLike;
};

export function looksLikePdf(bytes: Uint8Array): boolean {
  // "%PDF-" near the start (some files have a few bytes of junk before it)
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}

export async function extractPdfText(bytes: Uint8Array, loader: PdfLoader = browserLoader): Promise<PdfText> {
  if (bytes.length === 0 || !looksLikePdf(bytes)) throw new PdfProblem("That file is not a PDF.", "not-pdf");
  if (bytes.length > MAX_PDF_BYTES) throw new PdfProblem("That PDF is larger than 20 MB. Please choose a smaller one.", "too-big");
  let doc: PdfDocumentLike;
  try {
    doc = await loader(bytes);
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    if (name === "PasswordException") throw new PdfProblem("That PDF is protected by a password. Remove the password and try again.", "locked");
    throw new PdfProblem("That PDF could not be opened. It may be damaged.", "broken");
  }
  try {
    const wanted = Math.min(doc.numPages, MAX_PDF_PAGES);
    let text = "";
    let pagesRead = 0;
    for (let n = 1; n <= wanted && text.length <= MAX_PDF_CHARACTERS; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      let page = "";
      for (const item of content.items) {
        if (typeof item.str !== "string") continue;
        page += item.str + (item.hasEOL ? "\n" : item.str === "" ? "" : " ");
      }
      page = page.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      pagesRead = n;
      if (page !== "") text += (text === "" ? "" : "\n\n") + page;
    }
    const letters = text.replace(/\s/g, "").length;
    if (letters < MIN_CHARACTERS_PER_PAGE * Math.max(1, pagesRead)) {
      throw new PdfProblem("This PDF looks scanned: its pages are pictures, not text. Take a photo of a page instead (Photo of notes) and PodClass will read it.", "scanned");
    }
    const truncated = text.length > MAX_PDF_CHARACTERS || pagesRead < doc.numPages;
    if (text.length > MAX_PDF_CHARACTERS) text = text.slice(0, MAX_PDF_CHARACTERS);
    return { text, pages: doc.numPages, pagesRead, truncated };
  } finally {
    await Promise.resolve(doc.destroy?.()).catch(() => undefined);
  }
}
