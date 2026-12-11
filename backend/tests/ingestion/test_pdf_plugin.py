"""Tests for PDFPlugin including multi-page extraction and scanned-page OCR fallback."""

from pathlib import Path
from unittest.mock import MagicMock

import fitz
from PIL import Image, ImageDraw

from app.ingestion.models import DocumentChunk
from app.ingestion.plugins.ocr_plugin import OCRPlugin
from app.ingestion.plugins.pdf_plugin import PDFPlugin


def test_pdf_plugin_extracts_multipage_provenance(tmp_path: Path) -> None:
    """PDFPlugin should preserve page_number, paragraph_index, and bbox on text PDFs."""
    pdf_path = tmp_path / "lecture.pdf"
    doc = fitz.open()

    page1 = doc.new_page()
    page1.insert_text((72, 72), "Page one first paragraph about thermodynamics.")
    page1.insert_text((72, 140), "Page one second paragraph about entropy.")

    page2 = doc.new_page()
    page2.insert_text((72, 72), "Page two discusses Maxwell relations.")
    doc.save(pdf_path)
    doc.close()

    plugin = PDFPlugin()
    chunks = plugin.extract(pdf_path, source_id="src-pdf-1")

    assert len(chunks) >= 3
    assert all(c.source_id == "src-pdf-1" for c in chunks)
    assert all(c.file_name == "lecture.pdf" for c in chunks)
    assert all(c.file_type == "pdf" for c in chunks)
    assert all(c.bbox is not None and len(c.bbox) == 4 for c in chunks)
    assert any(c.page_number == 1 and "thermodynamics" in c.text for c in chunks)
    assert any(c.page_number == 2 and "Maxwell" in c.text for c in chunks)

    page1_indices = [c.paragraph_index for c in chunks if c.page_number == 1]
    assert page1_indices == list(range(len(page1_indices)))


def test_pdf_plugin_triggers_ocr_fallback_on_scanned_page(tmp_path: Path) -> None:
    """Image-only PDF pages should automatically route through OCR fallback."""
    img_path = tmp_path / "scan_page.png"
    img = Image.new("RGB", (600, 200), color="white")
    draw = ImageDraw.Draw(img)
    draw.text((20, 80), "Scanned formula E = mc^2", fill="black")
    img.save(img_path)

    scanned_pdf_path = tmp_path / "scanned.pdf"
    doc = fitz.open()
    page = doc.new_page(width=600, height=200)
    page.insert_image(fitz.Rect(0, 0, 600, 200), filename=str(img_path))
    doc.save(scanned_pdf_path)
    doc.close()

    mock_ocr = MagicMock(spec=OCRPlugin)
    mock_ocr.extract_from_image_input.return_value = [
        DocumentChunk(
            chunk_id="ocr-1",
            source_id="src-scan-1",
            file_name="scanned.pdf",
            file_type="pdf",
            page_number=1,
            paragraph_index=0,
            bbox=(10.0, 20.0, 200.0, 60.0),
            text="Scanned formula E = mc^2",
            ocr_confidence=0.88,
        )
    ]

    plugin = PDFPlugin(ocr_plugin=mock_ocr)
    chunks = plugin.extract(scanned_pdf_path, source_id="src-scan-1")

    mock_ocr.extract_from_image_input.assert_called_once()
    assert len(chunks) == 1
    assert chunks[0].page_number == 1
    assert chunks[0].ocr_confidence == 0.88
    assert "Scanned formula" in chunks[0].text


def test_pdf_ocr_fallback_bbox_is_converted_to_pdf_points(tmp_path: Path) -> None:
    """OCR runs on a raster rendered at ocr_dpi, but highlights are drawn in PDF points.

    Without rescaling, a highlight on a scanned page lands about 2.8x too far down/right.
    """
    scanned_pdf_path = tmp_path / "scanned.pdf"
    doc = fitz.open()
    page = doc.new_page(width=600, height=200)
    page.draw_rect(fitz.Rect(10, 10, 50, 50), fill=(0, 0, 0))  # vector only, no text
    doc.save(scanned_pdf_path)
    doc.close()

    mock_ocr = MagicMock(spec=OCRPlugin)
    mock_ocr.extract_from_image_input.return_value = [
        DocumentChunk(
            chunk_id="ocr-1",
            source_id="src-scan-1",
            file_name="scanned.pdf",
            file_type="pdf",
            page_number=1,
            paragraph_index=0,
            bbox=(200.0, 200.0, 400.0, 300.0),  # pixels at 200 DPI
            text="Scanned heading",
            ocr_confidence=0.9,
        )
    ]

    chunks = PDFPlugin(ocr_plugin=mock_ocr, ocr_dpi=200).extract(scanned_pdf_path)

    assert chunks[0].bbox == (72.0, 72.0, 144.0, 108.0)
