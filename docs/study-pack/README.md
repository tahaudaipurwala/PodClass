# Study pack

Built from `docs/learning/*`, the phase reviews and `front-matter.md`.

- `PodClass-Study-Guide.pdf` - study guide (interview Q&A, glossary, all lesson notes).
- `PodClass-Interview-Deck.pptx` - 28-slide interview deck with speaker notes.

Rebuild:

    python3 build_pdf.py              # pass 1
    PACK_PASS=2 python3 build_pdf.py  # pass 2: page numbers, bookmarks
    node build_deck.js

Needs pandoc, wkhtmltopdf, mmdc, pypdf, pptxgenjs. Status in both files is honest: Phases 0-5 complete, 6-11 built with open items.
