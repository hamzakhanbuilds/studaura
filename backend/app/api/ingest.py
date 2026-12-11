"""Document ingestion API endpoint."""

import logging
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, Request, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.core.storage import save_source_and_chunks
from app.ingestion.registry import PluginRegistry, UnsupportedFileTypeError
from app.retrieval.vector_store import VectorStore

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["ingestion"])


class LowConfidenceWarning(BaseModel):
    """Warning emitted when an OCR-extracted chunk falls below the confidence threshold."""

    page_number: int
    paragraph_index: int
    ocr_confidence: float
    text_preview: str


class IngestResponse(BaseModel):
    """Response payload returned after document ingestion."""

    source_id: str
    file_name: str
    file_type: str
    chunk_count: int
    low_confidence_warnings: list[LowConfidenceWarning]
    warnings: list[str]


@router.post("/ingest", response_model=IngestResponse)
async def ingest_document(
    request: Request,
    file: Annotated[UploadFile, File()],
) -> IngestResponse:
    """Upload a document, extract provenance-preserving chunks, and persist to SQLite."""
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file must have a filename.",
        )
    payload = await file.read()
    return await ingest_payload(
        request,
        file_name=Path(file.filename).name,
        mime_type=file.content_type or "",
        payload=payload,
    )


async def ingest_payload(
    request: Request,
    *,
    file_name: str,
    mime_type: str,
    payload: bytes,
) -> IngestResponse:
    """Run the shared ingestion pipeline on raw bytes (uploads and bundled samples)."""
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()
    registry: PluginRegistry | None = getattr(request.app.state, "plugin_registry", None)
    if registry is None:
        registry = PluginRegistry.discover()

    extension = Path(file_name).suffix.lower()

    try:
        plugin = registry.get_plugin(mime_type=mime_type, extension=extension)
    except UnsupportedFileTypeError as exc:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=str(exc),
        ) from exc

    if not payload:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(payload) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_BYTES} bytes.",
        )

    source_id = str(uuid4())
    uploads_dir = settings.DATA_DIR / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)
    saved_path = uploads_dir / f"{source_id}{extension}"
    saved_path.write_bytes(payload)
    try:
        # Parsing and OCR are CPU-bound; run them off the event loop so other
        # requests (health checks, queries) stay responsive during big uploads.
        chunks = await run_in_threadpool(
            plugin.extract, saved_path, source_id=source_id, file_name=file_name
        )
    except Exception as exc:
        saved_path.unlink(missing_ok=True)
        logger.warning("Extraction failed for file=%s: %s", file_name, exc)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Could not read '{file_name}'. The file may be corrupted or password-protected."
            ),
        ) from exc

    file_type = chunks[0].file_type if chunks else (extension.lstrip(".") or "unknown")
    try:
        save_source_and_chunks(
            settings.sqlite_path,
            source_id=source_id,
            file_name=file_name,
            file_type=file_type,
            file_size_bytes=len(payload),
            chunks=chunks,
        )
    except Exception:
        saved_path.unlink(missing_ok=True)
        raise

    warnings: list[str] = []
    qdrant_client = getattr(request.app.state, "qdrant_client", None)
    vector_store: VectorStore | None = getattr(request.app.state, "vector_store", None)
    if vector_store is None and qdrant_client is not None:
        vector_store = VectorStore(
            qdrant_client,
            ollama_base_url=settings.OLLAMA_BASE_URL,
            embedding_model=settings.EMBEDDING_MODEL,
        )
    if chunks and vector_store is not None:
        try:
            await run_in_threadpool(vector_store.index_chunks, chunks)
        except Exception as exc:
            logger.warning("Vector indexing skipped (Ollama unavailable): %s", exc)
            warnings.append(
                "Dense vector indexing skipped because Ollama embeddings are unavailable."
            )

    low_conf_warnings = [
        LowConfidenceWarning(
            page_number=chunk.page_number,
            paragraph_index=chunk.paragraph_index,
            ocr_confidence=chunk.ocr_confidence,
            text_preview=chunk.text[:80],
        )
        for chunk in chunks
        if chunk.ocr_confidence is not None
        and chunk.ocr_confidence < settings.OCR_CONFIDENCE_THRESHOLD
    ]

    if not chunks:
        warnings.append("No text could be extracted from the uploaded file.")
    if low_conf_warnings:
        warnings.append(
            f"{len(low_conf_warnings)} OCR chunk(s) fell below confidence threshold "
            f"{settings.OCR_CONFIDENCE_THRESHOLD:.2f} and may need human review."
        )

    logger.info(
        "Ingested source_id=%s file=%s chunks=%d low_conf=%d",
        source_id,
        file_name,
        len(chunks),
        len(low_conf_warnings),
    )

    return IngestResponse(
        source_id=source_id,
        file_name=file_name,
        file_type=file_type,
        chunk_count=len(chunks),
        low_confidence_warnings=low_conf_warnings,
        warnings=warnings,
    )
