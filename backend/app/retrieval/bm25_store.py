"""SQLite FTS5 BM25 lexical retrieval store."""

import json
import sqlite3
import unicodedata
from pathlib import Path

from app.ingestion.models import DocumentChunk
from app.retrieval.models import RetrievedChunk


def _is_token_char(char: str) -> bool:
    """Letters, combining marks (e.g. Devanagari matras), digits, and underscore."""
    return char == "_" or unicodedata.category(char)[0] in {"L", "M", "N"}


def tokenize_query(raw_query: str) -> list[str]:
    """Split a query into Unicode-aware word tokens (works for Hindi, accented Latin, etc.)."""
    tokens: list[str] = []
    current: list[str] = []
    for char in raw_query:
        if _is_token_char(char):
            current.append(char)
        elif current:
            tokens.append("".join(current))
            current = []
    if current:
        tokens.append("".join(current))
    return tokens


def _to_fts5_query(raw_query: str) -> str:
    """Convert an arbitrary user query into a safe FTS5 OR expression.

    Each token is wrapped in double quotes, so FTS5 operators typed by the user
    (AND, NEAR, *, column filters) are always treated as literal text.
    """
    tokens = tokenize_query(raw_query)
    if not tokens:
        return ""
    return " OR ".join(f'"{tok}"' for tok in tokens)


def _parse_bbox(raw: str | None) -> tuple[float, float, float, float] | None:
    if not raw:
        return None
    data = json.loads(raw)
    if isinstance(data, list) and len(data) == 4:
        return (float(data[0]), float(data[1]), float(data[2]), float(data[3]))
    return None


class BM25Store:
    """Lexical BM25 retriever backed by SQLite FTS5."""

    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path

    def index_chunks(self, chunks: list[DocumentChunk]) -> int:
        """Insert or replace chunks in SQLite and FTS5."""
        if not chunks:
            return 0
        with sqlite3.connect(self._db_path) as conn:
            for chunk in chunks:
                bbox_json = json.dumps(list(chunk.bbox)) if chunk.bbox is not None else None
                conn.execute(
                    """
                    INSERT OR REPLACE INTO chunks (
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
                conn.execute("DELETE FROM chunks_fts WHERE chunk_id = ?", (chunk.chunk_id,))
                conn.execute(
                    """
                    INSERT INTO chunks_fts (chunk_id, source_id, file_name, text)
                    VALUES (?, ?, ?, ?)
                    """,
                    (chunk.chunk_id, chunk.source_id, chunk.file_name, chunk.text),
                )
            conn.commit()
        return len(chunks)

    def search(
        self,
        query: str,
        *,
        top_k: int = 10,
        source_id: str | None = None,
    ) -> list[RetrievedChunk]:
        """Search chunks_fts using BM25 ranking and return provenance-rich chunks."""
        fts_query = _to_fts5_query(query)
        if not fts_query or not self._db_path.exists():
            return []

        sql = """
            SELECT
                c.chunk_id,
                c.source_id,
                c.file_name,
                c.file_type,
                c.page_number,
                c.paragraph_index,
                c.bbox_json,
                c.text
            FROM chunks_fts f
            JOIN chunks c ON c.chunk_id = f.chunk_id
            WHERE chunks_fts MATCH ?
        """
        params: list[object] = [fts_query]
        if source_id is not None:
            sql += " AND c.source_id = ?"
            params.append(source_id)
        sql += " ORDER BY bm25(chunks_fts) ASC LIMIT ?"
        params.append(top_k)

        with sqlite3.connect(self._db_path) as conn:
            rows = conn.execute(sql, params).fetchall()

        results: list[RetrievedChunk] = []
        for idx, row in enumerate(rows, start=1):
            results.append(
                RetrievedChunk(
                    chunk_id=row[0],
                    source_id=row[1],
                    file_name=row[2],
                    file_type=row[3],
                    page_number=int(row[4]),
                    paragraph_index=int(row[5]),
                    bbox=_parse_bbox(row[6]),
                    text=row[7],
                    bm25_rank=idx,
                )
            )
        return results
