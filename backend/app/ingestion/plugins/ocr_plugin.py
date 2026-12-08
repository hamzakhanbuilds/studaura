"""Offline OCR ingestion plugin powered by RapidOCR (ONNX Runtime)."""

from pathlib import Path
from typing import Any
from uuid import uuid4

from app.ingestion.base import IngestionPlugin
from app.ingestion.models import DocumentChunk

_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff", ".tif"}
_IMAGE_MIMES = {
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/bmp",
    "image/tiff",
}


def _polygon_to_bbox(box: Any) -> tuple[float, float, float, float] | None:
    """Convert a 4-point OCR polygon into an axis-aligned (x0, y0, x1, y1) tuple."""
    if not box or len(box) < 4:
        return None
    xs = [float(pt[0]) for pt in box]
    ys = [float(pt[1]) for pt in box]
    return (min(xs), min(ys), max(xs), max(ys))


class OCRPlugin(IngestionPlugin):
    """Extracts text and confidence scores from raster images using RapidOCR."""

    def __init__(self, engine: Any | None = None) -> None:
        self._engine = engine

    def _get_engine(self) -> Any:
        if self._engine is None:
            from rapidocr_onnxruntime import RapidOCR

            self._engine = RapidOCR()
        return self._engine

    def supports(self, mime_type: str, extension: str) -> bool:
        """Return True for supported raster image MIME types or extensions."""
        return mime_type in _IMAGE_MIMES or extension in _IMAGE_EXTENSIONS

    def extract_from_image_input(
        self,
        image_input: str | bytes | Path,
        *,
        source_id: str,
        file_name: str,
        file_type: str,
        page_number: int = 1,
    ) -> list[DocumentChunk]:
        """Run OCR on an image path or raw PNG/JPEG bytes and return DocumentChunks."""
        engine = self._get_engine()
        payload = str(image_input) if isinstance(image_input, Path) else image_input
        result, _ = engine(payload)
        if not result:
            return []

        chunks: list[DocumentChunk] = []
        paragraph_idx = 0
        for item in result:
            if len(item) < 3:
                continue
            box, raw_text, raw_conf = item[0], item[1], item[2]
            text = str(raw_text).strip()
            if not text:
                continue
            confidence = max(0.0, min(1.0, float(raw_conf)))
            chunks.append(
                DocumentChunk(
                    chunk_id=str(uuid4()),
                    source_id=source_id,
                    file_name=file_name,
                    file_type=file_type,
                    page_number=page_number,
                    paragraph_index=paragraph_idx,
                    bbox=_polygon_to_bbox(box),
                    text=text,
                    ocr_confidence=confidence,
                )
            )
            paragraph_idx += 1
        return chunks

    def extract(
        self,
        file_path: Path,
        source_id: str | None = None,
        file_name: str | None = None,
    ) -> list[DocumentChunk]:
        """Extract text chunks with OCR confidence from an image file."""
        resolved_source_id = self.resolve_source_id(source_id)
        resolved_name = file_name or file_path.name
        ext = file_path.suffix.lower().lstrip(".") or "image"
        return self.extract_from_image_input(
            file_path,
            source_id=resolved_source_id,
            file_name=resolved_name,
            file_type=ext,
            page_number=1,
        )
