"""Abstract base class for VeriScholar ingestion plugins."""

from abc import ABC, abstractmethod
from pathlib import Path
from uuid import uuid4

from app.ingestion.models import DocumentChunk


class IngestionPlugin(ABC):
    """Base interface that all document ingestion plugins must implement."""

    @abstractmethod
    def supports(self, mime_type: str, extension: str) -> bool:
        """Return True if this plugin can parse the given MIME type or file extension."""

    @abstractmethod
    def extract(
        self,
        file_path: Path,
        source_id: str | None = None,
        file_name: str | None = None,
    ) -> list[DocumentChunk]:
        """Extract normalized DocumentChunk records with provenance from file_path."""

    @staticmethod
    def resolve_source_id(source_id: str | None) -> str:
        """Return the provided source_id or generate a new unique identifier."""
        return source_id or str(uuid4())
