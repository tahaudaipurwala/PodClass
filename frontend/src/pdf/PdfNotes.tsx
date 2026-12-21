import { useId, useRef, useState, type ChangeEvent } from "react";
import { extractPdfText, MAX_PDF_BYTES, PdfProblem, type PdfLoader, browserLoader } from "./extractPdfText";

/** "Import a PDF": the text is read inside the browser (the file never leaves the device) and put in the notes box to review. */
export function PdfNotes({ onText, disabled = false, loader = browserLoader }: { onText: (text: string) => void; disabled?: boolean; loader?: PdfLoader }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();

  async function chosen(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // choosing the same file again must work
    if (!file) return;
    if (file.size > MAX_PDF_BYTES) {
      setMessage({ kind: "error", text: "That PDF is larger than 20 MB. Please choose a smaller one." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await extractPdfText(new Uint8Array(await file.arrayBuffer()), loader);
      onText(result.text);
      setMessage({
        kind: "ok",
        text: `Read ${result.pagesRead} of ${result.pages} pages${result.truncated ? ". The rest did not fit: lessons take up to 20,000 characters, so import the next part separately" : ""}. Check the text below before you make the lesson.`,
      });
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof PdfProblem ? err.message : "Something went wrong reading that PDF. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pdf-notes">
      <label htmlFor={inputId}>Or import a PDF</label>
      <input id={inputId} ref={input} type="file" accept="application/pdf,.pdf" onChange={(e) => void chosen(e)} disabled={disabled || busy} />
      {busy && <p role="status">Reading the PDF…</p>}
      {message && <p role={message.kind === "error" ? "alert" : "status"}>{message.text}</p>}
    </div>
  );
}
