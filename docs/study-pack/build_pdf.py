"""Builds PodClass-Study-Guide.pdf from front-matter.md, the phase reviews and docs/learning/*.md.
Run from docs/study-pack:  python3 build_pdf.py   (needs pandoc, wkhtmltopdf, mmdc)"""
import hashlib, os, re, subprocess, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
HERE = pathlib.Path(__file__).resolve().parent
WORK = pathlib.Path(os.environ.get("PACK_WORK", "/tmp/podclass-pack")); WORK.mkdir(parents=True, exist_ok=True)
(WORK / "img").mkdir(exist_ok=True)

TITLES = {0: "Research, Feasibility and System Design", 1: "Windows 11 Environment and C++ Fundamentals",
          2: "C++20 Console Prototype", 3: "C++20 HTTP Backend and REST/Streaming API",
          4: "React + TypeScript Web App and Audio Player", 5: "Real-Time Interactive AI Tutor and Interruption",
          6: "Multilingual Explanations and Synthetic Voice Personas", 7: "Photo-to-Notes (OCR) and Voice Input (STT)",
          8: "Multi-Host Podcast Studio", 9: "Long-Form Listening and Lesson Library",
          10: "PWA, Android, iOS and Deployment", 11: "Functional, Edge-Case and Security Testing"}

EMOJI = {"✅": "[YES]", "⚠️": "[PARTLY]", "⚠": "[PARTLY]", "❌": "[NO]", "⏳": "[WAITING]", "🔄": "[IN PROGRESS]", "✋": "(hand)", "✔": "[ok]"}

def demote(md, by):
    out, fence = [], False
    for line in md.splitlines():
        if line.lstrip().startswith("```"):
            fence = not fence
        if not fence and re.match(r"#{1,6} ", line):
            line = "#" * min(6, by) + line
        out.append(line)
    return "\n".join(out)

def strip_links(md):
    # keep link text; drop relative file links (they point at files that are not in the PDF); keep http(s)
    def repl(m):
        text, url = m.group(1), m.group(2)
        return m.group(0) if url.startswith(("http://", "https://")) else text
    md = re.sub(r"(?<!\!)\[([^\]]+)\]\(([^)\s]+)\)", repl, md)
    return md

mmd_count = 0
def render_mermaid(md):
    global mmd_count
    def repl(m):
        global mmd_count
        src = m.group(1)
        h = hashlib.sha1(src.encode()).hexdigest()[:12]
        png = WORK / "img" / f"{h}.png"
        if not png.exists():
            f = WORK / "img" / f"{h}.mmd"; f.write_text(src)
            r = subprocess.run(["mmdc", "-i", str(f), "-o", str(png), "-p", "/tmp/puppeteer.json", "-s", "2", "-b", "white", "-w", "1100"],
                               capture_output=True, text=True)
            if r.returncode != 0 or not png.exists():
                print("mermaid failed:", r.stderr[-200:], file=sys.stderr)
                return "```\n" + src + "\n```"
        mmd_count += 1
        return f"\n![Diagram]({png})\n"
    return re.sub(r"```mermaid\n(.*?)```", repl, md, flags=re.S)

def clean(md):
    for k, v in EMOJI.items():
        md = md.replace(k, v)
    md = re.sub(r"[\U0001F300-\U0001FAFF☀-➿️]", "", md)  # any other pictograph
    return strip_links(md)

def numkey(p):
    return int(re.search(r"task-(\d+)", p.name).group(1))

parts = []
parts.append((HERE / "front-matter.md").read_text())
parts.append("\n\n<div class='pagebreak'></div>\n\n# Part B — Phase reviews and task notes\n\n"
             "For each phase: the **phase review** (what was built, test evidence, acceptance criteria with honest status, open items), "
             "then the **thirteen-step teaching note** of every task (concept, architecture, workflow, technology, files, code, "
             "important code explained, run, expected output, debugging, test, connection to the next module, GitHub workflow, "
             "and the honest limits).\n")
for n in range(12):
    parts.append(f"\n\n<div class='pagebreak'></div>\n\n# Phase {n} — {TITLES[n]}\n")
    rev = ROOT / "docs" / f"PHASE_{n}_REVIEW.md"
    if rev.exists():
        parts.append(demote(rev.read_text(), 1))
    for p in sorted((ROOT / "docs" / "learning").glob(f"phase-{n}-task-*.md"), key=numkey):
        parts.append("\n\n<div class='pagebreak'></div>\n\n" + demote(p.read_text(), 1))

readme = (ROOT / "README.md").read_text()
a = readme.index("## Known limitations"); b = readme.index("## Security & Legal Baseline")
parts.append("\n\n<div class='pagebreak'></div>\n\n# Part C — Known limitations\n\n" + demote(readme[a:b], 0).replace("## Known limitations", "", 1).replace("---", ""))

ENTRIES = [(1, "Part A — Overview and how to use this book"), (2, "A.1 What this book is"), (2, "A.2 PodClass in one page"),
           (2, "A.3 Status at a glance"), (2, "A.4 Interview questions and model answers"), (2, "A.5 Glossary"),
           (1, "Part B — Phase reviews and task notes")] + [(2, f"Phase {n} — {TITLES[n]}") for n in range(12)] + [(1, "Part C — Known limitations")]
PAGES = {}
if (WORK / "pages.json").exists() and os.environ.get("PACK_PASS") == "2":
    import json; PAGES = json.loads((WORK / "pages.json").read_text())
