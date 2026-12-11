"""Tests for Phase 3 telemetry, GET /api/metrics, and evals.run_evals."""

import io
from pathlib import Path

import fitz
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.storage import init_sqlite
from app.core.telemetry import get_metrics_summary, log_query_telemetry
from app.main import create_app
from app.retrieval.vector_store import VectorStore
from evals.run_evals import run_evaluation


def test_telemetry_p50_p95_and_refusal_rate(tmp_path: Path) -> None:
    """get_metrics_summary should compute accurate p50/p95 latencies and refusal rate."""
    db_path = tmp_path / "telemetry.db"
    init_sqlite(db_path)

    log_query_telemetry(
        db_path,
        query="q1",
        retrieval_ms=10.0,
        generation_ms=100.0,
        verification_ms=2.0,
        top_rrf_score=0.90,
        verification_status="verified",
    )
    log_query_telemetry(
        db_path,
        query="q2",
        retrieval_ms=20.0,
        generation_ms=200.0,
        verification_ms=4.0,
        top_rrf_score=0.50,
        verification_status="verified",
    )
    log_query_telemetry(
        db_path,
        query="q3",
        retrieval_ms=30.0,
        generation_ms=0.0,
        verification_ms=0.0,
        top_rrf_score=0.0,
        verification_status="refused",
    )

    summary = get_metrics_summary(db_path)
    assert summary.total_queries == 3
    assert summary.verified_count == 2
    assert summary.refused_count == 1
    assert summary.refusal_rate == round(1 / 3, 4)
    assert summary.retrieval_latency.p50_ms == 20.0
    assert summary.retrieval_latency.p95_ms == 29.0


def test_metrics_endpoint_records_queries(tmp_path: Path, monkeypatch) -> None:
    """GET /api/metrics should reflect verified and refused queries from /api/query."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    get_settings.cache_clear()

    pdf_buf = io.BytesIO()
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Entropy measures disorder in a thermodynamic system.")
    doc.save(pdf_buf)
    doc.close()

    try:
        app = create_app()
        with TestClient(app) as client:
            app.state.vector_store = VectorStore(
                app.state.qdrant_client,
                embed_fn=lambda texts: [
                    [1.0 if "entropy" in t.lower() else 0.0] for t in texts
                ],
            )
            app.state.generator_fn = lambda q, c: (
                "Entropy measures disorder in a thermodynamic system [c1]."
                if "entropy" in q.lower()
                else "INSUFFICIENT_EVIDENCE"
            )

            assert (
                client.post(
                    "/api/ingest",
                    files={"file": ("thermo.pdf", pdf_buf.getvalue(), "application/pdf")},
                ).status_code
                == 200
            )
            assert (
                client.post("/api/query", json={"query": "What does entropy measure?"}).status_code
                == 200
            )
            assert (
                client.post("/api/query", json={"query": "Who won the 1998 World Cup?"}).status_code
                == 200
            )

            metrics_resp = client.get("/api/metrics")
            assert metrics_resp.status_code == 200
            body = metrics_resp.json()
            assert body["total_queries"] == 2
            assert body["verified_count"] == 1
            assert body["refused_count"] == 1
            assert body["refusal_rate"] == 0.5
    finally:
        get_settings.cache_clear()


def test_golden_evaluation_suite_passes_thresholds() -> None:
    """Golden 200+ case evaluation suite should pass all CI quality thresholds."""
    metrics = run_evaluation(live_ollama=False)
    assert metrics.total_cases >= 200
    assert metrics.citation_precision >= 0.90
    assert metrics.refusal_accuracy >= 0.90
    assert metrics.retrieval_recall_at_5 >= 0.85
