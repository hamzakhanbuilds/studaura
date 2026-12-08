"""Tests for OCRPlugin."""

from pathlib import Path

from PIL import Image, ImageDraw

from app.ingestion.plugins.ocr_plugin import OCRPlugin


def test_ocr_plugin_extracts_text_and_confidence_with_mock_engine(tmp_path: Path) -> None:
    """OCRPlugin should normalize bounding boxes and clamp confidence values."""
    img_path = tmp_path / "notes.png"
    Image.new("RGB", (200, 100), color="white").save(img_path)

    fake_result = [
        [[[10, 20], [180, 20], [180, 50], [10, 50]], "Bayes theorem", 0.94],
        [[[10, 60], [180, 60], [180, 90], [10, 90]], "P(A|B) = P(B|A)P(A)/P(B)", 0.62],
    ]
    plugin = OCRPlugin(engine=lambda _: (fake_result, 0.01))
    chunks = plugin.extract(img_path, source_id="src-ocr-1")

    assert len(chunks) == 2
    assert chunks[0].page_number == 1
    assert chunks[0].paragraph_index == 0
    assert chunks[0].bbox == (10.0, 20.0, 180.0, 50.0)
    assert chunks[0].ocr_confidence == 0.94
    assert chunks[1].paragraph_index == 1
    assert chunks[1].ocr_confidence == 0.62


def test_ocr_plugin_real_rapidocr_on_generated_image(tmp_path: Path) -> None:
    """OCRPlugin should run RapidOCR offline on a generated PNG without errors."""
    img_path = tmp_path / "sample.png"
    img = Image.new("RGB", (640, 160), color="white")
    draw = ImageDraw.Draw(img)
    draw.text((40, 60), "VERISCHOLAR 2026", fill="black")
    img.save(img_path)

    plugin = OCRPlugin()
    chunks = plugin.extract(img_path, source_id="src-ocr-real")

    assert isinstance(chunks, list)
    for chunk in chunks:
        assert chunk.source_id == "src-ocr-real"
        assert chunk.ocr_confidence is not None
        assert 0.0 <= chunk.ocr_confidence <= 1.0
