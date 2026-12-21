import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PdfNotes } from "./PdfNotes";
import type { PdfLoader } from "./extractPdfText";

const loader: PdfLoader = async () => ({
  numPages: 1,
  getPage: async () => ({ getTextContent: async () => ({ items: [{ str: "Plants make sugar from light and water." }] }) }),
});
const pdfFile = () => new File(["%PDF-1.4 fake"], "notes.pdf", { type: "application/pdf" });

describe("PdfNotes", () => {
  it("hands the text over and says how many pages were read", async () => {
    const onText = vi.fn();
    render(<PdfNotes onText={onText} loader={loader} />);
    await userEvent.upload(screen.getByLabelText("Or import a PDF"), pdfFile());
    await waitFor(() => expect(onText).toHaveBeenCalledWith("Plants make sugar from light and water."));
    expect(await screen.findByRole("status")).toHaveTextContent("Read 1 of 1 pages");
  });
  it("tells a scanned PDF to use the photo import", async () => {
    const scan: PdfLoader = async () => ({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items: [] }) }) });
    const onText = vi.fn();
    render(<PdfNotes onText={onText} loader={scan} />);
    await userEvent.upload(screen.getByLabelText("Or import a PDF"), pdfFile());
    expect(await screen.findByRole("alert")).toHaveTextContent("looks scanned");
    expect(onText).not.toHaveBeenCalled();
  });
  it("refuses a file that is not a PDF", async () => {
    render(<PdfNotes onText={vi.fn()} loader={loader} />);
    await userEvent.upload(screen.getByLabelText("Or import a PDF"), new File(["hello"], "a.pdf", { type: "application/pdf" }), { applyAccept: false });
    expect(await screen.findByRole("alert")).toHaveTextContent("not a PDF");
  });
});
