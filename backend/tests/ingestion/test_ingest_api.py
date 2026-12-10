"""Integration tests for POST /api/ingest endpoint."""

import io
import sqlite3
from pathlib import Path

import fitz
from fastapi.testclient import TestClient
from PIL import Image
from pptx import Presentation

from app.core.config import get_settings
from app.ingestion.plugins.ocr_plugin import OCRPlugin
from app.ingestion.plugins.pdf_plugin import PDFPlugin
from app.ingestion.plugins.pptx_plugin import PPTXPlugin
from app.ingestion.registry import PluginRegistry
from app.main import create_app


def test_ingest_pdf_and_pptx_persist_to_sqlite(tmp_path: Path, monkeypatch) -> None:
    """POST /api/ingest should extract chunks and persist sources + chunks_fts in SQLite."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    pdf_buf = io.BytesIO()
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Gradient descent minimizes a differentiable loss function.")
    doc.save(pdf_buf)
    doc.close()

    pptx_buf = io.BytesIO()
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "Optimization"
    slide.placeholders[1].text = "Learning rate schedules"
    prs.save(pptx_buf)

    try:
        app = create_app()
        with TestClient(app) as client:
            pdf_resp = client.post(
                "/api/ingest",
                files={"file": ("ml.pdf", pdf_buf.getvalue(), "application/pdf")},
            )
            pptx_resp = client.post(
                "/api/ingest",
                files={
                    "file": (
                        "slides.pptx",
                        pptx_buf.getvalue(),
                        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                    )
                },
            )

        assert pdf_resp.status_code == 200
        pdf_body = pdf_resp.json()
        assert pdf_body["file_name"] == "ml.pdf"
        assert pdf_body["file_type"] == "pdf"
        assert pdf_body["chunk_count"] >= 1
        assert pdf_body["low_confidence_warnings"] == []

        assert pptx_resp.status_code == 200
        pptx_body = pptx_resp.json()
        assert pptx_body["file_name"] == "slides.pptx"
        assert pptx_body["file_type"] == "pptx"
        assert pptx_body["chunk_count"] >= 2

        with sqlite3.connect(tmp_path / "studaura.db") as conn:
            sources_count = conn.execute("SELECT count(*) FROM sources;").fetchone()[0]
            fts_rows = conn.execute(
                "SELECT file_name FROM chunks_fts WHERE chunks_fts MATCH 'Gradient';"
            ).fetchall()
        assert sources_count == 2
        assert fts_rows == [("ml.pdf",)]
    finally:
        get_settings.cache_clear()


def test_ingest_ocr_emits_low_confidence_warnings(tmp_path: Path, monkeypatch) -> None:
    """POST /api/ingest should surface low-confidence OCR warnings for human review."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    img_buf = io.BytesIO()
    Image.new("RGB", (200, 100), color="white").save(img_buf, format="PNG")

    fake_ocr = OCRPlugin(
        engine=lambda _: (
            [[[[0, 0], [100, 0], [100, 30], [0, 30]], "blurry handwriting", 0.42]],
            0.01,
        )
    )

    try:
        app = create_app()
        with TestClient(app) as client:
            app.state.plugin_registry = PluginRegistry(
                [PDFPlugin(ocr_plugin=fake_ocr), PPTXPlugin(), fake_ocr]
            )
            resp = client.post(
                "/api/ingest",
                files={"file": ("scan.png", img_buf.getvalue(), "image/png")},
            )

        assert resp.status_code == 200
        body = resp.json()
        assert body["chunk_count"] == 1
        assert len(body["low_confidence_warnings"]) == 1
        assert body["low_confidence_warnings"][0]["ocr_confidence"] == 0.42
        assert any("confidence threshold" in w for w in body["warnings"])
    finally:
        get_settings.cache_clear()


def test_ingest_rejects_unsupported_and_empty_files(tmp_path: Path, monkeypatch) -> None:
    """POST /api/ingest should reject unsupported file types and empty uploads."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    try:
        app = create_app()
        with TestClient(app) as client:
            unsupported = client.post(
                "/api/ingest",
                files={"file": ("malware.exe", b"MZ", "application/octet-stream")},
            )
            empty = client.post(
                "/api/ingest",
                files={"file": ("empty.pdf", b"", "application/pdf")},
            )

        assert unsupported.status_code == 415
        assert empty.status_code == 400
    finally:
        get_settings.cache_clear()


def test_ingest_corrupt_file_returns_422_and_leaves_no_orphans(
    tmp_path: Path, monkeypatch
) -> None:
    """A broken PDF must give a clear client error, not a 500 and a stray upload on disk."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    try:
        app = create_app()
        with TestClient(app) as client:
            resp = client.post(
                "/api/ingest",
                files={"file": ("broken.pdf", b"%PDF-1.4 this is not a pdf", "application/pdf")},
            )
            sources = client.get("/api/sources").json()

        assert resp.status_code == 422
        assert "broken.pdf" in resp.json()["detail"]
        assert sources == []
        uploads = tmp_path / "uploads"
        assert not uploads.exists() or list(uploads.iterdir()) == []
    finally:
        get_settings.cache_clear()
