# Phase 1: Messy Document Ingestion Plugins

## Goal
Build a modular `IngestionPlugin` architecture capable of parsing real-world student materials—textbook PDFs, lecture slides (`.pptx`), and scanned/handwritten notes—while preserving exact page, paragraph, and bounding-box provenance.

## Tasks

1. **Core Provenance Schema (`backend/app/ingestion/models.py`):**
   - Define `DocumentChunk` (Pydantic): `chunk_id`, `source_id`, `file_name`, `file_type`, `page_number`, `paragraph_index`, `bbox` (optional), `text`, `ocr_confidence` (optional float), `created_at`.
2. **Plugin Interface & Registry (`backend/app/ingestion/base.py`, `registry.py`):**
   - Define `IngestionPlugin` ABC with `supports(mime_type: str, extension: str) -> bool` and `extract(file_path: Path) -> list[DocumentChunk]`.
   - Auto-discover plugins in `backend/app/ingestion/plugins/`.
3. **Built-In Plugins (`backend/app/ingestion/plugins/`):**
   - `pdf_plugin.py`: Use `pymupdf` (`fitz`) to extract text blocks per page with exact `page_number`, `paragraph_index`, and `bbox`. Detect scanned/image-only pages automatically and route them to OCR fallback.
   - `pptx_plugin.py`: Use `python-pptx` to extract slide titles, bullet text, and speaker notes mapped to `page_number = slide_index`.
   - `ocr_plugin.py`: Use `tesseract` / `pytesseract` (or `rapidocr-onnxruntime` for zero-system-dependency offline OCR) to extract text from `.png`/`.jpg`/scanned PDFs with `ocr_confidence`.
4. **Ingestion API (`backend/app/api/ingest.py`):**
   - `POST /api/ingest` accepts multipart file upload, validates size/type, runs the matching plugin, stores source metadata in SQLite, and returns chunk count + any low-confidence OCR warnings for human review.

## Acceptance Criteria

- Uploading a multi-page PDF, a `.pptx` deck, and a scanned image produces `DocumentChunk` records with accurate `page_number` and `paragraph_index`.
- Scanned PDFs automatically trigger OCR fallback without failing silently.
- `backend/tests/ingestion/` achieves full coverage of all three plugins using small test fixtures.
