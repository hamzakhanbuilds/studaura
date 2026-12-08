# Phase 4: Split-Pane Citation UI, Bilingual Bridge & Anki Export

## Goal
Deliver a fast, student-friendly Next.js interface where clicking any citation jumps directly to and highlights the exact source page/paragraph, paired with bilingual concept bridging and one-click Anki `.apkg` export.

## Tasks

1. **Split-Pane Workspace (`frontend/src/app/workspace/`):**
   - Left pane: Document library + `pdfjs-dist` viewer (or slide/OCR text viewer) with page navigation and bounding-box/text highlight overlay.
   - Right pane: Streaming Q&A chat with inline `[cN]` citation pills. Clicking `[cN]` scrolls the left pane to `page_number` and highlights the exact cited span.
   - Clear visual badge when a query is refused (`Unverified / Not in Sources`) or when OCR confidence on a source page was low.
2. **Bilingual Concept Bridge (`backend/app/api/query.py` + UI toggle):**
   - Add an optional `target_language` parameter (e.g., `hi` for Hindi) that keeps technical terms in English while explaining the intuition in the student's preferred language, still bound by the citation gate.
3. **One-Click Anki `.apkg` Export (`backend/app/export/anki.py`):**
   - Use `genanki` to convert verified Q&A pairs or highlighted concepts into a downloadable `.apkg` deck.
   - Include the source `file_name` and `page_number` on the back of every flashcard for provenance.
   - Expose `POST /api/export/anki` and a **"Export to Anki"** button in the UI.

## Acceptance Criteria

- Clicking a `[c1]` citation pill in the chat pane jumps the PDF viewer to the exact page and highlights the cited text.
- Toggling bilingual mode produces an intuition bridge while preserving English technical terms and citations.
- Clicking **Export to Anki** downloads a valid `.apkg` file that imports cleanly into Anki Desktop/AnkiDroid.
