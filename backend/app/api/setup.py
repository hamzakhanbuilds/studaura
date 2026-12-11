"""First-run help for students: a plain-language checklist and one-click sample notes."""

import logging
import sqlite3
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.api.ingest import IngestResponse, ingest_payload
from app.core.config import Settings, get_settings
from app.core.setup_status import SetupStatus, build_setup_status
from app.core.storage import check_ollama, table_exists

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["setup"])

SAMPLES_DIR = Path(__file__).resolve().parent.parent / "samples"


class SampleInfo(BaseModel):
    """A bundled sample file a student can load with one click."""

    sample_id: str
    title: str
    file_name: str


SAMPLES: dict[str, SampleInfo] = {
    "photosynthesis": SampleInfo(
        sample_id="photosynthesis",
        title="Photosynthesis (biology notes)",
        file_name="sample-photosynthesis-notes.md",
    ),
}


def _source_count(settings: Settings) -> int:
    if not table_exists(settings.sqlite_path, "sources"):
        return 0
    with sqlite3.connect(settings.sqlite_path) as conn:
        return int(conn.execute("SELECT COUNT(*) FROM sources").fetchone()[0])


def _find_source_by_name(settings: Settings, file_name: str) -> tuple[str, int] | None:
    if not table_exists(settings.sqlite_path, "sources"):
        return None
    with sqlite3.connect(settings.sqlite_path) as conn:
        row = conn.execute(
            "SELECT source_id, chunk_count FROM sources WHERE file_name = ? "
            "ORDER BY created_at DESC LIMIT 1",
            (file_name,),
        ).fetchone()
    return (str(row[0]), int(row[1])) if row else None


@router.get("/setup", response_model=SetupStatus)
async def setup_status(request: Request) -> SetupStatus:
    """Return the first-run checklist in everyday language."""
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()
    ollama = await run_in_threadpool(check_ollama, settings.OLLAMA_BASE_URL)
    return build_setup_status(
        backend_ok=True,
        ollama=ollama,
        chat_model=settings.CHAT_MODEL,
        embedding_model=settings.EMBEDDING_MODEL,
        source_count=_source_count(settings),
    )


@router.get("/samples", response_model=list[SampleInfo])
def list_samples() -> list[SampleInfo]:
    """List the sample notes that ship with StudAura."""
    return list(SAMPLES.values())


@router.post("/samples/{sample_id}", response_model=IngestResponse)
async def load_sample(request: Request, sample_id: str) -> IngestResponse:
    """Add a bundled sample through the normal ingestion pipeline (once)."""
    sample = SAMPLES.get(sample_id)
    if sample is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Sample '{sample_id}' does not exist.",
        )
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()
    existing = _find_source_by_name(settings, sample.file_name)
    if existing is not None:
        source_id, chunk_count = existing
        return IngestResponse(
            source_id=source_id,
            file_name=sample.file_name,
            file_type="md",
            chunk_count=chunk_count,
            low_confidence_warnings=[],
            warnings=[],
        )
    payload = (SAMPLES_DIR / sample.file_name).read_bytes()
    logger.info("Loading sample notes sample_id=%s", sample_id)
    return await ingest_payload(
        request, file_name=sample.file_name, mime_type="text/markdown", payload=payload
    )
