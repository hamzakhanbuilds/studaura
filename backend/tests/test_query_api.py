"""Integration tests for POST /api/query SSE streaming and refusal behavior."""

import io
import json
from pathlib import Path

import fitz
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app
from app.retrieval.vector_store import VectorStore
from app.verification.verifier import REFUSAL_MESSAGE


def _parse_sse(raw_text: str) -> list[tuple[str, dict[str, object]]]:
    events: list[tuple[str, dict[str, object]]] = []
    for block in raw_text.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = "message"
        data_json: dict[str, object] = {}
        for line in block.splitlines():
            if line.startswith("event: "):
                event_name = line.removeprefix("event: ").strip()
            elif line.startswith("data: "):
                data_json = json.loads(line.removeprefix("data: ").strip())
        events.append((event_name, data_json))
    return events


def _deterministic_embed(texts: list[str]) -> list[list[float]]:
    vectors: list[list[float]] = []
    for text in texts:
        low = text.lower()
        vectors.append(
            [
                1.0 if ("photosynthesis" in low or "chloroplast" in low) else 0.0,
                1.0 if ("mitosis" in low or "chromosome" in low) else 0.0,
            ]
        )
    return vectors


def test_query_in_scope_and_out_of_scope_sse(tmp_path: Path, monkeypatch) -> None:
    """In-scope queries stream verified citations; out-of-scope queries refuse."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    pdf_buf = io.BytesIO()
    doc = fitz.open()
    page1 = doc.new_page()
    page1.insert_text(
        (72, 72),
        "Photosynthesis occurs inside chloroplasts and converts sunlight into glucose.",
    )
    page2 = doc.new_page()
    page2.insert_text(
        (72, 72),
        "Mitosis divides chromosomes evenly into two daughter nuclei.",
    )
    doc.save(pdf_buf)
    doc.close()

    try:
        app = create_app()
        with TestClient(app) as client:
            app.state.vector_store = VectorStore(
                app.state.qdrant_client,
                embed_fn=_deterministic_embed,
            )
            app.state.generator_fn = lambda query, chunks: (
                "Photosynthesis occurs inside chloroplasts and converts sunlight into glucose [c1]."
            )

            ingest_resp = client.post(
                "/api/ingest",
                files={"file": ("biology.pdf", pdf_buf.getvalue(), "application/pdf")},
            )
            assert ingest_resp.status_code == 200

            in_scope_resp = client.post(
                "/api/query",
                json={"query": "Where does photosynthesis occur?"},
            )
            assert in_scope_resp.status_code == 200
            assert "text/event-stream" in in_scope_resp.headers["content-type"]

            events = _parse_sse(in_scope_resp.text)
            token_events = [data for name, data in events if name == "token"]
            citation_events = [data for name, data in events if name == "citations"]

            assert len(token_events) > 0
            assert len(citation_events) == 1
            final = citation_events[0]
            assert final["verification_status"] == "verified"
            assert final["verified"] is True
            citations = final["citations"]
            assert isinstance(citations, dict)
            assert "c1" in citations
            assert citations["c1"]["file_name"] == "biology.pdf"
            assert citations["c1"]["page_number"] == 1
            assert citations["c1"]["paragraph_index"] == 0

            out_of_scope_resp = client.post(
                "/api/query",
                json={"query": "Who won the 1998 World Cup?"},
            )
            assert out_of_scope_resp.status_code == 200
            refusal_events = _parse_sse(out_of_scope_resp.text)
            refusal_final = [data for name, data in refusal_events if name == "citations"][0]
            assert refusal_final["verification_status"] == "refused"
            assert refusal_final["verified"] is False
            assert refusal_final["answer"] == REFUSAL_MESSAGE
            assert refusal_final["citations"] == {}
    finally:
        get_settings.cache_clear()


def test_query_explains_when_local_model_is_unavailable(tmp_path: Path, monkeypatch) -> None:
    """If Ollama is down the refusal must say so, not imply the notes lack the answer."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    pdf_buf = io.BytesIO()
    doc = fitz.open()
    doc.new_page().insert_text((72, 72), "Photosynthesis occurs inside chloroplasts.")
    doc.save(pdf_buf)
    doc.close()

    def broken_generator(_query: str, _chunks: object) -> str:
        raise ConnectionError("connection refused")

    try:
        app = create_app()
        with TestClient(app) as client:
            app.state.vector_store = VectorStore(
                app.state.qdrant_client, embed_fn=_deterministic_embed
            )
            app.state.generator_fn = broken_generator
            client.post(
                "/api/ingest",
                files={"file": ("bio.pdf", pdf_buf.getvalue(), "application/pdf")},
            )
            resp = client.post("/api/query", json={"query": "Where does photosynthesis occur?"})

        events = dict(_parse_sse(resp.text))
        reason = str(events["citations"]["reason"])
        assert events["citations"]["verification_status"] == "refused"
        assert "Ollama is running" in reason
        assert "connection refused" in reason
    finally:
        get_settings.cache_clear()
