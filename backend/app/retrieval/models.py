"""Retrieval data models."""

from pydantic import BaseModel


class RetrievedChunk(BaseModel):
    """A document chunk returned by BM25, dense vector, or hybrid RRF retrieval."""

    chunk_id: str
    source_id: str
    file_name: str
    file_type: str = "unknown"
    page_number: int
    paragraph_index: int
    bbox: tuple[float, float, float, float] | None = None
    text: str
    bm25_rank: int | None = None
    vector_rank: int | None = None
    rrf_score: float = 0.0
