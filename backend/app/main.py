"""FastAPI application entrypoint for StudAura."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.export import router as export_router
from app.api.ingest import router as ingest_router
from app.api.metrics import router as metrics_router
from app.api.query import router as query_router
from app.api.setup import router as setup_router
from app.api.sources import router as sources_router
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.core.storage import (
    check_ollama,
    check_qdrant,
    check_sqlite,
    init_qdrant,
    init_sqlite,
)
from app.ingestion.registry import PluginRegistry

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Initialize logging and local storage backends on startup."""
    settings: Settings = get_settings()
    configure_logging(settings.LOG_LEVEL)
    settings.DATA_DIR.mkdir(parents=True, exist_ok=True)

    init_sqlite(settings.sqlite_path)
    qdrant_client = init_qdrant(settings.qdrant_path)
    app.state.qdrant_client = qdrant_client
    app.state.settings = settings
    app.state.plugin_registry = PluginRegistry.discover()

    logger.info("StudAura backend initialized")
    try:
        yield
    finally:
        qdrant_client.close()
        logger.info("StudAura backend shutdown complete")


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(ingest_router)
    app.include_router(query_router)
    app.include_router(metrics_router)
    app.include_router(sources_router)
    app.include_router(export_router)
    app.include_router(setup_router)

    @app.get("/health")
    def health() -> dict[str, Any]:
        """Return health status of SQLite (FTS5), Qdrant local store, and Ollama."""
        active_settings: Settings = getattr(app.state, "settings", settings)
        qdrant_client = getattr(app.state, "qdrant_client", None)

        sqlite_status = check_sqlite(active_settings.sqlite_path)
        qdrant_status = check_qdrant(qdrant_client)
        ollama_status = check_ollama(active_settings.OLLAMA_BASE_URL)

        all_ok = (
            sqlite_status["status"] == "ok"
            and qdrant_status["status"] == "ok"
            and ollama_status["status"] == "ok"
        )
        return {
            "status": "ok" if all_ok else "degraded",
            "app": active_settings.APP_NAME,
            "sqlite": sqlite_status,
            "qdrant": qdrant_status,
            "ollama": ollama_status,
        }

    return app


app = create_app()