rows = "".join(f"<tr><td class='l{lv}'>{t}</td><td class='pg'>{PAGES.get(t, '000')}</td></tr>" for lv, t in ENTRIES)
contents = "\n<h1 class='contents'>Contents</h1>\n<table class='toc'>" + rows + "</table>\n<p class='small'>The PDF also has clickable bookmarks. Every task note ends with the interview questions for that task.</p>\n<div class='pagebreak'></div>\n<p class='marker'>Start of the book</p>\n"
parts.insert(0, contents)
md = clean(render_mermaid("\n".join(parts)))
(WORK / "book.md").write_text(md)
print("markdown chars:", len(md), "diagrams:", mmd_count)

css = """
body { font-family: 'DejaVu Sans', 'Noto Sans', sans-serif; font-size: 10.5pt; line-height: 1.45; color: #1b1f24; }
h1 { font-size: 22pt; color: #14213d; margin-top: 0; }
h2 { font-size: 15pt; color: #1c5d7a; border-bottom: 1px solid #c9d3de; padding-bottom: 3px; margin-top: 22px; }
h3 { font-size: 12.5pt; color: #14213d; margin-top: 16px; }
h4 { font-size: 11pt; }
code { font-family: 'DejaVu Sans Mono', monospace; font-size: 8.8pt; background: #eef1f5; padding: 0 2px; }
pre { background: #f3f5f8; border: 1px solid #d8dde4; padding: 8px; font-size: 8.3pt; white-space: pre-wrap; word-wrap: break-word; page-break-inside: avoid; }
pre code { background: none; padding: 0; }
table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 9pt; page-break-inside: auto; }
tr { page-break-inside: avoid; }
th { background: #14213d; color: #fff; text-align: left; padding: 4px 6px; }
td { border: 1px solid #d0d7e0; padding: 4px 6px; vertical-align: top; }
img { max-width: 100%; }
blockquote { border-left: 3px solid #c9d3de; margin-left: 0; padding-left: 10px; color: #4a5565; }
.pagebreak { page-break-after: always; }
th code { background: transparent; color: #fff; }
table.toc { font-size: 11pt; } table.toc td { vertical-align: bottom; border: none; border-bottom: 1px dotted #b8c2cf; padding: 3px 4px; } table.toc td.l1 { font-weight: bold; padding-top: 10px; } table.toc td.l2 { padding-left: 22px; } table.toc td.pg { text-align: right; width: 40px; }
h1.contents { font-size: 22pt; margin-bottom: 6px; } p.marker { font-size: 6pt; color: #fff; margin: 0; } p.small { font-size: 9pt; color: #4a5565; }
header#title-block-header h1.title { font-size: 30pt; }
"""
(WORK / "book.css").write_text(css)
title = HERE / "title.md"
subprocess.run(["pandoc", "-f", "gfm+pipe_tables", "-t", "html5", "--standalone", "--metadata",
                "title=PodClass Study Guide", "--metadata", "subtitle=AI interactive audio tutor: design, build, testing and honest limits (Phases 0–11)",
                "--metadata", "author=Interview preparation pack, generated from the project repository, 14 December 2026",
                "--metadata", "lang=en", "--css", str(WORK / "book.css"), "--embed-resources", "--resource-path", str(WORK),
                "-o", str(WORK / "book.html"), str(WORK / "book.md")], check=True)
subprocess.run(["wkhtmltopdf", "--quiet", "--enable-local-file-access", "--page-size", "A4", "-T", "18mm", "-B", "18mm", "-L", "16mm", "-R", "16mm",
                "--footer-center", "PodClass Study Guide — page [page] of [topage]", "--footer-font-size", "8", "--footer-spacing", "6",
                str(WORK / "book.html"), str(HERE / "PodClass-Study-Guide.pdf")], check=False)

import json, io
from pypdf import PdfReader, PdfWriter
from reportlab.pdfgen import canvas
pdf = HERE / "PodClass-Study-Guide.pdf"
reader = PdfReader(str(pdf)); n = len(reader.pages)
texts = [(p.extract_text() or "").replace("\t", " ") for p in reader.pages]
start = next((i for i, t in enumerate(texts) if "Start of the book" in t), 1)
found = {}
for lv, t in ENTRIES:
    for i in range(start, n):
        head = " ".join(l.strip() for l in texts[i].splitlines())
        if t in head.replace("  ", " "):
            found[t] = i; break
(WORK / "pages.json").write_text(json.dumps({t: i + 1 for t, i in found.items()}))
missing = [t for _, t in ENTRIES if t not in found]
if missing: print("headings not found:", missing)
if os.environ.get("PACK_PASS") == "2":
    w = PdfWriter()
    for i, pg in enumerate(reader.pages):
        np_ = w.add_page(pg)
        if i > 0:
            buf = io.BytesIO(); w_, h_ = float(pg.mediabox.width), float(pg.mediabox.height)
            c = canvas.Canvas(buf, pagesize=(w_, h_)); c.setFont("Helvetica", 8); c.setFillGray(0.4)
            c.drawCentredString(w_ / 2, 24, f"PodClass Study Guide  -  page {i + 1} of {n}"); c.save(); buf.seek(0)
            np_.merge_page(PdfReader(buf).pages[0])
            np_.compress_content_streams(level=9)
    w.add_metadata({"/Title": "PodClass Study Guide", "/Author": "Generated from the PodClass repository", "/Subject": "Interview preparation: Phases 0-11"})
    for lv, t in ENTRIES:
        if t in found: w.add_outline_item(t, found[t])
    w.compress_identical_objects(remove_identicals=True, remove_orphans=True)
    with open(pdf, "wb") as f: w.write(f)
print("pdf:", pdf.stat().st_size, "pages:", n)
