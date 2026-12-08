"""PowerPoint (.pptx) ingestion plugin preserving slide and paragraph provenance."""

from pathlib import Path
from uuid import uuid4

from pptx import Presentation

from app.ingestion.base import IngestionPlugin
from app.ingestion.models import DocumentChunk

_PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"


class PPTXPlugin(IngestionPlugin):
    """Extracts slide text, tables, and speaker notes mapped to slide_index."""

    def supports(self, mime_type: str, extension: str) -> bool:
        """Return True for .pptx presentations."""
        return mime_type == _PPTX_MIME or extension == ".pptx"

    def extract(
        self,
        file_path: Path,
        source_id: str | None = None,
        file_name: str | None = None,
    ) -> list[DocumentChunk]:
        """Extract DocumentChunks from each slide with page_number = 1-based slide index."""
        resolved_source_id = self.resolve_source_id(source_id)
        resolved_name = file_name or file_path.name
        presentation = Presentation(str(file_path))

        chunks: list[DocumentChunk] = []
        for slide_idx, slide in enumerate(presentation.slides):
            page_number = slide_idx + 1
            paragraph_idx = 0

            def add_chunk(raw_text: str, slide_num: int = page_number) -> None:
                nonlocal paragraph_idx
                cleaned = raw_text.strip()
                if not cleaned:
                    return
                chunks.append(
                    DocumentChunk(
                        chunk_id=str(uuid4()),
                        source_id=resolved_source_id,
                        file_name=resolved_name,
                        file_type="pptx",
                        page_number=slide_num,
                        paragraph_index=paragraph_idx,
                        text=cleaned,
                    )
                )
                paragraph_idx += 1

            for shape in slide.shapes:
                if shape.has_text_frame:
                    for paragraph in shape.text_frame.paragraphs:
                        add_chunk(paragraph.text)
                if shape.has_table:
                    for row in shape.table.rows:
                        row_text = " | ".join(
                            cell.text.strip() for cell in row.cells if cell.text.strip()
                        )
                        add_chunk(row_text)

            if slide.has_notes_slide and slide.notes_slide.notes_text_frame is not None:
                notes_text = slide.notes_slide.notes_text_frame.text.strip()
                if notes_text:
                    add_chunk(f"[Speaker Notes] {notes_text}")

        return chunks
