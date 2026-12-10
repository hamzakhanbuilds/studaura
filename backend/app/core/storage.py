"""Local storage initialization and health checks (SQLite + FTS5, Qdrant, Ollama)."""

import json
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import ollama
from qdrant_client import QdrantClient

from app.ingestion.models import DocumentChunk


def init_sqlite(db_path: Path) -> None:
    """Initialize SQLite database with sources, chunks, and FTS5 tables."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(db_path) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sources (
                source_id TEXT PRIMARY KEY,
                file_name TEXT NOT NULL,
                file_type TEXT NOT NULL,
                file_size_bytes INTEGER NOT NULL,
                chunk_count INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS chunks (
                chunk_id TEXT PRIMARY KEY,
                source_id TEXT NOT NULL,
                file_name TEXT NOT NULL,
                file_type TEXT NOT NULL DEFAULT 'unknown',
                page_number INTEGER NOT NULL,
                paragraph_index INTEGER NOT NULL,
                text TEXT NOT NULL,
                bbox_json TEXT,
                ocr_confidence REAL,
                created_at TEXT
            );
            """
        )
        conn.execute(
            """
            CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                chunk_id UNINDEXED,
                source_id UNINDEXED,
                file_name,
                text
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS query_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                query TEXT NOT NULL,
                retrieval_ms REAL NOT NULL,
                generation_ms REAL NOT NULL,
                verification_ms REAL NOT NULL,
                top_rrf_score REAL NOT NULL,
                verification_status TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        conn.commit()


def save_source_and_chunks(
    db_path: Path,
    *,
    source_id: str,
    file_name: str,
    file_type: str,
    file_size_bytes: int,
    chunks: list[DocumentChunk],
) -> None:
    """Persist source metadata and all extracted DocumentChunks to SQLite and FTS5."""
    created_at = datetime.now(UTC).isoformat()
    with sqlite3.connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO sources (
                source_id, file_name, file_type, file_size_bytes, chunk_count, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (source_id, file_name, file_type, file_size_bytes, len(chunks), created_at),
        )
        for chunk in chunks:
            bbox_json = json.dumps(list(chunk.bbox)) if chunk.bbox is not None else None
            conn.execute(
                """
                INSERT INTO chunks (
                    chunk_id, source_id, file_name, file_type, page_number,
                    paragraph_index, text, bbox_json, ocr_confidence, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    chunk.chunk_id,
                    chunk.source_id,
                    chunk.file_name,
                    chunk.file_type,
                    chunk.page_number,
                    chunk.paragraph_index,
                    chunk.text,
                    bbox_json,
                    chunk.ocr_confidence,
                    chunk.created_at.isoformat(),
                ),
            )
            conn.execute(
                """
                INSERT INTO chunks_fts (chunk_id, source_id, file_name, text)
                VALUES (?, ?, ?, ?)
                """,
                (chunk.chunk_id, chunk.source_id, chunk.file_name, chunk.text),
            )
        conn.commit()


def table_exists(db_path: Path, table: str) -> bool:
    """Return True if db_path exists and contains the given table (without creating the file)."""
    if not db_path.exists():
        return False
    with sqlite3.connect(db_path) as conn:
        row = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type IN ('table', 'view') AND name = ?",
            (table,),
        ).fetchone()
    return row is not None


def delete_source_records(db_path: Path, source_id: str) -> int | None:
    """Delete a source and its chunks from SQLite + FTS5.

    Returns the number of chunks removed, or None if the source does not exist.
    """
    if not table_exists(db_path, "sources"):
        return None
    with sqlite3.connect(db_path) as conn:
        row = conn.execute("SELECT 1 FROM sources WHERE source_id = ?", (source_id,)).fetchone()
        if row is None:
            return None
        deleted = conn.execute("DELETE FROM chunks WHERE source_id = ?", (source_id,)).rowcount
        conn.execute("DELETE FROM chunks_fts WHERE source_id = ?", (source_id,))
        conn.execute("DELETE FROM sources WHERE source_id = ?", (source_id,))
        conn.commit()
    return int(deleted)


def check_sqlite(db_path: Path) -> dict[str, Any]:
    """Verify SQLite connectivity and FTS5 table availability."""
    try:
        with sqlite3.connect(db_path) as conn:
            conn.execute("SELECT 1;").fetchone()
            conn.execute("SELECT count(*) FROM chunks_fts;").fetchone()
        return {"status": "ok", "fts5": True, "path": str(db_path)}
    except Exception as exc:
        return {"status": "error", "fts5": False, "path": str(db_path), "error": str(exc)}


def init_qdrant(qdrant_path: Path) -> QdrantClient:
    """Initialize a local-mode Qdrant client backed by disk storage."""
    qdrant_path.mkdir(parents=True, exist_ok=True)
    return QdrantClient(path=str(qdrant_path))


def check_qdrant(client: QdrantClient | None) -> dict[str, Any]:
    """Verify local Qdrant client health."""
    if client is None:
        return {"status": "error", "error": "Qdrant client not initialized"}
    try:
        collections = client.get_collections().collections
        return {"status": "ok", "collections": len(collections)}
    except Exception as exc:
        return {"status": "error", "error": str(exc)}


def check_ollama(base_url: str) -> dict[str, Any]:
    """Check local Ollama daemon reachability and available models."""
    try:
        client = ollama.Client(host=base_url, timeout=2.0)
        response = client.list()
        models = [m.model for m in response.models if m.model]
        return {"status": "ok", "base_url": base_url, "models": models}
    except Exception as exc:
        return {"status": "unreachable", "base_url": base_url, "error": str(exc)}
