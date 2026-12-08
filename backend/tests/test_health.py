"""Unit and integration tests for Phase 0 foundation, storage, and /health endpoint."""

import sqlite3
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.core.storage import check_qdrant, check_sqlite, init_qdrant, init_sqlite
from app.main import create_app


def test_settings_defaults() -> None:
    """Settings should provide expected local-first defaults."""
    settings = Settings()
    assert settings.APP_NAME == "VeriScholar"
    assert settings.OLLAMA_BASE_URL == "http://localhost:11434"
    assert settings.EMBEDDING_MODEL == "nomic-embed-text"
    assert settings.CHAT_MODEL == "qwen2.5:7b"
    assert settings.sqlite_path == settings.DATA_DIR / "verischolar.db"
    assert settings.qdrant_path == settings.DATA_DIR / "qdrant"


def test_sqlite_fts5_initialization(tmp_path: Path) -> None:
    """SQLite initialization should create chunks and FTS5 chunks_fts tables."""
    db_path = tmp_path / "test.db"
    init_sqlite(db_path)

    status = check_sqlite(db_path)
    assert status["status"] == "ok"
    assert status["fts5"] is True

    with sqlite3.connect(db_path) as conn:
        conn.execute(
            "INSERT INTO chunks_fts (chunk_id, source_id, file_name, text) VALUES (?, ?, ?, ?)",
            ("c1", "s1", "notes.pdf", "Reciprocal Rank Fusion combines BM25 and dense vectors"),
        )
        rows = conn.execute(
            "SELECT chunk_id FROM chunks_fts WHERE chunks_fts MATCH 'Reciprocal';"
        ).fetchall()
    assert rows == [("c1",)]


def test_qdrant_local_initialization(tmp_path: Path) -> None:
    """Local Qdrant client should initialize and respond to get_collections."""
    qdrant_path = tmp_path / "qdrant"
    client = init_qdrant(qdrant_path)
    try:
        status = check_qdrant(client)
        assert status["status"] == "ok"
        assert status["collections"] == 0
    finally:
        client.close()


def test_health_endpoint_degraded_when_ollama_unreachable(tmp_path: Path, monkeypatch) -> None:
    """GET /health returns 200 OK with degraded status when Ollama is unreachable."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:19999")
    get_settings.cache_clear()

    try:
        app = create_app()
        with TestClient(app) as client:
            response = client.get("/health")

        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "degraded"
        assert body["sqlite"]["status"] == "ok"
        assert body["sqlite"]["fts5"] is True
        assert body["qdrant"]["status"] == "ok"
        assert body["ollama"]["status"] == "unreachable"
    finally:
        get_settings.cache_clear()


def test_health_endpoint_ok_when_ollama_reachable(tmp_path: Path, monkeypatch) -> None:
    """GET /health returns 200 OK with ok status when SQLite, Qdrant, and Ollama are ready."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    mock_ollama_client = MagicMock()
    mock_ollama_client.list.return_value = SimpleNamespace(
        models=[SimpleNamespace(model="qwen2.5:7b"), SimpleNamespace(model="nomic-embed-text")]
    )

    try:
        with patch("app.core.storage.ollama.Client", return_value=mock_ollama_client):
            app = create_app()
            with TestClient(app) as client:
                response = client.get("/health")

        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "ok"
        assert body["sqlite"]["status"] == "ok"
        assert body["qdrant"]["status"] == "ok"
        assert body["ollama"]["status"] == "ok"
        assert body["ollama"]["models"] == ["qwen2.5:7b", "nomic-embed-text"]
    finally:
        get_settings.cache_clear()
