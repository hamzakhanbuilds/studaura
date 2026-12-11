"""Tests for the plain-language setup checklist, sample notes, and starter questions."""

from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.setup_status import build_setup_status, has_model
from app.core.suggestions import suggest_questions
from app.main import create_app

OLLAMA_DOWN = {"status": "unreachable", "error": "connection refused"}


def test_has_model_matches_tags_and_bare_names() -> None:
    assert has_model(["nomic-embed-text:latest"], "nomic-embed-text")
    assert has_model(["qwen2.5:7b"], "qwen2.5:7b")
    assert has_model(["nomic-embed-text"], "nomic-embed-text:latest")
    assert not has_model(["qwen2.5:14b"], "qwen2.5:7b")
    assert not has_model([], "qwen2.5:7b")
    assert not has_model(["qwen2.5:7b"], "")


def test_setup_status_when_nothing_is_installed_gives_commands_and_no_jargon() -> None:
    status = build_setup_status(
        backend_ok=True,
        ollama=OLLAMA_DOWN,
        chat_model="qwen2.5:7b",
        embedding_model="nomic-embed-text",
        source_count=0,
    )
    assert not status.ready
    assert not status.can_answer
    states = {step.id: step.state for step in status.steps}
    assert states == {
        "app": "done",
        "ollama": "todo",
        "chat_model": "todo",
        "embedding_model": "todo",
        "notes": "todo",
    }
    commands = {step.id: step.command for step in status.steps}
    assert commands["chat_model"] == "ollama pull qwen2.5:7b"
    assert commands["embedding_model"] == "ollama pull nomic-embed-text"
    text = " ".join([status.headline, status.detail, *(s.help for s in status.steps)]).lower()
    for jargon in ("qdrant", "fts5", "bm25", "rrf", "embedding", "chunk"):
        assert jargon not in text


def test_setup_status_ready_when_everything_is_in_place() -> None:
    status = build_setup_status(
        backend_ok=True,
        ollama={"status": "ok", "models": ["qwen2.5:7b", "nomic-embed-text:latest"]},
        chat_model="qwen2.5:7b",
        embedding_model="nomic-embed-text",
        source_count=1,
    )
    assert status.ready and status.can_answer
    assert status.headline == "You're all set"
    assert all(step.command is None for step in status.steps)
    assert "1 file ready" in status.steps[-1].help


def test_setup_status_can_answer_without_search_helper() -> None:
    status = build_setup_status(
        backend_ok=True,
        ollama={"status": "ok", "models": ["qwen2.5:7b"]},
        chat_model="qwen2.5:7b",
        embedding_model="nomic-embed-text",
        source_count=3,
    )
    assert status.can_answer and not status.ready
    assert status.headline == "Almost there: 1 step left"


def test_suggest_questions_prefers_recurring_terms_and_phrases() -> None:
    texts = [
        "# Cell biology",
        "## Osmosis",
        "Osmosis moves water across a membrane.",
        "Osmosis needs a partially permeable membrane.",
        "Active transport uses energy. Active transport moves ions.",
        "The cell membrane controls what enters.",
    ]
    questions = suggest_questions(texts)
    assert questions[0] == "What is osmosis?"
    assert any("active transport" in q for q in questions)
    assert len(questions) <= 4
    assert suggest_questions([]) == []


def test_sample_loads_once_and_answers_cite_it(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()
    try:
        app = create_app()
        with TestClient(app) as client:
            app.state.vector_store = None
            app.state.qdrant_client = None
            assert client.get("/api/samples").json()[0]["sample_id"] == "photosynthesis"

            first = client.post("/api/samples/photosynthesis")
            assert first.status_code == 200
            body = first.json()
            assert body["chunk_count"] > 5
            again = client.post("/api/samples/photosynthesis").json()
            assert again["source_id"] == body["source_id"]
            assert len(client.get("/api/sources").json()) == 1

            chunks = client.get(f"/api/sources/{body['source_id']}/chunks").json()
            assert all(c["page_number"] >= 1 and c["paragraph_index"] >= 0 for c in chunks)

            suggestions = client.get(f"/api/sources/{body['source_id']}/suggestions").json()
            assert any("photosynthesis" in q for q in suggestions)

            assert client.post("/api/samples/nope").status_code == 404
            assert client.get("/api/sources/missing/suggestions").status_code == 404

            with patch("app.api.setup.check_ollama", return_value=OLLAMA_DOWN):
                setup = client.get("/api/setup").json()
            notes = next(s for s in setup["steps"] if s["id"] == "notes")
            assert notes["state"] == "done"
            assert setup["can_answer"] is False
    finally:
        get_settings.cache_clear()
