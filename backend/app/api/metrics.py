"""Local observability metrics API endpoint."""

from fastapi import APIRouter, Request

from app.core.config import Settings, get_settings
from app.core.telemetry import MetricsSummary, get_metrics_summary

router = APIRouter(prefix="/api", tags=["metrics"])


@router.get("/metrics", response_model=MetricsSummary)
def read_metrics(request: Request) -> MetricsSummary:
    """Return p50/p95 latency and refusal-rate stats from local SQLite query_logs."""
    settings: Settings = getattr(request.app.state, "settings", get_settings())
    return get_metrics_summary(settings.sqlite_path)
