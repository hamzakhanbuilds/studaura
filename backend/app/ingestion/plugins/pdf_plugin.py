"""PDF ingestion plugin with automatic OCR fallback for scanned pages."""

import logging
from pathlib import Path
from uuid import uuid4

import fitz  # PyMuPDF

from app.ingestion.base import IngestionPlugin
from app.ingestion.models import DocumentChunk
from app.ingestion.plugins.ocr_plugin import OCRPlugin

logger = logging.getLogger(__name__)


class PDFPlugin(IngestionPlugin):
    """Extracts text blocks per PDF page with bbox provenance and OCR fallback."""

    def __init__(self, ocr_plugin: OCRPlugin | None = None, ocr_dpi: int = 200) -> None:
        self._ocr_plugin = ocr_plugin or OCRPlugin()
        self._ocr_dpi = ocr_dpi

    def _to_pdf_points(self, chunk: DocumentChunk) -> DocumentChunk:
        """Rescale an OCR bbox from rendered-pixel space to PDF point space (72 per inch).

        Text-layer bboxes from PyMuPDF are already in points, and the viewer draws every
        highlight in points, so OCR boxes must use the same coordinate system.
        """
        if chunk.bbox is None:
            return chunk
        factor = 72.0 / float(self._ocr_dpi)
        x0, y0, x1, y1 = chunk.bbox
        scaled = (
            round(x0 * factor, 2),
            round(y0 * factor, 2),
            round(x1 * factor, 2),
            round(y1 * factor, 2),
        )
        return chunk.model_copy(update={"bbox": scaled})

    def supports(self, mime_type: str, extension: str) -> bool:
        """Return True for PDF documents."""
        return mime_type == "application/pdf" or extension == ".pdf"

    def extract(
        self,
        file_path: Path,
        source_id: str | None = None,
        file_name: str | None = None,
    ) -> list[DocumentChunk]:
        """Extract DocumentChunks from each PDF page, falling back to OCR on scanned pages."""
        resolved_source_id = self.resolve_source_id(source_id)
        resolved_name = file_name or file_path.name
        chunks: list[DocumentChunk] = []

        with fitz.open(file_path) as doc:
            for page_idx, page in enumerate(doc):
                page_number = page_idx + 1
                blocks = page.get_text("blocks")
                page_chunks: list[DocumentChunk] = []

                paragraph_idx = 0
                for block in blocks:
                    # block tuple: (x0, y0, x1, y1, text, block_no, block_type)
                    block_type = block[6]
                    if block_type != 0:
                        continue
                    text = str(block[4]).strip()
                    if not text:
                        continue
                    bbox = (float(block[0]), float(block[1]), float(block[2]), float(block[3]))
                    page_chunks.append(
                        DocumentChunk(
                            chunk_id=str(uuid4()),
                            source_id=resolved_source_id,
                            file_name=resolved_name,
                            file_type="pdf",
                            page_number=page_number,
                            paragraph_index=paragraph_idx,
                            bbox=bbox,
                            text=text,
                        )
                    )
                    paragraph_idx += 1

                if not page_chunks:
                    logger.info(
                        "No embedded text on PDF page %d of %s; running OCR fallback",
                        page_number,
                        resolved_name,
                    )
                    pixmap = page.get_pixmap(dpi=self._ocr_dpi)
                    png_bytes = pixmap.tobytes("png")
                    ocr_chunks = self._ocr_plugin.extract_from_image_input(
                        png_bytes,
                        source_id=resolved_source_id,
                        file_name=resolved_name,
                        file_type="pdf",
                        page_number=page_number,
                    )
                    page_chunks = [self._to_pdf_points(chunk) for chunk in ocr_chunks]

                chunks.extend(page_chunks)

        return chunks
