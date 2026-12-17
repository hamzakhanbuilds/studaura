"""Source library and original file serving API endpoints."""

import json
import logging
import sqlite3
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.core.storage import delete_source_records, table_exists
from app.core.suggestions import suggest_questions
from app.retrieval.vector_store import VectorStore

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/sources", tags=["sources"])

# Only these types are ever sent back as something a browser may display. Anything else
# (including a file someone named ".html" or ".svg") is sent as a plain download, so an
# uploaded file can never run as a web page on StudAura's own address.
_SAFE_INLINE_TYPES = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
}
_SAFE_FILE_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
}


class SourceSummary(BaseModel):
    """Metadata for an ingested study document."""

    source_id: str
    file_name: str
    file_type: str
    file_size_bytes: int
    chunk_count: int
    created_at: str


class DeleteSourceResponse(BaseModel):
    """Result of deleting an ingested document."""

    source_id: str
    deleted_chunks: int


class ChunkSummary(BaseModel):
    """Chunk provenance record returned for workspace viewing/highlighting."""

    chunk_id: str
    source_id: str
    file_name: str
    file_type: str
    page_number: int
    paragraph_index: int
    bbox: list[float] | None = None
    text: str
    ocr_confidence: float | None = None


@router.get("", response_model=list[SourceSummary])
def list_sources(request: Request) -> list[SourceSummary]:
    """List all ingested documents ordered by creation time descending."""
    settings: Settings = getattr(request.app.state, "settings", get_settings())
    if not table_exists(settings.sqlite_path, "sources"):
        return []
    with sqlite3.connect(settings.sqlite_path) as conn:
        rows = conn.execute(
            """
            SELECT source_id, file_name, file_type, file_size_bytes, chunk_count, created_at
            FROM sources
            ORDER BY created_at DESC
            """
        ).fetchall()
    return [
        SourceSummary(
            source_id=row[0],
            file_name=row[1],
            file_type=row[2],
            file_size_bytes=int(row[3]),
            chunk_count=int(row[4]),
            created_at=row[5],
        )
        for row in rows
    ]


@router.get("/{source_id}/chunks", response_model=list[ChunkSummary])
def get_source_chunks(request: Request, source_id: str) -> list[ChunkSummary]:
    """Return all chunks for a given source_id ordered by page and paragraph."""
    settings: Settings = getattr(request.app.state, "settings", get_settings())
    if not table_exists(settings.sqlite_path, "chunks"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Source '{source_id}' not found or has no chunks.",
        )
    with sqlite3.connect(settings.sqlite_path) as conn:
        rows = conn.execute(
            """
            SELECT chunk_id, source_id, file_name, file_type, page_number,
                   paragraph_index, bbox_json, text, ocr_confidence
            FROM chunks
            WHERE source_id = ?
            ORDER BY page_number ASC, paragraph_index ASC
            """,
            (source_id,),
        ).fetchall()

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Source '{source_id}' not found or has no chunks.",
        )

    return [
        ChunkSummary(
            chunk_id=row[0],
            source_id=row[1],
            file_name=row[2],
            file_type=row[3],
            page_number=int(row[4]),
            paragraph_index=int(row[5]),
            bbox=json.loads(row[6]) if row[6] else None,
            text=row[7],
            ocr_confidence=float(row[8]) if row[8] is not None else None,
        )
        for row in rows
    ]


@router.get("/{source_id}/suggestions", response_model=list[str])
def get_source_suggestions(request: Request, source_id: str) -> list[str]:
    """Suggest starter questions drawn from the words in one source."""
    settings: Settings = getattr(request.app.state, "settings", get_settings())
    if not table_exists(settings.sqlite_path, "chunks"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Source '{source_id}' not found.",
        )
    with sqlite3.connect(settings.sqlite_path) as conn:
        rows = conn.execute(
            "SELECT text FROM chunks WHERE source_id = ? "
            "ORDER BY page_number ASC, paragraph_index ASC",
            (source_id,),
        ).fetchall()
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Source '{source_id}' not found.",
        )
    return suggest_questions([str(row[0]) for row in rows])


@router.get("/{source_id}/file")
def get_source_file(request: Request, source_id: str) -> FileResponse:
    """Serve the original uploaded document for client-side PDF/image rendering."""
    settings: Settings = getattr(request.app.state, "settings", get_settings())
    if not table_exists(settings.sqlite_path, "sources"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Source '{source_id}' not found.",
        )
    with sqlite3.connect(settings.sqlite_path) as conn:
        row = conn.execute(
            "SELECT file_name FROM sources WHERE source_id = ?",
            (source_id,),
        ).fetchone()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Source '{source_id}' not found.",
        )

    file_name = str(row[0])
    ext = Path(file_name).suffix.lower()
    upload_path = settings.DATA_DIR / "uploads" / f"{source_id}{ext}"
    if not upload_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Original uploaded file not found on disk.",
        )

    inline_type = _SAFE_INLINE_TYPES.get(ext)
    return FileResponse(
        path=upload_path,
        media_type=inline_type or "application/octet-stream",
        filename=file_name,
        content_disposition_type="inline" if inline_type else "attachment",
        headers=_SAFE_FILE_HEADERS,
    )


@router.delete("/{source_id}", response_model=DeleteSourceResponse)
def delete_source(request: Request, source_id: str) -> DeleteSourceResponse:
    """Delete a document: SQLite rows, FTS5 rows, Qdrant vectors, and the uploaded file."""
    settings: Settings = getattr(request.app.state, "settings", get_settings())

    file_name: str | None = None
    if table_exists(settings.sqlite_path, "sources"):
        with sqlite3.connect(settings.sqlite_path) as conn:
            row = conn.execute(
                "SELECT file_name FROM sources WHERE source_id = ?", (source_id,)
            ).fetchone()
        file_name = str(row[0]) if row else None

    deleted_chunks = delete_source_records(settings.sqlite_path, source_id)
    if deleted_chunks is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Source '{source_id}' not found.",
        )

    vector_store = getattr(request.app.state, "vector_store", None)
    qdrant_client = getattr(request.app.state, "qdrant_client", None)
    if vector_store is None and qdrant_client is not None:
        vector_store = VectorStore(qdrant_client)
    if vector_store is not None:
        try:
            vector_store.delete_source(source_id)
        except Exception as exc:  # vectors are a cache; SQLite is the source of truth
            logger.warning("Could not delete vectors for source_id=%s: %s", source_id, exc)

    if file_name is not None:
        upload_path = settings.DATA_DIR / "uploads" / f"{source_id}{Path(file_name).suffix.lower()}"
        upload_path.unlink(missing_ok=True)

    logger.info("Deleted source_id=%s chunks=%d", source_id, deleted_chunks)
    return DeleteSourceResponse(source_id=source_id, deleted_chunks=deleted_chunks)
