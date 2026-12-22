import { type StudyPack } from "./buildPack";

const NAVY = "1F2A44";
const INK = "222222";
const MUTED = "5A6270";

/** A PowerPoint file made in the browser with pptxgenjs (MIT, loaded only when asked for). Returns the file bytes. */
export async function makePptx(pack: StudyPack): Promise<ArrayBuffer> {
  const mod = await import("pptxgenjs");
  const Pptx = (mod as unknown as { default: new () => import("pptxgenjs").default }).default;
  const pres = new Pptx();
  pres.layout = "LAYOUT_WIDE";
  pres.title = pack.title;
  pres.author = "PodClass";
  const when = new Date(pack.madeAt).toISOString().slice(0, 10);

  const cover = pres.addSlide();
  cover.background = { color: NAVY };
  cover.addText(pack.title, { x: 0.8, y: 2.2, w: 11.7, h: 1.6, fontSize: 40, bold: true, color: "FFFFFF", fontFace: "Calibri", isTextBox: true, fit: "shrink" });
  cover.addText(`Study pack · ${pack.level} · made ${when}`, { x: 0.8, y: 4.0, w: 11.7, h: 0.5, fontSize: 18, color: "CADCFC", fontFace: "Calibri", isTextBox: true });

  for (const s of pack.sections) {
    const slide = pres.addSlide();
    slide.addText(s.heading, { x: 0.7, y: 0.4, w: 11.9, h: 0.8, fontSize: 32, bold: true, color: NAVY, fontFace: "Calibri", isTextBox: true });
    slide.addText(s.text, { x: 0.7, y: 1.4, w: 11.9, h: 5.4, fontSize: 20, color: INK, fontFace: "Calibri", valign: "top", isTextBox: true, fit: "shrink" });
  }

  if (pack.links.length > 0) {
    for (let i = 0; i < pack.links.length; i += 8) {
      const slide = pres.addSlide();
      slide.addText(i === 0 ? "How the ideas connect" : "How the ideas connect (continued)", { x: 0.7, y: 0.4, w: 11.9, h: 0.8, fontSize: 32, bold: true, color: NAVY, fontFace: "Calibri", isTextBox: true });
      slide.addText(
        pack.links.slice(i, i + 8).map((t, k, a) => ({ text: t, options: { bullet: true, breakLine: k < a.length - 1 } })),
        { x: 0.7, y: 1.4, w: 11.9, h: 5.4, fontSize: 20, color: INK, fontFace: "Calibri", valign: "top", paraSpaceAfter: 8, isTextBox: true, fit: "shrink" },
      );
    }
  }

  pack.cards.forEach((c, i) => {
    const slide = pres.addSlide();
    slide.addText(`Question ${i + 1} of ${pack.cards.length}`, { x: 0.7, y: 0.4, w: 11.9, h: 0.5, fontSize: 16, color: MUTED, fontFace: "Calibri", isTextBox: true });
    slide.addText(c.front, { x: 0.7, y: 1.1, w: 11.9, h: 2.4, fontSize: 28, bold: true, color: NAVY, fontFace: "Calibri", valign: "top", isTextBox: true, fit: "shrink" });
    slide.addText(c.back, { x: 0.7, y: 3.9, w: 11.9, h: 2.9, fontSize: 20, color: INK, fontFace: "Calibri", valign: "top", isTextBox: true, fit: "shrink" });
    slide.addNotes(`Answer: ${c.back}`);
  });

  const raw = (await pres.write({ outputType: "arraybuffer" })) as ArrayBuffer;
  // pptxgenjs adds empty folder entries; some cloud services refuse such files, and PowerPoint does not need them.
  const { default: JSZip } = await import("jszip");
  const source = await JSZip.loadAsync(raw);
  const zip = new JSZip();
  for (const [name, entry] of Object.entries(source.files)) {
    if (!entry.dir) zip.file(name, await entry.async("uint8array"), { createFolders: false });
  }
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}
