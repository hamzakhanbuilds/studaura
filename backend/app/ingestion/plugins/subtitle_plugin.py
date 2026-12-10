"""Lecture transcript (.srt / .vtt) ingestion plugin."""

import html
import re
from pathlib import Path
from uuid import uuid4

from app.ingestion.base import IngestionPlugin
from app.ingestion.models import DocumentChunk

_EXTENSIONS = {".srt", ".vtt"}
_MIMES = {"text/vtt", "application/x-subrip", "text/srt"}

_TIMING_RE = re.compile(
    r"^\s*(?P<start>(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*"
    r"(?P<end>(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})"
)
_TAG_RE = re.compile(r"<[^>]+>")
_BLOCK_SPLIT_RE = re.compile(r"\n\s*\n")

#: Cues are grouped into one "page" per window, so a citation reads "minute 3".
BUCKET_SECONDS = 60


def _to_seconds(timestamp: str) -> float:
    parts = timestamp.replace(",", ".").split(":")
    seconds = float(parts[-1])
    minutes = int(parts[-2]) if len(parts) >= 2 else 0
    hours = int(parts[-3]) if len(parts) >= 3 else 0
    return hours * 3600 + minutes * 60 + seconds


def _clean_cue_text(lines: list[str]) -> str:
    text = " ".join(line.strip() for line in lines if line.strip())
    text = _TAG_RE.sub("", text)
    return " ".join(html.unescape(text).split())


class SubtitlePlugin(IngestionPlugin):
    """Parses SRT/WebVTT cues into chunks.

    ``page_number`` is the 1-based minute window the cue starts in, and
    ``paragraph_index`` counts cues within that window.
    """

    def supports(self, mime_type: str, extension: str) -> bool:
        """Return True for SubRip and WebVTT transcripts."""
        return mime_type in _MIMES or extension in _EXTENSIONS

    def extract(
        self,
        file_path: Path,
        source_id: str | None = None,
        file_name: str | None = None,
    ) -> list[DocumentChunk]:
        """Extract one DocumentChunk per spoken cue, without timing metadata."""
        resolved_source_id = self.resolve_source_id(source_id)
        resolved_name = file_name or file_path.name
        file_type = file_path.suffix.lower().lstrip(".") or "srt"
        raw = file_path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")

        chunks: list[DocumentChunk] = []
        paragraph_counts: dict[int, int] = {}
        for block in _BLOCK_SPLIT_RE.split(raw.strip()):
            lines = block.split("\n")
            timing_idx = next((i for i, line in enumerate(lines) if _TIMING_RE.match(line)), None)
            if timing_idx is None:
                continue  # WEBVTT header, NOTE/STYLE/REGION blocks
            match = _TIMING_RE.match(lines[timing_idx])
            if match is None:
                continue
            text = _clean_cue_text(lines[timing_idx + 1 :])
            if not text:
                continue

            page_number = int(_to_seconds(match.group("start")) // BUCKET_SECONDS) + 1
            paragraph_index = paragraph_counts.get(page_number, 0)
            paragraph_counts[page_number] = paragraph_index + 1
            chunks.append(
                DocumentChunk(
                    chunk_id=str(uuid4()),
                    source_id=resolved_source_id,
                    file_name=resolved_name,
                    file_type=file_type,
                    page_number=page_number,
                    paragraph_index=paragraph_index,
                    text=text,
                )
            )
        return chunks
