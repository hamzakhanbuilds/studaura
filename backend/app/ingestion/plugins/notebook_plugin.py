"""Markdown (.md) and Jupyter notebook (.ipynb) ingestion plugin."""

import ast
import json
import re
from pathlib import Path
from uuid import uuid4

from app.ingestion.base import IngestionPlugin
from app.ingestion.models import DocumentChunk

_MARKDOWN_EXTENSIONS = {".md", ".markdown"}
_NOTEBOOK_EXTENSIONS = {".ipynb"}
_MIMES = {"text/markdown", "text/x-markdown", "application/x-ipynb+json"}

_HEADING_RE = re.compile(r"^#{1,6}\s+\S")
_BLANK_LINE_RE = re.compile(r"\n\s*\n")
_COMMENT_RE = re.compile(r"^\s*#\s?(.*)$")


def _paragraphs(text: str) -> list[str]:
    """Split markdown into blank-line separated blocks, keeping headings on their own."""
    blocks: list[str] = []
    for block in _BLANK_LINE_RE.split(text.replace("\r\n", "\n")):
        lines = [line.rstrip() for line in block.strip().splitlines()]
        current: list[str] = []
        for line in lines:
            if _HEADING_RE.match(line):
                if current:
                    blocks.append(" ".join(current))
                    current = []
                blocks.append(line.strip())
            elif line.strip():
                current.append(line.strip())
        if current:
            blocks.append(" ".join(current))
    return blocks


def _code_cell_prose(source: str) -> list[str]:
    """Return docstrings and comments from a code cell (the only prose worth citing)."""
    texts: list[str] = []
    try:
        tree = ast.parse(source)
    except SyntaxError:
        tree = None
    if tree is not None:
        nodes = [tree, *ast.walk(tree)]
        for node in nodes:
            if isinstance(node, ast.Module | ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
                doc = ast.get_docstring(node)
                if doc and doc.strip() and doc.strip() not in texts:
                    texts.append(" ".join(doc.split()))
    for line in source.splitlines():
        match = _COMMENT_RE.match(line)
        if match and match.group(1).strip() and not line.lstrip().startswith("#!"):
            texts.append(match.group(1).strip())
    return texts


def _cell_source(cell: dict[str, object]) -> str:
    source = cell.get("source", "")
    if isinstance(source, list):
        return "".join(str(part) for part in source)
    return str(source)


class NotebookPlugin(IngestionPlugin):
    """Maps notebook cells (or markdown heading sections) to pages with paragraph provenance.

    - ``.ipynb``: ``page_number = cell_index + 1``. Markdown cells are split into
      paragraphs; code cells contribute only their docstrings and comments.
    - ``.md``: each heading starts a new page, so citations point at a section.
    """

    def supports(self, mime_type: str, extension: str) -> bool:
        """Return True for Markdown files and Jupyter notebooks."""
        return (
            mime_type in _MIMES
            or extension in _MARKDOWN_EXTENSIONS
            or extension in _NOTEBOOK_EXTENSIONS
        )

    def extract(
        self,
        file_path: Path,
        source_id: str | None = None,
        file_name: str | None = None,
    ) -> list[DocumentChunk]:
        """Extract DocumentChunks from a notebook or Markdown file."""
        resolved_source_id = self.resolve_source_id(source_id)
        resolved_name = file_name or file_path.name
        raw = file_path.read_text(encoding="utf-8-sig")

        if file_path.suffix.lower() in _NOTEBOOK_EXTENSIONS:
            pages = self._notebook_pages(raw)
            file_type = "ipynb"
        else:
            pages = self._markdown_pages(raw)
            file_type = "md"

        chunks: list[DocumentChunk] = []
        for page_number, paragraphs in pages:
            for paragraph_index, text in enumerate(paragraphs):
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

    @staticmethod
    def _notebook_pages(raw: str) -> list[tuple[int, list[str]]]:
        data = json.loads(raw)
        cells = data.get("cells", []) if isinstance(data, dict) else []
        if not isinstance(cells, list):
            raise ValueError("Notebook 'cells' must be a list")
        pages: list[tuple[int, list[str]]] = []
        for idx, cell in enumerate(cells):
            if not isinstance(cell, dict):
                continue
            source = _cell_source(cell)
            cell_type = cell.get("cell_type")
            if cell_type == "markdown":
                paragraphs = _paragraphs(source)
            elif cell_type == "code":
                paragraphs = _code_cell_prose(source)
            else:
                paragraphs = []
            if paragraphs:
                pages.append((idx + 1, paragraphs))
        return pages

    @staticmethod
    def _markdown_pages(raw: str) -> list[tuple[int, list[str]]]:
        sections: list[list[str]] = [[]]
        for paragraph in _paragraphs(raw):
            if _HEADING_RE.match(paragraph) and sections[-1]:
                sections.append([])
            sections[-1].append(paragraph)
        return [(idx + 1, section) for idx, section in enumerate(sections) if section]
