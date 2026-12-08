"""Local SQLite query telemetry and latency/refusal metrics aggregation."""

import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel


class LatencyStats(BaseModel):
    """p50 and p95 latency summary in milliseconds."""

    p50_ms: float
    p95_ms: float


class MetricsSummary(BaseModel):
    """Aggregated observability metrics from local query_logs."""

    total_queries: int
    verified_count: int
    refused_count: int
    refusal_rate: float
    avg_top_rrf_score: float
    retrieval_latency: LatencyStats
    generation_latency: LatencyStats
    verification_latency: LatencyStats


def _percentile(sorted_values: list[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    if len(sorted_values) == 1:
        return round(sorted_values[0], 3)
    idx = (len(sorted_values) - 1) * (pct / 100.0)
    lower = int(idx)
    upper = min(lower + 1, len(sorted_values) - 1)
    frac = idx - lower
    val = sorted_values[lower] * (1.0 - frac) + sorted_values[upper] * frac
    return round(val, 3)


def log_query_telemetry(
    db_path: Path,
    *,
    query: str,
    retrieval_ms: float,
    generation_ms: float,
    verification_ms: float,
    top_rrf_score: float,
    verification_status: str,
) -> None:
    """Persist a single query's latency and verification outcome to SQLite."""
    created_at = datetime.now(UTC).isoformat()
    with sqlite3.connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO query_logs (
                query, retrieval_ms, generation_ms, verification_ms,
                top_rrf_score, verification_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                query,
                round(retrieval_ms, 3),
                round(generation_ms, 3),
                round(verification_ms, 3),
                round(top_rrf_score, 6),
                verification_status,
                created_at,
            ),
        )
        conn.commit()


def get_metrics_summary(db_path: Path) -> MetricsSummary:
    """Compute p50/p95 latencies and refusal rate from local query_logs."""
    if not db_path.exists():
        zero = LatencyStats(p50_ms=0.0, p95_ms=0.0)
        return MetricsSummary(
            total_queries=0,
            verified_count=0,
            refused_count=0,
            refusal_rate=0.0,
            avg_top_rrf_score=0.0,
            retrieval_latency=zero,
            generation_latency=zero,
            verification_latency=zero,
        )

    with sqlite3.connect(db_path) as conn:
        rows = conn.execute(
            """
            SELECT retrieval_ms, generation_ms, verification_ms, top_rrf_score, verification_status
            FROM query_logs
            """
        ).fetchall()

    total = len(rows)
    if total == 0:
        zero = LatencyStats(p50_ms=0.0, p95_ms=0.0)
        return MetricsSummary(
            total_queries=0,
            verified_count=0,
            refused_count=0,
            refusal_rate=0.0,
            avg_top_rrf_score=0.0,
            retrieval_latency=zero,
            generation_latency=zero,
            verification_latency=zero,
        )

    ret_vals = sorted(float(r[0]) for r in rows)
    gen_vals = sorted(float(r[1]) for r in rows)
    ver_vals = sorted(float(r[2]) for r in rows)
    rrf_vals = [float(r[3]) for r in rows]
    refused = sum(1 for r in rows if r[4] == "refused")
    verified = total - refused

    return MetricsSummary(
        total_queries=total,
        verified_count=verified,
        refused_count=refused,
        refusal_rate=round(refused / total, 4),
        avg_top_rrf_score=round(sum(rrf_vals) / total, 4),
        retrieval_latency=LatencyStats(
            p50_ms=_percentile(ret_vals, 50),
            p95_ms=_percentile(ret_vals, 95),
        ),
        generation_latency=LatencyStats(
            p50_ms=_percentile(gen_vals, 50),
            p95_ms=_percentile(gen_vals, 95),
        ),
        verification_latency=LatencyStats(
            p50_ms=_percentile(ver_vals, 50),
            p95_ms=_percentile(ver_vals, 95),
        ),
    )
