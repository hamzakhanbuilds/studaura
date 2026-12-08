"""Core provenance schema for ingested document chunks."""

from datetime import UTC, datetime

from pydantic import BaseModel, Field


class DocumentChunk(BaseModel):
    """Normalized text chunk with immutable source, page, and paragraph provenance."""

    chunk_id: str
    source_id: str
    file_name: str
    file_type: str
    page_number: int = Field(ge=1)
    paragraph_index: int = Field(ge=0)
    bbox: tuple[float, float, float, float] | None = None
    text: str = Field(min_length=1)
    ocr_confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
