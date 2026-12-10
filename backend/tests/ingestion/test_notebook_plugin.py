"""Tests for NotebookPlugin (.md and .ipynb)."""

import json
from pathlib import Path

from app.ingestion.plugins.notebook_plugin import NotebookPlugin
from app.ingestion.registry import PluginRegistry


def test_registry_discovers_notebook_plugin() -> None:
    plugin = PluginRegistry.discover().get_plugin(mime_type="", extension=".ipynb")
    assert isinstance(plugin, NotebookPlugin)
    assert PluginRegistry.discover().get_plugin(mime_type="text/markdown", extension="")


def test_ipynb_maps_cells_to_pages_and_skips_empty_cells(tmp_path: Path) -> None:
    nb = {
        "cells": [
            {
                "cell_type": "markdown",
                "source": ["# Bayes' theorem\n", "\n", "Posterior is prior times likelihood."],
            },
            {"cell_type": "markdown", "source": "   "},
            {
                "cell_type": "code",
                "source": [
                    "def posterior(prior, likelihood):\n",
                    '    """Unnormalised posterior probability."""\n',
                    "    # multiply prior by likelihood\n",
                    "    return prior * likelihood\n",
                ],
            },
            {"cell_type": "code", "source": ["x = 1\n"]},
        ],
        "metadata": {},
        "nbformat": 4,
        "nbformat_minor": 5,
    }
    path = tmp_path / "stats.ipynb"
    path.write_text(json.dumps(nb), encoding="utf-8")

    chunks = NotebookPlugin().extract(path, source_id="src-nb")

    assert all(c.file_type == "ipynb" and c.source_id == "src-nb" for c in chunks)
    cell1 = [c for c in chunks if c.page_number == 1]
    assert [c.text for c in cell1] == ["# Bayes' theorem", "Posterior is prior times likelihood."]
    assert [c.paragraph_index for c in cell1] == [0, 1]
    assert not any(c.page_number == 2 for c in chunks)  # blank cell
    cell3 = [c.text for c in chunks if c.page_number == 3]
    assert "Unnormalised posterior probability." in cell3
    assert "multiply prior by likelihood" in cell3
    assert not any(c.page_number == 4 for c in chunks)  # code with no comments/docstrings


def test_markdown_maps_heading_sections_to_pages(tmp_path: Path) -> None:
    path = tmp_path / "notes.md"
    path.write_text(
        "Intro paragraph.\n\n# Kinematics\n\nVelocity is the rate of change of position.\n\n"
        "Acceleration is the rate of change of velocity.\n\n## Dynamics\n\nForce equals mass times"
        " acceleration.\n",
        encoding="utf-8",
    )

    chunks = NotebookPlugin().extract(path)

    pages = {}
    for c in chunks:
        pages.setdefault(c.page_number, []).append(c.text)
    assert pages[1] == ["Intro paragraph."]
    assert pages[2][0] == "# Kinematics"
    assert "Acceleration is the rate of change of velocity." in pages[2]
    assert pages[3] == ["## Dynamics", "Force equals mass times acceleration."]
    assert all(c.file_type == "md" for c in chunks)
