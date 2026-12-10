"""Tests for the source library endpoints (list, chunks, file, delete)."""

import io
import sqlite3
from pathlib import Path

import fitz
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import get_settings
from app.ingestion.plugins.ocr_plugin import OCRPlugin
from app.ingestion.plugins.pdf_plugin import PDFPlugin
from app.ingestion.registry import PluginRegistry
from app.main import create_app
from app.retrieval.vector_store import VectorStore


def _pdf_bytes(text: str) -> bytes:
    buf = io.BytesIO()
    doc = fitz.open()
    doc.new_page().insert_text((72, 72), text)
    doc.save(buf)
    doc.close()
    return buf.getvalue()


def _embed(texts: list[str]) -> list[list[float]]:
    return [[1.0 if "osmosis" in t.lower() else 0.0, 1.0] for t in texts]


def test_source_endpoints_on_fresh_data_dir_do_not_500(tmp_path: Path, monkeypatch) -> None:
    """Before any upload (or before startup has created tables), lookups should 404 cleanly."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()
    try:
        client = TestClient(create_app())  # no lifespan: tables are never created
        assert client.get("/api/sources").json() == []
        assert client.get("/api/sources/missing/chunks").status_code == 404
        assert client.get("/api/sources/missing/file").status_code == 404
        assert client.delete("/api/sources/missing").status_code == 404
    finally:
        get_settings.cache_clear()


def test_image_source_is_served_with_image_media_type(tmp_path: Path, monkeypatch) -> None:
    """The workspace renders uploaded scans as images, so the file needs a real image type."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    img_buf = io.BytesIO()
    Image.new("RGB", (40, 20), color="white").save(img_buf, format="PNG")
    fake_ocr = OCRPlugin(engine=lambda _: ([[[[0, 0], [9, 0], [9, 9], [0, 9]], "notes", 0.9]], 0))
    try:
        app = create_app()
        with TestClient(app) as client:
            app.state.plugin_registry = PluginRegistry([PDFPlugin(ocr_plugin=fake_ocr), fake_ocr])
            source_id = client.post(
                "/api/ingest", files={"file": ("scan.png", img_buf.getvalue(), "image/png")}
            ).json()["source_id"]
            resp = client.get(f"/api/sources/{source_id}/file")

        assert resp.status_code == 200
        assert resp.headers["content-type"] == "image/png"
    finally:
        get_settings.cache_clear()


def test_delete_source_removes_everything(tmp_path: Path, monkeypatch) -> None:
    """DELETE removes SQLite rows, FTS rows, Qdrant points and the uploaded file."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()
    try:
        app = create_app()
        with TestClient(app) as client:
            app.state.vector_store = VectorStore(app.state.qdrant_client, embed_fn=_embed)
            keep_id = client.post(
                "/api/ingest",
                files={
                    "file": (
                        "keep.pdf",
                        _pdf_bytes("Diffusion spreads solutes."),
                        "application/pdf",
                    )
                },
            ).json()["source_id"]
            drop_id = client.post(
                "/api/ingest",
                files={"file": ("drop.pdf", _pdf_bytes("Osmosis moves water."), "application/pdf")},
            ).json()["source_id"]

            resp = client.delete(f"/api/sources/{drop_id}")
            remaining = [s["source_id"] for s in client.get("/api/sources").json()]
            hits = app.state.vector_store.search("osmosis water", top_k=10)
            query = client.post("/api/query", json={"query": "osmosis water"})

        assert resp.status_code == 200
        assert resp.json() == {"source_id": drop_id, "deleted_chunks": 1}
        assert remaining == [keep_id]
        assert all(h.source_id != drop_id for h in hits)
        assert "drop.pdf" not in query.text
        assert not (tmp_path / "uploads" / f"{drop_id}.pdf").exists()
        with sqlite3.connect(tmp_path / "studaura.db") as conn:
            fts = conn.execute(
                "SELECT count(*) FROM chunks_fts WHERE source_id = ?", (drop_id,)
            ).fetchone()[0]
        assert fts == 0
    finally:
        get_settings.cache_clear()
