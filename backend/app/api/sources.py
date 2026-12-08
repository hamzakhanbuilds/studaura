"""Source library and original file serving API endpoints."""

import json
import sqlite3
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.core.config import Settings, get_settings

router = APIRouter(prefix="/api/sources", tags=["sources"])


class SourceSummary(BaseModel):
    """Metadata for an ingested study document."""

    source_id: str
    file_name: str
    file_type: str
    file_size_bytes: int
    chunk_count: int
    created_at: str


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
    if not settings.sqlite_path.exists():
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


@router.get("/{source_id}/file")
def get_source_file(request: Request, source_id: str) -> FileResponse:
    """Serve the original uploaded document for client-side PDF/image rendering."""
    settings: Settings = getattr(request.app.state, "settings", get_settings())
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

    media_type = "application/pdf" if ext == ".pdf" else "application/octet-stream"
    return FileResponse(path=upload_path, media_type=media_type, filename=file_name)
