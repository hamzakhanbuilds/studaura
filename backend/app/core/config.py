"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for VeriScholar backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "VeriScholar"
    LOG_LEVEL: str = "INFO"
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    EMBEDDING_MODEL: str = "nomic-embed-text"
    CHAT_MODEL: str = "qwen2.5:7b"
    DATA_DIR: Path = Path("./data")
    CORS_ORIGINS: list[str] = ["http://localhost:3000"]
    MAX_UPLOAD_SIZE_BYTES: int = 50 * 1024 * 1024
    OCR_CONFIDENCE_THRESHOLD: float = 0.75
    MIN_RRF_SCORE: float = 0.20
    MIN_CITATION_OVERLAP: float = 0.20

    @property
    def sqlite_path(self) -> Path:
        """Return the path to the SQLite database file."""
        return self.DATA_DIR / "verischolar.db"

    @property
    def qdrant_path(self) -> Path:
        """Return the directory path for the local Qdrant vector store."""
        return self.DATA_DIR / "qdrant"


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
