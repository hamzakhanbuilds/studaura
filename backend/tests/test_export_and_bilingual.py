"""Tests for Phase 4 Anki .apkg export, bilingual concept bridging, and sources API."""

import io
import zipfile
from pathlib import Path

import fitz
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.export.anki import AnkiCardInput, build_anki_deck_bytes
from app.generation.prompt import build_grounded_messages
from app.main import create_app
from app.retrieval.models import RetrievedChunk


def test_build_anki_deck_produces_valid_apkg() -> None:
    """build_anki_deck_bytes should return a valid ZIP .apkg with Anki SQLite collection."""
    cards = [
        AnkiCardInput(
            question="What is the First Law of Thermodynamics?",
            answer="dU = Q - W",
            file_name="thermodynamics.pdf",
            page_number=1,
            paragraph_index=0,
        )
    ]
    apkg_bytes = build_anki_deck_bytes("Physics Deck", cards)
    assert len(apkg_bytes) > 0

    with zipfile.ZipFile(io.BytesIO(apkg_bytes), "r") as zf:
        names = set(zf.namelist())
        assert "media" in names
        assert any(name.startswith("collection.anki2") for name in names)


def test_export_anki_endpoint(tmp_path: Path, monkeypatch) -> None:
    """POST /api/export/anki should return a downloadable .apkg file."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    try:
        app = create_app()
        with TestClient(app) as client:
            resp = client.post(
                "/api/export/anki",
                json={
                    "deck_name": "Exam Prep",
                    "cards": [
                        {
                            "question": "Define entropy.",
                            "answer": "Entropy measures disorder in an isolated system.",
                            "file_name": "thermo.pdf",
                            "page_number": 2,
                            "paragraph_index": 1,
                        }
                    ],
                },
            )

        assert resp.status_code == 200
        assert "verischolar-deck.apkg" in resp.headers["content-disposition"]
        with zipfile.ZipFile(io.BytesIO(resp.content), "r") as zf:
            assert "media" in zf.namelist()
    finally:
        get_settings.cache_clear()


def test_bilingual_prompt_preserves_english_terms_and_citations() -> None:
    """build_grounded_messages with target_language should include bilingual instructions."""
    chunks = [
        RetrievedChunk(
            chunk_id="c1",
            source_id="s1",
            file_name="ml.pdf",
            page_number=1,
            paragraph_index=0,
            text="Gradient descent minimizes loss.",
        )
    ]
    messages = build_grounded_messages(
        "Explain gradient descent",
        chunks,
        target_language="hi",
    )
    system_prompt = messages[0]["content"]
    assert "target language: hi" in system_prompt
    assert "keeping all technical terms" in system_prompt
    assert "[cN]" in system_prompt


def test_sources_endpoints_list_chunks_and_serve_file(tmp_path: Path, monkeypatch) -> None:
    """GET /api/sources, /chunks, and /file should return ingested document data."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    pdf_buf = io.BytesIO()
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Eigenvalues satisfy Av = lambda v.")
    doc.save(pdf_buf)
    doc.close()

    try:
        app = create_app()
        with TestClient(app) as client:
            ingest_resp = client.post(
                "/api/ingest",
                files={"file": ("linalg.pdf", pdf_buf.getvalue(), "application/pdf")},
            )
            assert ingest_resp.status_code == 200
            source_id = ingest_resp.json()["source_id"]

            sources_resp = client.get("/api/sources")
            assert sources_resp.status_code == 200
            sources = sources_resp.json()
            assert len(sources) == 1
            assert sources[0]["source_id"] == source_id

            chunks_resp = client.get(f"/api/sources/{source_id}/chunks")
            assert chunks_resp.status_code == 200
            assert len(chunks_resp.json()) >= 1

            file_resp = client.get(f"/api/sources/{source_id}/file")
            assert file_resp.status_code == 200
            assert file_resp.headers["content-type"] == "application/pdf"
            assert file_resp.content.startswith(b"%PDF")
    finally:
        get_settings.cache_clear()
